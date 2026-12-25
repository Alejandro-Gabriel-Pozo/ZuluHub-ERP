import { sql } from "kysely";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  comoEmpresa,
  crearBaseAparte,
  crearEmpresaActiva,
  crearEntornoDePrueba,
  type TxDePrueba,
} from "./entorno";
import { crearMembresiaDeBase, crearPersonaDeBase } from "./fixtures-identidad";
import { empresaId, personaId } from "../../src/primitivas/identificadores/marca";

/**
 * Las reglas de los motivos que garantiza LA BASE (0290), con el rol real de la aplicación: siembra de «Otro» por empresa, sin borrado, tipo fijo, un solo texto activo por lista, «Otro» intocable,
 * siempre queda uno activo de cada tipo (también con dos personas a la vez), aislamiento entre empresas y la función que valida el motivo que guarda una operación.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 90_000 });

const LISTA = "ANULAR_ENVIADO";

describe.skipIf(base === null)("motivos por empresa: las reglas en la base", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entorno: ReturnType<typeof crearEntornoDePrueba>;
  let dueno: pg.Client;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entorno = crearEntornoDePrueba(propia.base, 6);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await propia.destruir();
  });

  const empresa = async () => {
    const e = await crearEmpresaActiva(entorno);
    const p = await crearPersonaDeBase(dueno);
    await crearMembresiaDeBase(dueno, e.empresa, p.id, "GERENTE");
    const ctx = comoEmpresa(empresaId(e.empresa), personaId(p.id));
    const correr = <T>(trabajo: (db: TxDePrueba["db"]) => Promise<T>) =>
      entorno.ejecutar({ contexto: ctx, aislamiento: "read committed" }, async (tx) => ({
        ok: true as const,
        valor: await trabajo(tx.db),
      }));
    const alta = (texto: string, tipo = "CORRECCION_DE_CARGA") =>
      correr(async (db) => {
        const { rows } = await sql<{ id: string }>`
          insert into motivo (empresa_id, lista, tipo, texto) values (${e.empresa}, ${LISTA}, ${tipo}, ${texto}) returning id`.execute(
          db,
        );
        return rows[0]?.id as string;
      });
    const activar = (id: string, activo: boolean) =>
      correr((db) => sql`update motivo set activo = ${activo} where id = ${id}`.execute(db));
    return { id: e.empresa, correr, alta, activar };
  };
  const idDe = (r: unknown) => (r as { valor: string }).valor;
  /** El nombre de la restricción con la que la base rechazó (o el mensaje). */
  const rechazo = async (p: Promise<unknown>) =>
    p.then(
      (r) => {
        const x = r as { ok: boolean; error?: { restriccion?: string; tipo?: string } };
        return x.ok ? "ACEPTADO" : (x.error?.restriccion ?? x.error?.tipo ?? "ERROR");
      },
      (e: { constraint?: string; code?: string }) => e.constraint ?? e.code ?? "ERROR",
    );

  it("cada empresa nace con un «Otro» por lista, con el tipo más prudente, y solo ve los suyos", async () => {
    const a = await empresa();
    await empresa();
    const r = await a.correr(async (db) => {
      const { rows } = await sql<{ lista: string; tipo: string; texto: string; fijo: boolean }>`
        select lista, tipo, texto, fijo from motivo order by lista`.execute(db);
      return rows;
    });
    expect((r as { valor: unknown }).valor).toEqual([
      { lista: "ANULAR_ENVIADO", tipo: "SE_PERDIO_O_SE_CONSUMIO", texto: "Otro", fijo: true },
      { lista: "ANULAR_TICKET", tipo: "SE_PERDIO", texto: "Otro", fijo: true },
      { lista: "CERRAR_SIN_COBRAR", tipo: "SE_FUE_SIN_PAGAR", texto: "Otro", fijo: true },
      { lista: "DAR_POR_PERDIDA", tipo: "PERDIDA", texto: "Otro", fijo: true },
    ]);
  });

  it("no se repite un texto activo (sin distinguir mayúsculas ni acentos); desactivado, se puede volver a usar", async () => {
    const a = await empresa();
    const uno = idDe(await a.alta("Se cargó mal"));
    await a.alta("Era una promo");
    expect(await rechazo(a.alta("se cargo MAL"))).toContain("motivo_texto_activo_uk");
    await a.activar(uno, false);
    expect(await rechazo(a.alta("Se cargó mal"))).toBe("ACEPTADO");
  });

  it("no se borra, el tipo no cambia y «Otro» no se renombra ni se desactiva", async () => {
    const a = await empresa();
    const uno = idDe(await a.alta("Se cargó mal"));
    const otro = await a.correr(async (db) => {
      const { rows } = await sql<{
        id: string;
      }>`select id from motivo where fijo and lista = ${LISTA}`.execute(db);
      return rows[0]?.id as string;
    });
    expect(
      await rechazo(a.correr((db) => sql`delete from motivo where id = ${uno}`.execute(db))),
    ).not.toBe("ACEPTADO");
    expect(
      await rechazo(
        a.correr((db) =>
          sql`update motivo set tipo = 'NO_SE_PREPARO_O_VOLVIO' where id = ${uno}`.execute(db),
        ),
      ),
    ).not.toBe("ACEPTADO");
    await expect(dueno.query("delete from motivo where id = $1", [uno])).rejects.toThrow();
    await expect(
      dueno.query("update motivo set tipo = 'SE_PERDIO_O_SE_CONSUMIO' where id = $1", [uno]),
    ).rejects.toMatchObject({ constraint: "motivo_inmutable" });
    expect(await rechazo(a.activar(idDe(otro), false))).toContain("motivo_otro_fijo");
  });

  it("dos personas desactivan a la vez los dos últimos de un tipo: queda uno", async () => {
    for (let ronda = 0; ronda < 5; ronda++) {
      const a = await empresa();
      const x = idDe(await a.alta("Uno"));
      const y = idDe(await a.alta("Dos"));
      const rs = await Promise.all([rechazo(a.activar(x, false)), rechazo(a.activar(y, false))]);
      expect(rs.filter((r) => r === "ACEPTADO")).toHaveLength(1);
      const { rows } = await dueno.query<{ n: number }>(
        "select count(*)::int as n from motivo where empresa_id = $1 and tipo = 'CORRECCION_DE_CARGA' and activo",
        [a.id],
      );
      expect(rows[0]?.n).toBe(1);
    }
  });

  it("una empresa no ve, cambia ni carga motivos de otra", async () => {
    const a = await empresa();
    const b = await empresa();
    const deA = idDe(await a.alta("Solo de A"));
    const visto = await b.correr(
      async (db) => (await sql`select 1 from motivo where id = ${deA}`.execute(db)).rows.length,
    );
    expect((visto as { valor: number }).valor).toBe(0);
    await b.correr((db) => sql`update motivo set texto = 'Cambiado' where id = ${deA}`.execute(db));
    expect(
      await rechazo(
        b.correr((db) =>
          sql`insert into motivo (empresa_id, lista, tipo, texto) values (${a.id}, ${LISTA}, 'CORRECCION_DE_CARGA', 'Metido')`.execute(
            db,
          ),
        ),
      ),
    ).not.toBe("ACEPTADO");
    const { rows } = await dueno.query("select texto from motivo where id = $1", [deA]);
    expect(rows).toEqual([{ texto: "Solo de A" }]);
  });

  it("la función de uso: el motivo tiene que ser de la empresa, de la lista, estar activo, con su texto y, si es «Otro», con detalle", async () => {
    const a = await empresa();
    const b = await empresa();
    await dueno.query(
      `create table prueba_de_uso (empresa_id uuid not null, motivo_id uuid, motivo text, motivo_detalle text);
       create trigger uso before insert on prueba_de_uso for each row execute function motivo_validar_uso('ANULAR_ENVIADO', 'motivo', 'motivo_detalle')`,
    );
    const bueno = idDe(await a.alta("Se cargó mal"));
    const viejo = idDe(await a.alta("Viejo"));
    await a.activar(viejo, false);
    const ajeno = idDe(await b.alta("De B"));
    const fila = async (
      motivoId: string | null,
      texto: string | null,
      detalle: string | null = null,
    ) =>
      dueno
        .query("insert into prueba_de_uso values ($1, $2, $3, $4)", [
          a.id,
          motivoId,
          texto,
          detalle,
        ])
        .then(
          () => "ACEPTADO",
          (e: { constraint?: string }) => e.constraint,
        );
    const fijoDe = async (lista: string) =>
      (
        await dueno.query<{ id: string }>(
          "select id from motivo where empresa_id = $1 and lista = $2 and fijo",
          [a.id, lista],
        )
      ).rows[0]?.id as string;
    expect(await fila(null, "texto libre de antes")).toBe("ACEPTADO");
    expect(await fila(bueno, "Se cargó mal")).toBe("ACEPTADO");
    expect(await fila(bueno, "otra cosa")).toBe("motivo_texto_del_momento");
    expect(await fila(viejo, "Viejo")).toBe("motivo_no_disponible");
    expect(await fila(ajeno, "De B")).toBe("motivo_no_disponible");
    expect(await fila(await fijoDe("ANULAR_TICKET"), "Otro", "x")).toBe("motivo_no_disponible");
    expect(await fila(await fijoDe(LISTA), "Otro", "  ")).toBe("motivo_sin_detalle");
    expect(await fila(await fijoDe(LISTA), "Otro", "se rompió")).toBe("ACEPTADO");
  });
});
