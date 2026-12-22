import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import {
  REINTENTOS_EN_LA_SESION_DE_CAJA,
  repetirSiOtroGano,
} from "../../src/modulos/caja/casos-de-uso/comun";
import {
  devolverIngresoDeDineroEnTx,
  traducirErroresDeDevolucion,
  UNICAS_DE_LA_DEVOLUCION,
  type EntradaDeDevolverIngresoDeDinero,
  type SalidaDeDevolverIngresoDeDinero,
} from "../../src/modulos/caja/publico";
import { err, type Resultado } from "../../src/primitivas/resultado/resultado";
import {
  armarCaja,
  crearEntornoDeCaja,
  otraSucursalDeCaja,
  type TxDeCajaDePrueba,
} from "./caja-configuracion-apoyo";
import { crearMundoDeCobro, type MundoDeCobro } from "./caja-cobrar-apoyo";
import { claveNueva, conAhora, instanteLocal, pesos } from "./caja-operacion-apoyo";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";

/**
 * M2 (DEC-CAJ-126): devolver un ingreso DENTRO de la transacción de otro (`devolverIngresoDeDineroEnTx`), con una base real. Cubre: la puerta `desdeElLibro` (sin ella y por la puerta de Caja se
 * sigue rechazando el ingreso de una cuenta corriente), la CONCURRENCIA (dos devoluciones a la vez que juntas pasan lo cobrado: entra una), la IDEMPOTENCIA (la misma clave en serie y a la vez),
 * la ATOMICIDAD (si falla lo que sigue, no queda devolución), el aislamiento por empresa y sucursal y el requisito de transacción serializable.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });

describe.skipIf(base === null)("caja: devolver un ingreso dentro de otra transacción", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeCaja>;
  let conAsiento: ReturnType<typeof crearEntornoDeCaja>;
  let dueno: pg.Client;
  let caja: ReturnType<typeof armarCaja>;
  /** Los ingresos que «respaldan un asiento vigente del libro» (se simula el puerto que arma la composición). */
  const enElLibro = new Set<string>();

  const marcarEnElLibro = (tx: TxDeCajaDePrueba): TxDeCajaDePrueba => ({
    ...tx,
    ingresosConAsientoVigente: (_empresa, ids) =>
      Promise.resolve(new Set(ids.map((id) => id.toLowerCase()).filter((id) => enElLibro.has(id)))),
  });

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeCaja(propia.base, 8);
    conAsiento = crearEntornoDeCaja(propia.base, 8, marcarEnElLibro);
    caja = armarCaja(conAsiento);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await conAsiento.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  const mundo = () => crearMundoDeCobro(entornoBase, dueno, caja, { rol: "GERENTE" });
  const en = (minutos = 0) => new Date(instanteLocal(1, "10:00").getTime() + minutos * 60_000);
  const ctxEn = (m: MundoDeCobro, minutos = 5) => conAhora(m.ctx(), en(minutos));
  const exito = async <T>(p: Promise<{ ok: true; valor: T } | { ok: false; error: unknown }>) => {
    const r = await p;
    if (!r.ok) throw new Error(`se esperaba ok y fue ${JSON.stringify(r.error)}`);
    return r.valor;
  };

  const abrir = async (m: MundoDeCobro) => {
    await exito(
      caja.casos.abrirSesion(ctxEn(m, 0), {
        claveDeIdempotencia: claveNueva(),
        sucursalId: m.sucursal,
        cajaId: m.cajaId,
        fondoInicial: pesos("1000.00"),
      }),
    );
  };
  /** Un ingreso por transferencia que queda en la cuenta del cliente. */
  const ingresarEnElLibro = async (m: MundoDeCobro, monto: string): Promise<string> => {
    const { movimientoDeDineroId } = await exito(
      caja.casos.registrarIngresoDeDinero(ctxEn(m), {
        claveDeIdempotencia: claveNueva(),
        cajaId: m.cajaId,
        concepto: "Seña",
        tercero: { nombre: "Pérez" },
        cobros: [
          {
            medioDePagoId: m.medios.TRANSFERENCIA,
            cuentaDeCobroId: m.cuentas.banco,
            importe: pesos(monto),
          },
        ],
      }),
    );
    enElLibro.add(movimientoDeDineroId.toLowerCase());
    return movimientoDeDineroId;
  };
  const pedido = (
    m: MundoDeCobro,
    ingresoId: string,
    monto: string,
    clave = claveNueva(),
  ): EntradaDeDevolverIngresoDeDinero => ({
    claveDeIdempotencia: clave,
    cajaId: m.cajaId,
    ingresoId,
    medioDePagoId: m.medios.TRANSFERENCIA,
    cuentaDeCobroId: m.cuentas.banco,
    importe: pesos(monto),
    motivo: "Se cancela la reserva",
  });
  /** Como lo usa otro módulo: abre su transacción, devuelve, hace lo suyo (`despues`) y traduce el resultado. */
  const devolverEnTx = async (
    contexto: ContextoOperativo,
    entrada: EntradaDeDevolverIngresoDeDinero,
    opciones: Readonly<{
      desdeElLibro?: boolean;
      despues?: "RECHAZA" | "EXPLOTA";
      en?: ReturnType<typeof crearEntornoDeCaja>;
    }> = {},
  ) => {
    const { desdeElLibro = true, despues, en: transacciones = conAsiento } = opciones;
    const correr = () =>
      transacciones.ejecutar(
        { contexto, reintentos: REINTENTOS_EN_LA_SESION_DE_CAJA },
        async (tx): Promise<Resultado<SalidaDeDevolverIngresoDeDinero, unknown>> => {
          if (contexto.personaId === null) throw new Error("la prueba necesita una persona");
          const devuelta = await devolverIngresoDeDineroEnTx(
            tx,
            contexto,
            contexto.personaId,
            entrada,
            { desdeElLibro },
          );
          if (!devuelta.ok) return devuelta;
          if (despues === "EXPLOTA") throw new Error("falla inyectada después de devolver");
          if (despues === "RECHAZA") return err("LO_QUE_SIGUE_FALLO");
          return devuelta;
        },
      );
    return traducirErroresDeDevolucion(await repetirSiOtroGano(correr, UNICAS_DE_LA_DEVOLUCION));
  };

  const foto = async (m: MundoDeCobro) =>
    JSON.stringify({
      movimientos: (
        await dueno.query("select * from movimiento_caja where empresa_id = $1 order by id", [
          m.empresa,
        ])
      ).rows,
      actos: (
        await dueno.query("select * from movimiento_de_dinero where empresa_id = $1 order by id", [
          m.empresa,
        ])
      ).rows,
      auditorias: (
        await dueno.query(
          "select accion from auditoria_empresa where empresa_id = $1 order by id",
          [m.empresa],
        )
      ).rows,
    });
  const devueltas = async (m: MundoDeCobro) =>
    (
      await dueno.query<{ importe: string }>(
        `select importe::text as importe from movimiento_de_dinero
          where empresa_id = $1 and categoria = 'DEVOLUCION_DE_UN_COBRO'`,
        [m.empresa],
      )
    ).rows.map((f) => f.importe);

  it("PUERTA: con `desdeElLibro` devuelve el ingreso de una cuenta corriente; sin ella, y por la puerta de Caja aunque le manden la bandera, se rechaza sin escribir", async () => {
    const m = await mundo();
    await abrir(m);
    const ingreso = await ingresarEnElLibro(m, "1000.00");
    const antes = await foto(m);
    const rechazo = { ok: false, error: "INGRESO_DE_CUENTA_CORRIENTE" };
    expect(
      await devolverEnTx(ctxEn(m, 8), pedido(m, ingreso, "100.00"), { desdeElLibro: false }),
    ).toEqual(rechazo);
    const conBandera = { ...pedido(m, ingreso, "100.00"), desdeElLibro: true };
    expect(await caja.casos.devolverIngresoDeDinero(ctxEn(m, 8), conBandera)).toEqual(rechazo);
    expect(await foto(m)).toBe(antes);

    const hecha = await exito(devolverEnTx(ctxEn(m, 8), pedido(m, ingreso, "100.00")));
    expect(hecha.quedaPorDevolver).toEqual(pesos("900.00"));
    expect(await devueltas(m)).toEqual(["100.00"]);
    // Y desde Caja esa devolución no se puede anular: la cuenta del cliente ya la contó.
    expect(
      await caja.casos.anularDevolucion(ctxEn(m, 9), {
        claveDeIdempotencia: claveNueva(),
        devolucionId: hecha.devolucionId,
        motivo: "Se cargó por error",
      }),
    ).toEqual(rechazo);
  });

  it("CONCURRENCIA: dos devoluciones a la vez que juntas pasan lo cobrado: entra una y nunca las dos", async () => {
    const m = await mundo();
    await abrir(m);
    const ingreso = await ingresarEnElLibro(m, "10000.00");
    const resultados = await Promise.all([
      devolverEnTx(ctxEn(m, 8), pedido(m, ingreso, "6000.00")),
      devolverEnTx(ctxEn(m, 8), pedido(m, ingreso, "6000.00")),
    ]);
    expect(resultados.filter((r) => r.ok)).toHaveLength(1);
    expect(resultados.find((r) => !r.ok)).toEqual({
      ok: false,
      error: "DEVOLUCION_SUPERA_LO_COBRADO",
    });
    expect(await devueltas(m)).toEqual(["6000.00"]);
  });

  it("IDEMPOTENCIA: la misma clave dos veces seguidas no devuelve de nuevo; con otro importe es CLAVE_REUTILIZADA", async () => {
    const m = await mundo();
    await abrir(m);
    const ingreso = await ingresarEnElLibro(m, "1000.00");
    const clave = claveNueva();
    const primera = await exito(devolverEnTx(ctxEn(m, 8), pedido(m, ingreso, "1000.00", clave)));
    const antes = await foto(m);
    const segunda = await exito(devolverEnTx(ctxEn(m, 8), pedido(m, ingreso, "1000.00", clave)));
    expect(segunda).toEqual({ ...primera, yaExistia: true });
    expect(await devolverEnTx(ctxEn(m, 8), pedido(m, ingreso, "999.00", clave))).toEqual({
      ok: false,
      error: "CLAVE_REUTILIZADA",
    });
    expect(await foto(m)).toBe(antes);
  });

  it("IDEMPOTENCIA · el doble clic: la misma clave a la vez deja UNA devolución y las dos respuestas apuntan a ella", async () => {
    const m = await mundo();
    await abrir(m);
    const ingreso = await ingresarEnElLibro(m, "10000.00");
    const clave = claveNueva();
    const [x, y] = await Promise.all([
      devolverEnTx(ctxEn(m, 8), pedido(m, ingreso, "3000.00", clave)),
      devolverEnTx(ctxEn(m, 8), pedido(m, ingreso, "3000.00", clave)),
    ]);
    expect(x.ok && y.ok, JSON.stringify({ x, y })).toBe(true);
    if (x.ok && y.ok) expect(x.valor.movimientoDeDineroId).toBe(y.valor.movimientoDeDineroId);
    expect(await devueltas(m)).toEqual(["3000.00"]);
  });

  it("ATOMICIDAD: si lo que sigue en la transacción rechaza o explota, no queda egreso, acto ni auditoría", async () => {
    const m = await mundo();
    await abrir(m);
    const ingreso = await ingresarEnElLibro(m, "1000.00");
    const antes = await foto(m);
    expect(
      await devolverEnTx(ctxEn(m, 8), pedido(m, ingreso, "100.00"), { despues: "RECHAZA" }),
    ).toEqual({ ok: false, error: "LO_QUE_SIGUE_FALLO" });
    await expect(
      devolverEnTx(ctxEn(m, 8), pedido(m, ingreso, "100.00"), { despues: "EXPLOTA" }),
    ).rejects.toThrow(/falla inyectada/);
    expect(await foto(m)).toBe(antes);
  });

  it("AISLAMIENTO: el ingreso de otra empresa no existe y el de otra sucursal no sale de esta caja; nada se escribe", async () => {
    const m = await mundo();
    const otra = await mundo();
    await abrir(m);
    await abrir(otra);
    const deOtra = await ingresarEnElLibro(otra, "1000.00");
    const propio = await ingresarEnElLibro(m, "1000.00");
    const antes = await foto(m);
    const antesDeOtra = await foto(otra);
    expect(await devolverEnTx(ctxEn(m, 8), pedido(m, deOtra, "100.00"))).toEqual({
      ok: false,
      error: "INGRESO_NO_ENCONTRADO",
    });
    expect(await foto(m)).toBe(antes);
    expect(await foto(otra)).toBe(antesDeOtra);
    const dos = await otraSucursalDeCaja(dueno, m.empresa, "Sucursal dos");
    const { rows } = await dueno.query<{ id: string }>(
      "insert into caja (empresa_id, sucursal_id, nombre) values ($1, $2, 'Caja 2') returning id",
      [m.empresa, dos],
    );
    const cajaDos = rows[0]?.id as string;
    expect(
      await devolverEnTx(ctxEn(m, 8), { ...pedido(m, propio, "100.00"), cajaId: cajaDos }),
    ).toEqual({ ok: false, error: "INGRESO_DE_OTRA_SUCURSAL" });
    expect(await foto(m)).toBe(antes);
  });

  it("SERIALIZABLE: en una transacción de otro aislamiento se niega a escribir", async () => {
    const flojo = crearEntornoDeCaja(propia.base, 2, (tx) => ({
      ...marcarEnElLibro(tx),
      cobros: { ...tx.cobros, aislamientoDeLaTransaccion: () => Promise.resolve("read committed") },
    }));
    try {
      const m = await mundo();
      await abrir(m);
      const ingreso = await ingresarEnElLibro(m, "1000.00");
      const antes = await foto(m);
      await expect(
        devolverEnTx(ctxEn(m, 8), pedido(m, ingreso, "100.00"), { en: flojo }),
      ).rejects.toThrow(/serializable/);
      expect(await foto(m)).toBe(antes);
    } finally {
      await flojo.cerrar();
    }
  });
});
