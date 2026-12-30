import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { sql } from "kysely";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { personaId, type PersonaId } from "../../src/primitivas/identificadores/marca";
import { ok } from "../../src/primitivas/resultado/resultado";
import { nombreParaMostrarDesdeTexto } from "../../src/primitivas/texto/nombre-para-mostrar";
import {
  comoEmpresa,
  crearBaseAparte,
  crearEmpresaActiva,
  crearEntornoDePrueba,
  type EmpresaDePrueba,
} from "./entorno";
import { crearMembresiaDeBase, crearPersonaDeBase } from "./fixtures-identidad";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";

/**
 * Migración 0291 (nombre para mostrar): la base repite la forma de la primitiva, la aplicación solo lo cambia, la lectura es por empresa, todo cambio deja rastro
 * en la misma transacción (con quién; sin persona se rechaza) y la reversión frena con datos. Previene: un nombre que la pantalla o el papel no pueden mostrar, uno de otra empresa y un
 * cambio sin rastro.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const MIGRACION = "0291_nombre_para_mostrar.sql";
const REVERSION = "reversiones/0291_revertir_nombre_para_mostrar.sql";

const codigoDe = (consulta: Promise<unknown>): Promise<string | null> =>
  consulta.then(
    () => null,
    (e: { code?: string }) => e.code ?? "?",
  );

describe.skipIf(base === null)("migración 0291: nombre para mostrar", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entorno: ReturnType<typeof crearEntornoDePrueba>;
  let dueno: pg.Client;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entorno = crearEntornoDePrueba(propia.base, 4);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await propia.destruir();
  });

  type Escenario = EmpresaDePrueba & { actor: PersonaId; miembro: PersonaId };
  const escenario = async (): Promise<Escenario> => {
    const e = await crearEmpresaActiva(entorno);
    const gerente = await crearPersonaDeBase(dueno);
    const operador = await crearPersonaDeBase(dueno);
    await crearMembresiaDeBase(dueno, e.empresa, gerente.id, "GERENTE");
    await crearMembresiaDeBase(dueno, e.empresa, operador.id, "OPERADOR");
    return { ...e, actor: personaId(gerente.id), miembro: personaId(operador.id) };
  };

  const historial = async (empresa: string) =>
    (
      await dueno.query<Record<string, unknown>>(
        `select actor_persona_id, entidad, entidad_id, antes, despues, creado_en is not null as con_fecha
           from auditoria_empresa where empresa_id = $1 and accion = 'NOMBRE_PARA_MOSTRAR_CAMBIADO' order by id`,
        [empresa],
      )
    ).rows;

  const nombreGuardado = async (e: Escenario) =>
    (
      await dueno.query<{ nombre_para_mostrar: string | null }>(
        "select nombre_para_mostrar from membresia where empresa_id = $1 and persona_id = $2",
        [e.empresa, e.miembro],
      )
    ).rows[0]?.nombre_para_mostrar;

  it("la base acepta exactamente lo que la primitiva deja en forma canónica (todo el plano básico y los bordes)", async () => {
    const { rows } = await dueno.query<{ expresion: string }>(
      `select pg_get_expr(conbin, conrelid) as expresion from pg_constraint
        where conname = 'membresia_nombre_para_mostrar_ck' and conrelid = 'public.membresia'::regclass`,
    );
    const textos = [
      "",
      " ",
      "Ana",
      " Ana",
      "Ana ",
      "Ana  Paz",
      "Ana Paz",
      "-Ana",
      "+Ana",
      "123",
      "a".repeat(40),
      "a".repeat(41),
      "José",
      "Ana 😀",
    ];
    for (let c = 1; c <= 0xffff; c += 1) {
      if (c >= 0xd800 && c <= 0xdfff) continue;
      textos.push(`a${String.fromCharCode(c)}b`, String.fromCharCode(c));
    }
    const admitidos = await dueno.query<{ admitido: boolean }>(
      `select ${rows[0]?.expresion as string} as admitido
         from unnest($1::text[]) with ordinality as m(nombre_para_mostrar, n) order by n`,
      [textos],
    );
    const distintos = textos.filter((texto, i) => {
      const r = nombreParaMostrarDesdeTexto(texto);
      const esCanonico = r.ok && r.valor === texto;
      return admitidos.rows[i]?.admitido !== esCanonico;
    });
    expect(distintos).toEqual([]);
  });

  it("la aplicación solo lo cambia: en el alta de una membresía no tiene privilegio sobre la columna", async () => {
    const { rows } = await dueno.query<{ rol: string; privilegio: string }>(
      `select grantee as rol, privilege_type as privilegio from information_schema.column_privileges
        where table_name = 'membresia' and column_name = 'nombre_para_mostrar' and privilege_type <> 'SELECT'
          and grantee like 'pedernal\\_%'`,
    );
    expect(rows).toEqual([{ rol: "pedernal_app", privilegio: "UPDATE" }]);
  });

  it("sin una persona identificada no se escribe, ni siquiera como dueño de la base", async () => {
    const e = await escenario();
    expect(
      await codigoDe(
        dueno.query("update membresia set nombre_para_mostrar = 'Ana' where empresa_id = $1", [
          e.empresa,
        ]),
      ),
    ).toBe("42501");
    expect(await nombreGuardado(e)).toBeNull();
    expect(await historial(e.empresa)).toEqual([]);
  });

  describe("el rastro y el aislamiento, escribiendo como la aplicación", () => {
    const escribir = (
      e: Escenario,
      nombre: string | null,
      contexto = comoEmpresa(e.empresa, e.actor),
    ) =>
      entorno.ejecutar({ contexto }, async (tx) => {
        await sql`update membresia set nombre_para_mostrar = ${nombre}
                   where empresa_id = ${e.empresa} and persona_id = ${e.miembro}`.execute(tx.db);
        return ok(null);
      });

    it("cada cambio deja quién, cuándo, antes y después; repetir el mismo valor no deja nada", async () => {
      const e = await escenario();
      await escribir(e, "Ana");
      await escribir(e, "Ana");
      await escribir(e, "Ani");
      await escribir(e, null);
      const fila = (antes: string | null, despues: string | null) => ({
        actor_persona_id: e.actor,
        entidad: "membresia",
        entidad_id: e.miembro,
        antes: { nombreParaMostrar: antes },
        despues: { nombreParaMostrar: despues },
        con_fecha: true,
      });
      expect(await historial(e.empresa)).toEqual([
        fila(null, "Ana"),
        fila("Ana", "Ani"),
        fila("Ani", null),
      ]);
      expect(
        await codigoDe(
          dueno.query("delete from auditoria_empresa where empresa_id = $1", [e.empresa]),
        ),
      ).toBe("42501");
    });

    it("el rastro va en la misma transacción: si se deshace el cambio, se deshace el rastro", async () => {
      const e = await escenario();
      const roto = entorno.ejecutar({ contexto: comoEmpresa(e.empresa, e.actor) }, async (tx) => {
        await sql`update membresia set nombre_para_mostrar = 'Ana'
                   where empresa_id = ${e.empresa} and persona_id = ${e.miembro}`.execute(tx.db);
        throw new Error("corte");
      });
      await expect(roto).rejects.toThrow("corte");
      expect(await nombreGuardado(e)).toBeNull();
      expect(await historial(e.empresa)).toEqual([]);
    });

    it("la fila del gerente no se deja escribir sin la marca del guardado", async () => {
      const e = await escenario();
      const contexto = comoEmpresa(e.empresa, e.actor);
      const r = await entorno.ejecutar({ contexto }, async (tx) => {
        const escrito = await sql`update membresia set nombre_para_mostrar = 'Jefe'
                                   where empresa_id = ${e.empresa} and persona_id = ${e.actor}`.execute(
          tx.db,
        );
        return ok(Number(escrito.numAffectedRows ?? 0n));
      });
      expect(r).toEqual({ ok: true, valor: 0 });
    });

    it("con la marca del guardado, del gerente sigue sin poder cambiarse otra cosa que el nombre", async () => {
      const e = await escenario();
      const contexto = comoEmpresa(e.empresa, e.actor);
      const conMarca = (cambio: ReturnType<typeof sql>) =>
        entorno.ejecutar({ contexto }, async (tx) => {
          await sql`select set_config('app.nombre_del_gerente', 'si', true)`.execute(tx.db);
          await sql`update membresia set ${cambio}
                     where empresa_id = ${e.empresa} and persona_id = ${e.actor}`.execute(tx.db);
          return ok(null);
        });
      expect(await conMarca(sql`activo = false`)).toMatchObject({ ok: false });
      expect(await conMarca(sql`rol = 'ADMINISTRADOR'`)).toMatchObject({ ok: false });
      expect(await conMarca(sql`rol = 'OPERADOR'`)).toMatchObject({ ok: false });
      const { rows } = await dueno.query(
        "select rol, activo from membresia where empresa_id = $1 and persona_id = $2",
        [e.empresa, e.actor],
      );
      expect(rows).toEqual([{ rol: "GERENTE", activo: true }]);
    });

    it("la base rechaza una forma inválida y no deja rastro", async () => {
      const e = await escenario();
      expect(await escribir(e, "  ")).toEqual({
        ok: false,
        error: { tipo: "Check", restriccion: "membresia_nombre_para_mostrar_ck" },
      });
      expect(await escribir(e, "a".repeat(41))).toEqual({
        ok: false,
        error: { tipo: "Check", restriccion: "membresia_nombre_para_mostrar_ck" },
      });
      expect(await nombreGuardado(e)).toBeNull();
      expect(await historial(e.empresa)).toEqual([]);
    });

    it("otra empresa no lo cambia ni lo lee; la lectura filtra por la empresa pedida", async () => {
      const a = await escenario();
      const b = await escenario();
      // La misma persona es miembro de las dos empresas: el nombre es de cada membresía.
      await crearMembresiaDeBase(dueno, b.empresa, a.miembro, "OPERADOR");
      await escribir(a, "Ana");
      await escribir(a, "Intrusa", comoEmpresa(b.empresa, b.actor));
      expect(await nombreGuardado(a)).toBe("Ana");

      const leer = (
        contexto: ReturnType<typeof comoEmpresa>,
        empresa: EmpresaDePrueba["empresa"],
      ) =>
        entorno.ejecutar({ contexto }, async (tx) =>
          ok(await tx.membresias.nombresParaMostrar(empresa, [a.miembro, a.actor])),
        );
      expect(await leer(comoEmpresa(a.empresa, a.actor), a.empresa)).toEqual({
        ok: true,
        valor: [{ personaId: a.miembro, nombre: "Ana" }],
      });
      expect(await leer(comoEmpresa(b.empresa, b.actor), a.empresa)).toEqual({
        ok: true,
        valor: [],
      });
      expect(await leer(comoEmpresa(b.empresa, b.actor), b.empresa)).toEqual({
        ok: true,
        valor: [],
      });
      expect(await historial(b.empresa)).toEqual([]);
    });
  });
});

describe.skipIf(base === null)("migración 0291: reversión", () => {
  const montar = async () => {
    const aparte = await crearBaseAparte(base as NonNullable<typeof base>);
    const c = new pg.Client({ connectionString: aparte.base.dueno });
    await c.connect();
    const reversion = await readFile(join(CARPETA_DE_MIGRACIONES, REVERSION), "utf8");
    const columna = async () =>
      (
        await c.query(
          "select 1 from information_schema.columns where table_name = 'membresia' and column_name = 'nombre_para_mostrar'",
        )
      ).rowCount;
    const cerrar = async () => {
      await c.end();
      await aparte.destruir();
    };
    return { c, reversion, columna, cerrar };
  };

  it("con un nombre cargado FRENA (55000) y no cambia nada", async () => {
    const { c, reversion, columna, cerrar } = await montar();
    try {
      const tenant = await c.query<{ id: string }>(
        "insert into tenant (nombre) values ('t-0291') returning id",
      );
      const empresa = await c.query<{ id: string }>(
        "insert into empresa (tenant_id, cuit, razon_social) values ($1, '30712345671', 'E') returning id",
        [tenant.rows[0]?.id],
      );
      const persona = await crearPersonaDeBase(c);
      await crearMembresiaDeBase(c, empresa.rows[0]?.id as string, persona.id);
      // El disparador exige una persona identificada: para sembrar el dato se lo apaga solo en esta base descartable.
      await c.query(
        "alter table membresia disable trigger membresia_nombre_para_mostrar_auditoria",
      );
      await c.query("update membresia set nombre_para_mostrar = 'Ana'");
      expect(await codigoDe(c.query(reversion))).toBe("55000");
      expect(await columna()).toBe(1);
    } finally {
      await cerrar();
    }
  });

  it("sin datos revierte, avisa si se repite y la migración se puede volver a aplicar", async () => {
    const { c, reversion, columna, cerrar } = await montar();
    try {
      await c.query(reversion);
      expect(await columna()).toBe(0);
      expect(
        (await c.query("select 1 from migracion where nombre = $1", [MIGRACION])).rowCount,
      ).toBe(0);
      expect(await codigoDe(c.query(reversion))).toBe("55000");
      await c.query(await readFile(join(CARPETA_DE_MIGRACIONES, MIGRACION), "utf8"));
      expect(await columna()).toBe(1);
    } finally {
      await cerrar();
    }
  });
});
