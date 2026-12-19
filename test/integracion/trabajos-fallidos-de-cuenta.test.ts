import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearTrabajosDePostgres, type TrabajosDb } from "../../src/adaptadores/postgres/trabajos";
import { crearTransacciones } from "../../src/adaptadores/postgres/transacciones";
import { TRABAJO_CARGAR_FACTURA_A_CUENTA } from "../../src/composicion/barrido-de-facturas-a-cuenta";
import type { Conexiones } from "../../src/composicion/conexiones";
import { TRABAJO_APLICAR_NOTA_DE_CREDITO } from "../../src/composicion/notas-de-credito-a-cuenta";
import { contarFallidosDeCuenta } from "../../src/composicion/trabajos-fallidos-de-cuenta";
import type { TrabajosReencolables } from "../../src/puertos/trabajos";
import { crearBaseAparte, crearEmpresaActiva, crearEntornoDePrueba } from "./entorno";
import { ahoraDeLaCorrida } from "./reloj-de-la-corrida";

/**
 * Los trabajos que cargan facturas y aplican notas a la cuenta del cliente que quedaron FALLIDOS se cuentan por empresa y por tipo, y solo se devuelven números e identificadores (nada del error ni de los datos). Con
 * una base real y el rol de la aplicación: cuenta solo los FALLIDOS de ESA empresa y de esos dos tipos, separa los de «sin acceso», no cuenta HECHO ni PENDIENTE y no mezcla empresas. NO corre sin Postgres 18.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });

describe.skipIf(base === null)("cron: los trabajos de cuenta corriente fallidos se cuentan", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let dueno: pg.Client;
  let conexiones: Conexiones;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    const transacciones = crearTransacciones<{ trabajos: TrabajosReencolables }>({
      urls: { OPERATIVO: propia.base.app },
      armar: (db) => ({ trabajos: crearTrabajosDePostgres(db.withTables<TrabajosDb>()) }),
      maximoDeConexiones: 4,
      clave: propia.base.clave,
    });
    conexiones = { transaccionesDeApp: () => transacciones } as unknown as Conexiones;
  });
  afterAll(async () => {
    await dueno.end();
    await propia.destruir();
  });

  let clave = 0;
  const trabajo = (
    empresa: string,
    tipo: string,
    estado: "PENDIENTE" | "HECHO" | "FALLIDO",
    error: string | null = null,
  ) =>
    dueno.query(
      `insert into trabajo (empresa_id, tipo, clave_idempotencia, estado, ultimo_error) values ($1, $2, $3, $4, $5)`,
      [empresa, tipo, `clave-${(clave += 1)}`, estado, error],
    );
  const nueva = async () =>
    (await crearEmpresaActiva(crearEntornoDePrueba(propia.base, 2))).empresa;

  it("cuenta los fallidos por empresa y tipo, separa los de sin acceso y no mezcla empresas, estados ni tipos", async () => {
    const a = await nueva();
    const b = await nueva();
    const limpia = await nueva();
    await trabajo(a, TRABAJO_CARGAR_FACTURA_A_CUENTA, "FALLIDO", "ACTOR_SIN_ACCESO");
    await trabajo(a, TRABAJO_CARGAR_FACTURA_A_CUENTA, "FALLIDO", "DATOS_INVALIDOS");
    await trabajo(a, TRABAJO_CARGAR_FACTURA_A_CUENTA, "HECHO");
    await trabajo(a, TRABAJO_CARGAR_FACTURA_A_CUENTA, "PENDIENTE");
    await trabajo(a, TRABAJO_APLICAR_NOTA_DE_CREDITO, "FALLIDO", "ACTOR_SIN_ACCESO");
    await trabajo(a, "fiscal.reconciliar", "FALLIDO", "ACTOR_SIN_ACCESO");
    await trabajo(b, TRABAJO_APLICAR_NOTA_DE_CREDITO, "FALLIDO", "DATOS_INVALIDOS");
    await trabajo(limpia, TRABAJO_CARGAR_FACTURA_A_CUENTA, "HECHO");

    const r = await contarFallidosDeCuenta(
      conexiones,
      [a, b, limpia] as unknown as Parameters<typeof contarFallidosDeCuenta>[1],
      ahoraDeLaCorrida(),
    );
    expect(r.fallas).toEqual([]);
    expect(
      [...r.porEmpresa].sort((x, y) =>
        `${x.empresaId}${x.tipo}`.localeCompare(`${y.empresaId}${y.tipo}`),
      ),
    ).toEqual(
      [
        { empresaId: a, tipo: TRABAJO_CARGAR_FACTURA_A_CUENTA, total: 2, sinAcceso: 1 },
        { empresaId: a, tipo: TRABAJO_APLICAR_NOTA_DE_CREDITO, total: 1, sinAcceso: 1 },
        { empresaId: b, tipo: TRABAJO_APLICAR_NOTA_DE_CREDITO, total: 1, sinAcceso: 0 },
      ].sort((x, y) => `${x.empresaId}${x.tipo}`.localeCompare(`${y.empresaId}${y.tipo}`)),
    );
    // Solo identificadores y números: ninguna clave del resultado habla del error ni de los datos del trabajo.
    expect(Object.keys(r.porEmpresa[0] ?? {}).sort()).toEqual([
      "empresaId",
      "sinAcceso",
      "tipo",
      "total",
    ]);
  });

  it("una empresa sin trabajos fallidos no figura, y una lista vacía de empresas da un resumen vacío", async () => {
    const limpia = await nueva();
    expect(
      await contarFallidosDeCuenta(
        conexiones,
        [limpia] as unknown as Parameters<typeof contarFallidosDeCuenta>[1],
        ahoraDeLaCorrida(),
      ),
    ).toEqual({ porEmpresa: [], fallas: [] });
    expect(await contarFallidosDeCuenta(conexiones, [], ahoraDeLaCorrida())).toEqual({
      porEmpresa: [],
      fallas: [],
    });
  });

  it("si el conteo de una empresa falla, se anota el tipo de la falla (nunca el mensaje) y se sigue con las demás", async () => {
    const buena = await nueva();
    await trabajo(buena, TRABAJO_CARGAR_FACTURA_A_CUENTA, "FALLIDO");
    const rota = {
      transaccionesDeApp: () => ({
        ejecutar: () => Promise.reject(new Error("secreto: postgres://usuario:clave@host")),
      }),
    } as unknown as Conexiones;
    const r = await contarFallidosDeCuenta(
      rota,
      [buena] as unknown as Parameters<typeof contarFallidosDeCuenta>[1],
      ahoraDeLaCorrida(),
    );
    expect(r.porEmpresa).toEqual([]);
    expect(r.fallas).toHaveLength(1);
    expect(JSON.stringify(r.fallas)).not.toContain("postgres://");
  });
});
