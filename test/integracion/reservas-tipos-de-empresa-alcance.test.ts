import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  darDeBajaElTipoDeEmpresa,
  editarElTipoDeEmpresa,
} from "../../src/composicion/reservas-web";
import type { DependenciasDeReservasWeb } from "../../src/composicion/reservas-web-listas";
import type { Capacidad } from "../../src/modulos/reservas/publico";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { ahoraDeLaCorrida } from "./reloj-de-la-corrida";
import {
  armarCasosDeReservas,
  crearEntornoDeReservas,
  crearMundoDeReservas,
  sumarPersonaDeReservas,
  type MundoDeReservas,
} from "./reservas-apoyo";
import { personaConRolPropio } from "./roles-propios-apoyo";
import { nombreUnico } from "./unicos";

/**
 * El límite de DEC-RES-086 sobre los tipos de habitación de la EMPRESA, con una base real y dos conexiones: quien no alcanza a todas las sucursales que usan un tipo no lo renombra ni lo da
 * de baja. Previene: que alguien de una sucursal le cambie el dato a otra, también cuando la asignación ocurre a la vez.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 60_000 });

const id = (): string => randomUUID();
const DOBLE: Capacidad = {
  maximoAdultos: 2,
  maximoMenores: 0,
  plazas: 2,
  plazasEnCamaCompartida: 2,
  maximoCamasExtra: 0,
  maximoCunas: 0,
};
const FUERA = { ok: false, error: "SUCURSAL_FUERA_DE_ALCANCE" };

describe.skipIf(base === null)("reservas: tipos de la empresa y alcance", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeReservas>;
  let frenado: ReturnType<typeof crearEntornoDeReservas>;
  let dueno: pg.Client;
  let casos: ReturnType<typeof armarCasosDeReservas>;
  /** Los mismos casos, pero la transacción espera antes de auditar (con sus filas ya tomadas y escritas). */
  let lentos: ReturnType<typeof armarCasosDeReservas>;
  let freno: Promise<void> | null = null;
  let llego: (() => void) | null = null;
  let m: MundoDeReservas;
  let otra: MundoDeReservas;
  let ajena: string;
  let delegado: Parameters<ReturnType<typeof armarCasosDeReservas>["editarTipoDeEmpresa"]>[0];

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeReservas(propia.base, 8);
    frenado = crearEntornoDeReservas(propia.base, 2, (tx) => ({
      ...tx,
      auditoria: {
        registrar: async (entrada) => {
          llego?.();
          await freno;
          await tx.auditoria.registrar(entrada);
        },
      },
    }));
    casos = armarCasosDeReservas(entorno);
    lentos = armarCasosDeReservas(frenado);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    m = await crearMundoDeReservas(entornoBase, dueno);
    otra = await crearMundoDeReservas(entornoBase, dueno);
    ajena = (
      await dueno.query<{ id: string }>(
        "insert into sucursal (empresa_id, nombre) values ($1, $2) returning id",
        [m.empresa, nombreUnico("Ajena")],
      )
    ).rows[0]!.id;
    delegado = await personaConRolPropio(dueno, {
      empresa: m.empresa,
      sucursal: m.sucursal,
      acciones: ["tipos_de_empresa.editar"],
      ahora: ahoraDeLaCorrida(),
    });
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await frenado.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  const valor = <T, E>(r: { ok: true; valor: T } | { ok: false; error: E }): T => {
    if (!r.ok) throw new Error(JSON.stringify(r.error));
    return r.valor;
  };
  const deEmpresa = async () =>
    valor(await casos.crearTipoDeEmpresa(m.ctx(), { id: id(), nombre: nombreUnico("Doble") })).tipo;
  const deSucursal = async (sucursal: string) =>
    valor(
      await casos.crearTipoDeHabitacion(m.ctx(), {
        id: id(),
        sucursalId: sucursal,
        nombre: nombreUnico("Tipo"),
        encuadre: "HOSPEDAJE",
        capacidad: DOBLE,
      }),
    ).tipo;
  type DeSucursal = Awaited<ReturnType<typeof deSucursal>>;
  const pedidoDeAsignar = (tipo: DeSucursal, tipoDeEmpresaId: string) => ({
    tipoId: tipo.id,
    versionEsperada: tipo.version,
    nombre: tipo.nombre,
    encuadre: tipo.encuadre,
    tipoDeEmpresaId,
  });
  const usar = async (tipoDeEmpresaId: string, sucursal: string) =>
    valor(
      await casos.editarTipoDeHabitacion(
        m.ctx(),
        pedidoDeAsignar(await deSucursal(sucursal), tipoDeEmpresaId),
      ),
    ).tipo;
  const renombre = (tipo: { id: string; version: number }, nombre = nombreUnico("Nuevo")) => ({
    tipoDeEmpresaId: tipo.id,
    versionEsperada: tipo.version,
    nombre,
  });
  const baja = (tipo: { id: string; version: number }) => ({
    tipoDeEmpresaId: tipo.id,
    versionEsperada: tipo.version,
  });
  /** Lo que un rechazo no puede cambiar: la fila y la cantidad de auditorías del tipo. */
  const foto = async (tipoId: string) =>
    (
      await dueno.query(
        `select nombre, activo, version,
                (select count(*) from auditoria_empresa where entidad_id = t.id::text) as auditorias
           from tipo_de_habitacion_de_empresa t where id = $1`,
        [tipoId],
      )
    ).rows[0] as Record<string, unknown>;

  it("usado solo por sucursales propias, el delegado lo renombra", async () => {
    const tipo = await deEmpresa();
    await usar(tipo.id, m.sucursal);
    expect(await casos.editarTipoDeEmpresa(delegado, renombre(tipo))).toMatchObject({
      ok: true,
      valor: { yaEstaba: false },
    });
  });

  it("usado por una sucursal ajena (aunque ese tipo esté dado de baja) no lo renombra ni lo da de baja, y repetir no escribe", async () => {
    const tipo = await deEmpresa();
    await usar(tipo.id, m.sucursal);
    const suyo = await usar(tipo.id, ajena);
    const antes = await foto(tipo.id);
    const pedido = renombre(tipo);
    expect(await casos.editarTipoDeEmpresa(delegado, pedido)).toEqual(FUERA);
    expect(await casos.editarTipoDeEmpresa(delegado, pedido)).toEqual(FUERA);
    expect(await casos.darDeBajaTipoDeEmpresa(delegado, baja(tipo))).toEqual(FUERA);
    // Con la versión vieja también manda el alcance: no cuenta cómo está el tipo.
    expect(
      await casos.editarTipoDeEmpresa(delegado, { ...pedido, versionEsperada: tipo.version + 5 }),
    ).toEqual(FUERA);
    valor(
      await casos.desactivarTipoDeHabitacion(m.ctx(), {
        tipoId: suyo.id,
        versionEsperada: suyo.version,
      }),
    );
    expect(await casos.editarTipoDeEmpresa(delegado, pedido)).toEqual(FUERA);
    expect(await foto(tipo.id)).toEqual(antes);
    // Pedir el nombre que ya tiene no cambia nada de nadie.
    expect(await casos.editarTipoDeEmpresa(delegado, renombre(tipo, tipo.nombre))).toMatchObject({
      ok: true,
      valor: { yaEstaba: true },
    });
  });

  it("la pantalla recibe el aviso que dice a quién pedírselo, al renombrar y al dar de baja", async () => {
    const tipo = await deEmpresa();
    await usar(tipo.id, ajena);
    const web = {
      casosDeUso: () => casos,
      respuesta: { registrar: () => undefined },
    } as unknown as DependenciasDeReservasWeb;
    for (const respuesta of [
      await editarElTipoDeEmpresa(web, delegado, renombre(tipo)),
      await darDeBajaElTipoDeEmpresa(web, delegado, baja(tipo)),
    ]) {
      expect(respuesta).toMatchObject({
        ok: false,
        error: {
          codigo: "RESERVAS_TIPO_DE_EMPRESA_AJENO",
          clave: "reservas.error.tipo_de_empresa_ajeno",
        },
      });
    }
  });

  it("con alcance sobre todas se renombra; la baja se rechaza porque está en uso", async () => {
    const tipo = await deEmpresa();
    await usar(tipo.id, m.sucursal);
    await usar(tipo.id, ajena);
    const cambiado = valor(await casos.editarTipoDeEmpresa(m.ctx(), renombre(tipo))).tipo;
    expect(await casos.darDeBajaTipoDeEmpresa(m.ctx(), baja(cambiado))).toEqual({
      ok: false,
      error: "TIPO_DE_EMPRESA_EN_USO",
    });
  });

  it("sin permiso o desde otra empresa no se ve el motivo del alcance", async () => {
    const tipo = await deEmpresa();
    await usar(tipo.id, ajena);
    const operador = await sumarPersonaDeReservas(dueno, m, "OPERADOR");
    for (const [ctx, error] of [
      [operador(), "SIN_PERMISO"],
      [otra.ctx(), "TIPO_DE_EMPRESA_NO_ENCONTRADO"],
    ] as const) {
      expect(await casos.editarTipoDeEmpresa(ctx, renombre(tipo))).toEqual({ ok: false, error });
      expect(await casos.darDeBajaTipoDeEmpresa(ctx, baja(tipo))).toEqual({ ok: false, error });
    }
  });

  it.each(["renombrar", "dar de baja"] as const)(
    "%s mientras otra persona lo asigna en una sucursal ajena: se rechaza y queda la asignación",
    async (accion) => {
      const tipo = await deEmpresa();
      const suyo = await deSucursal(ajena);
      const antes = await foto(tipo.id);
      let soltar!: () => void;
      freno = new Promise<void>((r) => (soltar = r));
      const enElFreno = new Promise<void>((r) => (llego = r));
      const asignacion = lentos.editarTipoDeHabitacion(m.ctx(), pedidoDeAsignar(suyo, tipo.id));
      await enElFreno;
      llego = null;
      const cambio =
        accion === "renombrar"
          ? casos.editarTipoDeEmpresa(delegado, renombre(tipo))
          : casos.darDeBajaTipoDeEmpresa(delegado, baja(tipo));
      // El cambio tiene que quedar esperando la fila que la asignación tiene tomada.
      await expect
        .poll(
          async () =>
            (
              await dueno.query(
                "select 1 from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'",
              )
            ).rowCount,
          { timeout: 10_000 },
        )
        .toBeGreaterThan(0);
      soltar();
      freno = null;
      expect((await asignacion).ok).toBe(true);
      expect(await cambio).toEqual(FUERA);
      expect(await foto(tipo.id)).toEqual(antes);
    },
  );

  it("renombrar y dar de baja a la vez: entra uno solo, con una sola auditoría más", async () => {
    const tipo = await deEmpresa();
    const antes = await foto(tipo.id);
    const resultados = await Promise.all([
      casos.editarTipoDeEmpresa(delegado, renombre(tipo)),
      casos.darDeBajaTipoDeEmpresa(delegado, baja(tipo)),
    ]);
    expect(resultados.filter((r) => r.ok)).toHaveLength(1);
    const despues = await foto(tipo.id);
    expect(Number(despues["version"])).toBe(Number(antes["version"]) + 1);
    expect(Number(despues["auditorias"])).toBe(Number(antes["auditorias"]) + 1);
  });
});
