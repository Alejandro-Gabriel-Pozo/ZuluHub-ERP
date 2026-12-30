import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  armarCaja,
  crearEntornoDeCaja,
  otraSucursalDeCaja,
  sumarPersona,
  type TxDeCajaDePrueba,
} from "./caja-configuracion-apoyo";
import { crearMundoDeCobro, type MundoDeCobro } from "./caja-cobrar-apoyo";
import { claveNueva, conAhora, instanteLocal, pesos } from "./caja-operacion-apoyo";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { personaConRolPropio } from "./roles-propios-apoyo";

/**
 * T1a (PR-D1; plan v3 de Reservas, 14/12/2026; DEC-CAJ-122): devolver un ingreso de dinero sin ticket, con una base real. Cubre: el feliz (otro turno, por otro medio), devolver en partes y el tope,
 * la CONCURRENCIA (dos devoluciones a la vez que juntas pasan lo cobrado: entra una, nunca las dos), la IDEMPOTENCIA (la misma clave en serie y a la vez; otra huella), el ingreso anulado, anular la
 * devolución por su puerta (y no por la genérica), los permisos, el aislamiento por empresa y sucursal, los ids que no son un ingreso, sin turno abierto, el piso de efectivo y la atomicidad.
 */
/** C10: la salida o devolución que dejaría la caja bajo cero no escribe: avisa. */
const AVISO_DE_CAJA_EN_NEGATIVO = expect.objectContaining({
  codigo: "CONTROL_REQUIERE_CONFIRMACION",
  control: "caja.efectivo_negativo",
}) as unknown;

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });

type Fila = Record<string, unknown>;
const UUID_QUE_NO_EXISTE = "99999999-9999-4999-8999-999999999999";
const SIN_PERMISO = { ok: false, error: "SIN_PERMISO" };

describe.skipIf(base === null)("caja: devolver un ingreso de dinero", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeCaja>;
  let dueno: pg.Client;
  let caja: ReturnType<typeof armarCaja>;
  /** Fallas inyectadas (atomicidad): se ponen por prueba y se vuelven a `NINGUNA`. */
  let falla: "NINGUNA" | "EN_EL_ACTO" | "EN_LA_AUDITORIA" = "NINGUNA";

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    const conFallas = (tx: TxDeCajaDePrueba): TxDeCajaDePrueba => ({
      ...tx,
      movimientosDeDinero: {
        ...tx.movimientosDeDinero,
        insertar: async (nuevo) => {
          if (falla === "EN_EL_ACTO" && nuevo.sentido === "SALIDA") {
            throw new Error("falla inyectada al insertar el acto de la devolución");
          }
          return tx.movimientosDeDinero.insertar(nuevo);
        },
      },
      auditoria: {
        registrar: async (registro) => {
          if (falla === "EN_LA_AUDITORIA" && registro.accion === "INGRESO_DE_DINERO_DEVUELTO") {
            throw new Error("falla inyectada en la auditoría de la devolución");
          }
          await tx.auditoria.registrar(registro);
        },
      },
    });
    entorno = crearEntornoDeCaja(propia.base, 8, conFallas);
    caja = armarCaja(entorno);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  const casos = () => caja.casos;
  const filas = async <T extends Fila = Fila>(texto: string, parametros: unknown[] = []) =>
    (await dueno.query<T>(texto, parametros)).rows;
  const contar = async (texto: string, parametros: unknown[] = []) =>
    Number((await filas<{ n: string }>(texto, parametros))[0]?.n);
  const mundo = () => crearMundoDeCobro(entornoBase, dueno, caja, { rol: "GERENTE" });
  const en = (minutos = 0) => new Date(instanteLocal(1, "10:00").getTime() + minutos * 60_000);
  const ctxEn = (m: MundoDeCobro, minutos = 5) => conAhora(m.ctx(), en(minutos));
  const exito = async <T>(p: Promise<{ ok: true; valor: T } | { ok: false; error: unknown }>) => {
    const r = await p;
    if (!r.ok) throw new Error(`se esperaba ok y fue ${JSON.stringify(r.error)}`);
    return r.valor;
  };

  const abrir = async (m: MundoDeCobro, fondo = "1000.00", minutos = 0): Promise<string> =>
    (
      await exito(
        casos().abrirSesion(ctxEn(m, minutos), {
          claveDeIdempotencia: claveNueva(),
          sucursalId: m.sucursal,
          cajaId: m.cajaId,
          fondoInicial: pesos(fondo),
        }),
      )
    ).sesionId;
  /** Un ingreso de `monto` en efectivo (o por transferencia a la cuenta del banco). */
  const ingresar = async (
    m: MundoDeCobro,
    monto: string,
    medio: "EFECTIVO" | "TRANSFERENCIA" = "TRANSFERENCIA",
  ): Promise<string> =>
    (
      await exito(
        casos().registrarIngresoDeDinero(ctxEn(m), {
          claveDeIdempotencia: claveNueva(),
          cajaId: m.cajaId,
          concepto: "Seña",
          tercero: { nombre: "Pérez" },
          cobros: [
            {
              medioDePagoId: m.medios[medio],
              cuentaDeCobroId: medio === "EFECTIVO" ? null : m.cuentas.banco,
              importe: pesos(monto),
            },
          ],
        }),
      )
    ).movimientoDeDineroId;
  type Pedido = Parameters<ReturnType<typeof casos>["devolverIngresoDeDinero"]>[1];
  const devolver = (
    m: MundoDeCobro,
    ingresoId: string,
    monto: string,
    resto: Partial<Pedido> = {},
    ctx = ctxEn(m, 8),
  ) =>
    casos().devolverIngresoDeDinero(ctx, {
      claveDeIdempotencia: claveNueva(),
      cajaId: m.cajaId,
      ingresoId,
      medioDePagoId: m.medios.TRANSFERENCIA,
      cuentaDeCobroId: m.cuentas.banco,
      importe: pesos(monto),
      motivo: "Se cancela la reserva",
      ...resto,
    });
  const anularDevolucion = (m: MundoDeCobro, devolucionId: string, clave = claveNueva()) =>
    casos().anularDevolucion(ctxEn(m, 9), {
      claveDeIdempotencia: clave,
      devolucionId,
      motivo: "Se devolvió por error",
    });
  const devoluciones = (m: MundoDeCobro) =>
    filas<{ id: string; devuelve_a: string; importe: string; sesion_id: string }>(
      `select id, devuelve_a, importe::text as importe, sesion_id from movimiento_de_dinero
        where empresa_id = $1 and categoria = 'DEVOLUCION_DE_UN_COBRO' order by registrado_en, id`,
      [m.empresa],
    );
  const auditorias = (m: MundoDeCobro, accion: string) =>
    contar("select count(*) as n from auditoria_empresa where empresa_id = $1 and accion = $2", [
      m.empresa,
      accion,
    ]);
  const foto = async (m: MundoDeCobro) =>
    JSON.stringify({
      movimientos: await filas("select * from movimiento_caja where empresa_id = $1 order by id", [
        m.empresa,
      ]),
      actos: await filas("select * from movimiento_de_dinero where empresa_id = $1 order by id", [
        m.empresa,
      ]),
      auditoria: await contar("select count(*) as n from auditoria_empresa where empresa_id = $1", [
        m.empresa,
      ]),
    });

  it("FELIZ: un ingreso en efectivo de un turno ya cerrado se devuelve en otro turno por transferencia: un egreso y un acto atado al ingreso; nada queda por devolver", async () => {
    const m = await mundo();
    const primero = await abrir(m, "1000.00");
    const ingreso = await ingresar(m, "10000.00", "EFECTIVO");
    await exito(
      casos().cerrarSesion(ctxEn(m, 6), {
        sesionId: primero,
        conteo: { billetes: [{ denominacion: 1000, cantidad: 11 }], monedas: pesos("0.00") },
        otros: [],
        conformeGeneral: false,
        observacion: null,
      }),
    );
    const segundo = await abrir(m, "0.00", 7);
    const r = await exito(devolver(m, ingreso, "10000.00"));
    expect(r.yaExistia).toBe(false);
    expect(r.quedaPorDevolver).toEqual(pesos("0.00"));
    expect(r.devolucionId).toBe(r.movimientoDeDineroId);
    const [acto] = await devoluciones(m);
    expect(acto).toMatchObject({
      id: r.movimientoDeDineroId,
      devuelve_a: ingreso,
      importe: "10000.00",
      sesion_id: segundo,
    });
    const [egreso] = await filas<{ importe: string; medio_de_pago_id: string; sesion_id: string }>(
      "select importe::text as importe, medio_de_pago_id, sesion_id from movimiento_caja where id = $1",
      [r.movimientoId],
    );
    expect(egreso).toEqual({
      importe: "-10000.00",
      medio_de_pago_id: m.medios.TRANSFERENCIA,
      sesion_id: segundo,
    });
    expect(await auditorias(m, "INGRESO_DE_DINERO_DEVUELTO")).toBe(1);
  });

  it("EN PARTES: 4.000 y 6.000 entran; un centavo más es DEVOLUCION_SUPERA_LO_COBRADO y, agotado, SIN_COBRO_PARA_DEVOLVER; ninguno de los rechazos escribe", async () => {
    const m = await mundo();
    await abrir(m);
    const ingreso = await ingresar(m, "10000.00");
    expect((await exito(devolver(m, ingreso, "4000.00"))).quedaPorDevolver).toEqual(
      pesos("6000.00"),
    );
    const antes = await foto(m);
    expect(await devolver(m, ingreso, "6000.01")).toEqual({
      ok: false,
      error: "DEVOLUCION_SUPERA_LO_COBRADO",
    });
    expect(await foto(m)).toBe(antes);
    expect((await exito(devolver(m, ingreso, "6000.00"))).quedaPorDevolver).toEqual(pesos("0.00"));
    const agotado = await foto(m);
    expect(await devolver(m, ingreso, "0.01")).toEqual({
      ok: false,
      error: "SIN_COBRO_PARA_DEVOLVER",
    });
    expect(await foto(m)).toBe(agotado);
    expect(await devoluciones(m)).toHaveLength(2);
  });

  it("CONCURRENCIA: dos personas devuelven 7.000 de un ingreso de 10.000 a la vez, en los dos órdenes: entra una y la otra es DEVOLUCION_SUPERA_LO_COBRADO; nunca se devuelve más que lo cobrado", async () => {
    for (const vuelta of [0, 1, 2, 3]) {
      const m = await mundo();
      const segundo = await sumarPersona(dueno, m, "ADMINISTRADOR");
      await abrir(m);
      const ingreso = await ingresar(m, "10000.00");
      const a = () => devolver(m, ingreso, "7000.00");
      const b = () => devolver(m, ingreso, "7000.00", {}, conAhora(segundo(), en(8)));
      const resultados =
        vuelta % 2 === 0
          ? await Promise.all([a(), b()])
          : (await Promise.all([b(), a()])).reverse();
      const ok = resultados.filter((r) => r.ok);
      expect(ok, JSON.stringify(resultados)).toHaveLength(1);
      expect(resultados.find((r) => !r.ok)).toEqual({
        ok: false,
        error: "DEVOLUCION_SUPERA_LO_COBRADO",
      });
      const hechas = await devoluciones(m);
      expect(hechas.map((d) => d.importe)).toEqual(["7000.00"]);
      expect(await auditorias(m, "INGRESO_DE_DINERO_DEVUELTO")).toBe(1);
    }
  });

  it("la misma devolución dos veces con la misma clave: la segunda devuelve yaExistia y no escribe ni audita", async () => {
    const m = await mundo();
    await abrir(m);
    const ingreso = await ingresar(m, "10000.00");
    const clave = claveNueva();
    const primera = await exito(devolver(m, ingreso, "10000.00", { claveDeIdempotencia: clave }));
    const antes = await foto(m);
    // Repetir el pedido ya hecho devuelve lo hecho aunque ese mismo pedido haya agotado el tope.
    const segunda = await exito(devolver(m, ingreso, "10000.00", { claveDeIdempotencia: clave }));
    expect(segunda).toEqual({ ...primera, yaExistia: true });
    expect(await foto(m)).toBe(antes);
    expect(await auditorias(m, "INGRESO_DE_DINERO_DEVUELTO")).toBe(1);
    // La misma clave con otro importe, otro medio o otro motivo: CLAVE_REUTILIZADA, sin escribir.
    for (const otro of [
      { importe: pesos("9000.00") },
      { medioDePagoId: m.medios.EFECTIVO, cuentaDeCobroId: null },
      { motivo: "Otro motivo" },
    ]) {
      expect(
        await devolver(m, ingreso, "10000.00", { claveDeIdempotencia: clave, ...otro }),
      ).toEqual({
        ok: false,
        error: "CLAVE_REUTILIZADA",
      });
    }
    expect(await foto(m)).toBe(antes);
  });

  it("IDEMPOTENCIA · el doble clic: la misma clave a la vez deja UNA devolución y las dos respuestas apuntan a ella", async () => {
    const m = await mundo();
    await abrir(m);
    const ingreso = await ingresar(m, "10000.00");
    const clave = claveNueva();
    const [x, y] = await Promise.all([
      devolver(m, ingreso, "3000.00", { claveDeIdempotencia: clave }),
      devolver(m, ingreso, "3000.00", { claveDeIdempotencia: clave }),
    ]);
    expect(x.ok && y.ok, JSON.stringify({ x, y })).toBe(true);
    if (x.ok && y.ok) expect(x.valor.movimientoDeDineroId).toBe(y.valor.movimientoDeDineroId);
    expect(await devoluciones(m)).toHaveLength(1);
    expect(await auditorias(m, "INGRESO_DE_DINERO_DEVUELTO")).toBe(1);
  });

  it("ANULAR: la devolución se anula por su puerta (espejo del egreso) y lo devuelto vuelve a quedar; la anulación genérica de su egreso se rechaza; anular dos veces con la misma clave es idempotente", async () => {
    const m = await mundo();
    await abrir(m);
    const ingreso = await ingresar(m, "10000.00");
    const d = await exito(devolver(m, ingreso, "10000.00"));
    const generica = await casos().anularMovimientoDeCaja(ctxEn(m, 9), {
      claveDeIdempotencia: claveNueva(),
      movimientoId: d.movimientoId,
      motivo: "Por el camino genérico",
    });
    expect(generica).toEqual({ ok: false, error: "MOVIMIENTO_CON_DEVOLUCION" });
    const clave = claveNueva();
    const anulada = await exito(anularDevolucion(m, d.devolucionId, clave));
    expect(anulada.quedaPorDevolver).toEqual(pesos("10000.00"));
    expect(anulada.anulaciones).toHaveLength(1);
    const antes = await foto(m);
    expect((await exito(anularDevolucion(m, d.devolucionId, clave))).yaExistia).toBe(true);
    expect(await foto(m)).toBe(antes);
    expect(await anularDevolucion(m, d.devolucionId)).toEqual({
      ok: false,
      error: "DEVOLUCION_YA_ANULADA",
    });
    // Liberado el tope, se puede volver a devolver.
    expect((await exito(devolver(m, ingreso, "10000.00"))).quedaPorDevolver).toEqual(pesos("0.00"));
  });

  it("un ingreso ANULADO no se devuelve (INGRESO_YA_ANULADO), y uno con devolución no se anula (INGRESO_CON_DEVOLUCION)", async () => {
    const m = await mundo();
    await abrir(m);
    const anulado = await ingresar(m, "500.00");
    await exito(
      casos().anularIngresoDeDinero(ctxEn(m, 6), {
        claveDeIdempotencia: claveNueva(),
        movimientoDeDineroId: anulado,
        motivo: "Se cargó por error",
      }),
    );
    const antes = await foto(m);
    expect(await devolver(m, anulado, "100.00")).toEqual({
      ok: false,
      error: "INGRESO_YA_ANULADO",
    });
    expect(await foto(m)).toBe(antes);
    const conDevolucion = await ingresar(m, "500.00");
    await exito(devolver(m, conDevolucion, "100.00"));
    expect(
      await casos().anularIngresoDeDinero(ctxEn(m, 9), {
        claveDeIdempotencia: claveNueva(),
        movimientoDeDineroId: conDevolucion,
        motivo: "Se cargó por error",
      }),
    ).toEqual({ ok: false, error: "INGRESO_CON_DEVOLUCION" });
  });

  it("PERMISOS: el operador no devuelve ni anula la devolución; el administrador sí; nada se escribe en los rechazos", async () => {
    const m = await mundo();
    const operador = await sumarPersona(dueno, m, "OPERADOR", true);
    const administrador = await sumarPersona(dueno, m, "ADMINISTRADOR");
    await abrir(m);
    const ingreso = await ingresar(m, "10000.00");
    const antes = await foto(m);
    expect(await devolver(m, ingreso, "100.00", {}, conAhora(operador(), en(8)))).toEqual(
      SIN_PERMISO,
    );
    expect(await foto(m)).toBe(antes);
    const d = await exito(devolver(m, ingreso, "100.00", {}, conAhora(administrador(), en(8))));
    expect(
      await casos().anularDevolucion(conAhora(operador(), en(9)), {
        claveDeIdempotencia: claveNueva(),
        devolucionId: d.devolucionId,
        motivo: "Se devolvió por error",
      }),
    ).toEqual(SIN_PERMISO);
  });

  it("DELEGADO (condición del dueño, 23/12/2026): un empleado con un rol propio que tiene «devoluciones.registrar» devuelve y queda a su nombre; otro rol propio sin esa acción es rechazado sin escribir", async () => {
    const m = await mundo();
    await abrir(m);
    const ingreso = await ingresar(m, "10000.00");
    const empleado = (acciones: readonly string[]) =>
      personaConRolPropio(dueno, {
        empresa: m.empresa,
        sucursal: m.sucursal,
        acciones,
        ahora: en(8),
      });
    const sinElPermiso = await empleado(["cajas.ver", "ingresos_de_dinero.registrar"]);
    const conElPermiso = await empleado(["cajas.ver", "devoluciones.registrar"]);
    const antes = await foto(m);
    expect(await devolver(m, ingreso, "100.00", {}, sinElPermiso)).toEqual(SIN_PERMISO);
    expect(await foto(m)).toBe(antes);
    const d = await exito(devolver(m, ingreso, "100.00", {}, conElPermiso));
    expect(d.quedaPorDevolver).toEqual(pesos("9900.00"));
    expect(
      await filas("select registrado_por from movimiento_de_dinero where id = $1", [
        d.devolucionId,
      ]),
    ).toEqual([{ registrado_por: conElPermiso.personaId }]);
  });

  it("AISLAMIENTO: el ingreso de otra empresa no existe (ni para devolver ni para anular su devolución); el de otra sucursal no sale de esta caja; una salida o un id cualquiera no es un ingreso; nada se escribe", async () => {
    const m = await mundo();
    const otra = await mundo();
    await abrir(m);
    await abrir(otra);
    const deOtra = await ingresar(otra, "1000.00");
    const devolucionDeOtra = await exito(devolver(otra, deOtra, "100.00"));
    const antes = await foto(m);
    expect(await devolver(m, deOtra, "100.00")).toEqual({
      ok: false,
      error: "INGRESO_NO_ENCONTRADO",
    });
    expect(await devolver(m, UUID_QUE_NO_EXISTE, "100.00")).toEqual({
      ok: false,
      error: "INGRESO_NO_ENCONTRADO",
    });
    expect(await devolver(m, "no-es-un-uuid", "100.00")).toEqual({
      ok: false,
      error: "INGRESO_NO_ENCONTRADO",
    });
    expect(await anularDevolucion(m, devolucionDeOtra.devolucionId)).toEqual({
      ok: false,
      error: "DEVOLUCION_NO_ENCONTRADA",
    });
    expect(await devolver(m, deOtra, "100.00", { cajaId: otra.cajaId })).toEqual({
      ok: false,
      error: "CAJA_NO_ENCONTRADA",
    });
    // Una devolución (una SALIDA) no es un ingreso que se pueda devolver.
    const propio = await ingresar(m, "1000.00");
    const salida = await exito(devolver(m, propio, "100.00"));
    const conSalida = await foto(m);
    expect(await devolver(m, salida.movimientoDeDineroId, "10.00")).toEqual({
      ok: false,
      error: "INGRESO_NO_ENCONTRADO",
    });
    expect(await foto(m)).toBe(conSalida);
    expect(antes).not.toBe(conSalida);
    // Una caja de OTRA sucursal de la misma empresa no devuelve un ingreso de la primera.
    const dos = await otraSucursalDeCaja(dueno, m.empresa, "Sucursal dos");
    const cajaDos = (
      await filas<{ id: string }>(
        "insert into caja (empresa_id, sucursal_id, nombre) values ($1, $2, 'Caja 2') returning id",
        [m.empresa, dos],
      )
    )[0]?.id as string;
    await exito(
      casos().abrirSesion(ctxEn(m, 0), {
        claveDeIdempotencia: claveNueva(),
        sucursalId: dos,
        cajaId: cajaDos,
        fondoInicial: pesos("100.00"),
      }),
    );
    const conCajaDos = await foto(m);
    expect(
      await devolver(m, propio, "10.00", {
        cajaId: cajaDos,
        medioDePagoId: m.medios.EFECTIVO,
        cuentaDeCobroId: null,
      }),
    ).toEqual({ ok: false, error: "INGRESO_DE_OTRA_SUCURSAL" });
    expect(await foto(m)).toBe(conCajaDos);
  });

  it("SIN TURNO ABIERTO: con la caja cerrada se rechaza y no escribe nada (revisión 3: no hay camino alternativo)", async () => {
    const m = await mundo();
    const sesion = await abrir(m, "1000.00");
    const ingreso = await ingresar(m, "500.00");
    await exito(
      casos().cerrarSesion(ctxEn(m, 6), {
        sesionId: sesion,
        conteo: { billetes: [{ denominacion: 1000, cantidad: 1 }], monedas: pesos("0.00") },
        otros: [],
        conformeGeneral: true,
        observacion: null,
      }),
    );
    const antes = await foto(m);
    // La causa es propia (no es falta de permiso ni de saldo): la pantalla podrá decir qué pasa cuando tenga texto.
    expect(await devolver(m, ingreso, "100.00")).toEqual({
      ok: false,
      error: { codigo: "SIN_SESION_ABIERTA", cajaId: m.cajaId },
    });
    expect(await foto(m)).toBe(antes);
  });

  it("PISO DE CERO (DEC-CAJ-103): en efectivo, si la caja no tiene esa plata se bloquea sin escribir; por transferencia pasa", async () => {
    const m = await mundo();
    await abrir(m, "100.00");
    const ingreso = await ingresar(m, "5000.00");
    const antes = await foto(m);
    expect(
      await devolver(m, ingreso, "500.00", {
        medioDePagoId: m.medios.EFECTIVO,
        cuentaDeCobroId: null,
      }),
    ).toEqual({ ok: false, error: AVISO_DE_CAJA_EN_NEGATIVO });
    expect(await foto(m)).toBe(antes);
    expect((await exito(devolver(m, ingreso, "500.00"))).quedaPorDevolver).toEqual(
      pesos("4500.00"),
    );
  });

  it("ATOMICIDAD: si falla el acto no queda el egreso; si falla la auditoría, tampoco queda nada", async () => {
    const m = await mundo();
    await abrir(m);
    const ingreso = await ingresar(m, "1000.00");
    for (const f of ["EN_EL_ACTO", "EN_LA_AUDITORIA"] as const) {
      const antes = await foto(m);
      falla = f;
      try {
        await expect(devolver(m, ingreso, "100.00")).rejects.toThrow(/falla inyectada/);
      } finally {
        falla = "NINGUNA";
      }
      expect(await foto(m)).toBe(antes);
    }
  });

  it("CERRADURA Caja↔libro (T1b, DEC-CCL-013) · violación inyectada: sin el puerto `ingresosConAsientoVigente`, devolver y anular un ingreso fallan cerrado y no escriben nada", async () => {
    const sinPuerto = crearEntornoDeCaja(propia.base, 4, (tx) => ({
      ...tx,
      ingresosConAsientoVigente: undefined,
    }));
    try {
      const m = await mundo();
      await abrir(m);
      const ingreso = await ingresar(m, "1000.00");
      const antes = await foto(m);
      const casosSinPuerto = armarCaja(sinPuerto).casos;
      await expect(
        casosSinPuerto.devolverIngresoDeDinero(ctxEn(m, 8), {
          claveDeIdempotencia: claveNueva(),
          cajaId: m.cajaId,
          ingresoId: ingreso,
          medioDePagoId: m.medios.TRANSFERENCIA,
          cuentaDeCobroId: m.cuentas.banco,
          importe: pesos("100.00"),
          motivo: "Se cancela la reserva",
        }),
      ).rejects.toThrow(/ingresosConAsientoVigente/);
      await expect(
        casosSinPuerto.anularIngresoDeDinero(ctxEn(m, 8), {
          claveDeIdempotencia: claveNueva(),
          movimientoDeDineroId: ingreso,
          motivo: "Se cargó por error",
        }),
      ).rejects.toThrow(/ingresosConAsientoVigente/);
      expect(await foto(m)).toBe(antes);
    } finally {
      await sinPuerto.cerrar();
    }
  });

  it("CAJA↔LIBRO (DEC-CCL-013): la devolución de un ingreso con asiento vigente no se anula desde Caja y no escribe nada", async () => {
    const m = await mundo();
    await abrir(m);
    const ingreso = await ingresar(m, "1000.00");
    const { devolucionId } = await exito(devolver(m, ingreso, "100.00"));
    // El asiento se simula en el puerto: la devolución de un ingreso con asiento no se puede crear por la puerta de Caja.
    const conAsiento = crearEntornoDeCaja(propia.base, 4, (tx) => ({
      ...tx,
      ingresosConAsientoVigente: () => Promise.resolve(new Set([ingreso.toLowerCase()])),
    }));
    try {
      const antes = await foto(m);
      expect(
        await armarCaja(conAsiento).casos.anularDevolucion(ctxEn(m, 9), {
          claveDeIdempotencia: claveNueva(),
          devolucionId,
          motivo: "Se cargó por error",
        }),
      ).toEqual({ ok: false, error: "INGRESO_DE_CUENTA_CORRIENTE" });
      expect(await foto(m)).toBe(antes);
    } finally {
      await conAsiento.cerrar();
    }
  });

  it("las entradas inválidas se rechazan sin escribir nada", async () => {
    const m = await mundo();
    await abrir(m);
    const ingreso = await ingresar(m, "1000.00");
    const antes = await foto(m);
    expect(await devolver(m, ingreso, "0.00")).toEqual({ ok: false, error: "IMPORTE_INVALIDO" });
    expect(await devolver(m, ingreso, "-1.00")).toEqual({ ok: false, error: "IMPORTE_INVALIDO" });
    expect(await devolver(m, ingreso, "1.001")).toEqual({ ok: false, error: "IMPORTE_INVALIDO" });
    expect(await devolver(m, ingreso, "10.00", { motivo: "" })).toEqual({
      ok: false,
      error: "MOTIVO_INVALIDO",
    });
    expect(await devolver(m, ingreso, "10.00", { claveDeIdempotencia: "corta" })).toEqual({
      ok: false,
      error: "CLAVE_DE_IDEMPOTENCIA_INVALIDA",
    });
    expect(await foto(m)).toBe(antes);
  });
});
