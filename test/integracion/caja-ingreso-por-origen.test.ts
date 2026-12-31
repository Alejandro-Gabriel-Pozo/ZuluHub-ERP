import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { err, ok, type Resultado } from "../../src/primitivas/resultado/resultado";
import { cajaParaCompras } from "../../src/modulos/caja/publico";
import type { ErrorAlIngresar } from "../../src/modulos/caja/egreso/contrato";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import {
  armarCaja,
  crearEntornoDeCaja,
  otraSucursalDeCaja,
  type TxDeCajaDePrueba,
} from "./caja-configuracion-apoyo";
import {
  claveNueva,
  conAhora,
  crearMundoDeOperacion,
  instanteLocal,
  pesos,
  type MundoDeOperacion,
} from "./caja-operacion-apoyo";

/**
 * PR-CAJ-5: el ingreso por origen (el reintegro del proveedor en efectivo entra a la caja abierta) y su anulación, con una base real. Cada prueba corre las funciones del puerto
 * `cajaParaCompras` dentro de una transacción serializable real, como las llamaría Compras. Cubre: el feliz (el esperado sube y no es «cobrado»), la idempotencia (doble clic, otro
 * importe, tras el cierre), la concurrencia (mismo origen, orígenes distintos, ingreso contra inicio del cierre, anulación contra egreso, dos anulaciones), la caja sin sesión, la anulación
 * (espejo, piso de cero, ya anulada, sin ingreso, sesión cerrada), la atomicidad con la transacción de quien llama, el aislamiento entre empresas, el dinero y las fechas.
 */
/** C10: la salida o devolución que dejaría la caja bajo cero no escribe: avisa. */
const AVISO_DE_CAJA_EN_NEGATIVO = expect.objectContaining({
  codigo: "CONTROL_REQUIERE_CONFIRMACION",
  control: "caja.efectivo_negativo",
}) as unknown;

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

type Fila = Record<string, unknown>;
const SIN_EFECTIVO = { ok: false, error: "CAJA_SIN_EFECTIVO_SUFICIENTE" };
const origenNuevo = () => ({ tipo: "REINTEGRO_DE_PROVEEDOR" as const, id: claveNueva() });

describe.skipIf(base === null)("caja: ingreso por origen (reintegro del proveedor)", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeCaja>;
  let dueno: pg.Client;
  let caja: ReturnType<typeof armarCaja>;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeCaja(propia.base, 12);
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
  const mundo = () =>
    crearMundoDeOperacion(entornoBase, dueno, caja, {
      rol: "GERENTE",
      plan: ["caja", "cierre", "compras"],
    });
  const en = (minutos = 0) => new Date(instanteLocal(1, "10:00").getTime() + minutos * 60_000);
  const ctxEn = (m: MundoDeOperacion, minutos = 5) => conAhora(m.ctx(), en(minutos));

  const abrir = async (m: MundoDeOperacion, fondo = "0.00"): Promise<string> => {
    const r = await casos().abrirSesion(ctxEn(m, 0), {
      claveDeIdempotencia: claveNueva(),
      sucursalId: m.sucursal,
      cajaId: m.cajaId,
      fondoInicial: pesos(fondo),
    });
    if (!r.ok) throw new Error(`no se pudo abrir la sesión: ${JSON.stringify(r.error)}`);
    return r.valor.sesionId;
  };
  /** Las funciones del puerto, dentro de UNA transacción serializable real (la de Compras, aquí sola). */
  const ingresar = (
    m: MundoDeOperacion,
    origen: Parameters<typeof cajaParaCompras.registrarIngresoEnTx>[2]["origen"] = origenNuevo(),
    resto: Partial<Parameters<typeof cajaParaCompras.registrarIngresoEnTx>[2]> = {},
    ctx = ctxEn(m),
  ) =>
    entorno.ejecutar({ contexto: ctx, reintentos: 20 }, (tx: TxDeCajaDePrueba) =>
      cajaParaCompras.registrarIngresoEnTx(tx, ctx, {
        cajaId: m.cajaId,
        sucursalId: m.sucursal,
        origen,
        importe: pesos("10000.00"),
        motivo: "Reintegro del proveedor",
        ...resto,
      }),
    );
  const anularIngreso = (
    m: MundoDeOperacion,
    origen: ReturnType<typeof origenNuevo>,
    motivo = "Se anula el reintegro",
    ctx = ctxEn(m, 10),
  ) =>
    entorno.ejecutar({ contexto: ctx, reintentos: 20 }, (tx: TxDeCajaDePrueba) =>
      cajaParaCompras.anularIngresoEnTx(tx, ctx, { origen, motivo }),
    );
  const efectivoDe = async (m: MundoDeOperacion) =>
    (
      await filas<{ id: string }>(
        "select id from medio_de_pago where empresa_id = $1 and tipo = 'EFECTIVO'",
        [m.empresa],
      )
    )[0]?.id as string;
  const gastar = async (m: MundoDeOperacion, importe: string) =>
    casos().registrarSalidaDeDinero(ctxEn(m, 7), {
      claveDeIdempotencia: claveNueva(),
      cajaId: m.cajaId,
      medioDePagoId: await efectivoDe(m),
      cuentaDeCobroId: null,
      categoria: "PROPINA_ENTREGADA",
      importe: pesos(importe),
      motivo: "Propina",
      tercero: { nombre: "Pérez" },
    });
  const esperado = async (m: MundoDeOperacion, sesionId: string) =>
    (
      await filas<{ t: string }>(
        "select coalesce(sum(importe), 0)::text as t from movimiento_caja where empresa_id = $1 and sesion_id = $2 and medio_de_pago_id = $3",
        [m.empresa, sesionId, await efectivoDe(m)],
      )
    )[0]?.t;
  const movimientos = (m: MundoDeOperacion, clase: string) =>
    contar("select count(*) as n from movimiento_caja where empresa_id = $1 and clase = $2", [
      m.empresa,
      clase,
    ]);
  const auditorias = (m: MundoDeOperacion, accion: string) =>
    contar("select count(*) as n from auditoria_empresa where empresa_id = $1 and accion = $2", [
      m.empresa,
      accion,
    ]);
  const foto = async (m: MundoDeOperacion) =>
    JSON.stringify({
      movimientos: await filas("select * from movimiento_caja where empresa_id = $1 order by id", [
        m.empresa,
      ]),
      auditoria: await contar("select count(*) as n from auditoria_empresa where empresa_id = $1", [
        m.empresa,
      ]),
    });

  it("CAMINO FELIZ: un reintegro de 10.000 en efectivo es un INGRESO_MANUAL con quién, cuándo y de dónde; el esperado sube 10.000 y NO es «cobrado» ni devolvible", async () => {
    const m = await mundo();
    const sesion = await abrir(m, "1000.00");
    const origen = origenNuevo();
    const r = await ingresar(m, origen);
    expect(r.ok && r.valor).toMatchObject({ yaExistia: false, sesionId: sesion });
    expect(await esperado(m, sesion)).toBe("11000.00");
    const [mov] = await filas(
      "select clase, importe::text as importe, motivo, registrado_por, registrado_en, medio_de_pago_id, cuenta_de_cobro_id, clave_idempotencia from movimiento_caja where empresa_id = $1 and clase = 'INGRESO_MANUAL'",
      [m.empresa],
    );
    expect(mov).toEqual({
      clase: "INGRESO_MANUAL",
      importe: "10000.00",
      motivo: "Reintegro del proveedor",
      registrado_por: m.persona,
      registrado_en: en(5),
      medio_de_pago_id: await efectivoDe(m),
      cuenta_de_cobro_id: null,
      clave_idempotencia: `ingreso_reintegro_de_proveedor_${origen.id}`,
    });
    expect(await auditorias(m, "MOVIMIENTO_MANUAL_REGISTRADO")).toBe(1);
    const [constancia] = await filas<{ despues: unknown }>(
      "select despues from auditoria_empresa where empresa_id = $1 and accion = 'MOVIMIENTO_MANUAL_REGISTRADO'",
      [m.empresa],
    );
    expect(constancia?.despues).toMatchObject({
      sesionId: sesion,
      clase: "INGRESO_MANUAL",
      importe: "10000.00",
      origenTipo: "REINTEGRO_DE_PROVEEDOR",
      origenId: origen.id,
    });
    // No es un cobro: no hay cobro ni acto de dinero que lo cuente como «cobrado» o lo deje devolver.
    expect(await contar("select count(*) as n from cobro where empresa_id = $1", [m.empresa])).toBe(
      0,
    );
    expect(
      await contar("select count(*) as n from movimiento_de_dinero where empresa_id = $1", [
        m.empresa,
      ]),
    ).toBe(0);
  });

  it("IDEMPOTENCIA: el mismo reintegro dos veces deja UN ingreso y UNA auditoría (yaExistia); con otro importe o motivo es CLAVE_REUTILIZADA; tras el cierre devuelve lo hecho", async () => {
    const m = await mundo();
    const sesion = await abrir(m);
    const origen = origenNuevo();
    const primera = await ingresar(m, origen, { importe: pesos("1000.00") });
    expect(primera.ok && primera.valor.yaExistia).toBe(false);
    const segunda = await ingresar(m, origen, { importe: pesos("1000.00") });
    expect(segunda.ok && segunda.valor.yaExistia).toBe(true);
    expect(segunda.ok && primera.ok && segunda.valor.movimientoId).toBe(
      primera.ok ? primera.valor.movimientoId : "",
    );
    expect(await movimientos(m, "INGRESO_MANUAL")).toBe(1);
    expect(await auditorias(m, "MOVIMIENTO_MANUAL_REGISTRADO")).toBe(1);
    const antes = await foto(m);
    for (const otro of [{ importe: pesos("1000.01") }, { motivo: "Otro motivo" }]) {
      expect(await ingresar(m, origen, { importe: pesos("1000.00"), ...otro })).toEqual({
        ok: false,
        error: "CLAVE_REUTILIZADA",
      });
    }
    expect(await foto(m)).toBe(antes);
    // El cierre de la caja no cambia lo hecho: el reintento se resuelve ANTES de mirar la sesión.
    const cierre = await casos().cerrarSesion(ctxEn(m, 30), {
      sesionId: sesion,
      conteo: { billetes: [{ denominacion: 1000, cantidad: 1 }], monedas: pesos("0.00") },
      otros: [],
      conformeGeneral: false,
      observacion: null,
    });
    expect(cierre.ok).toBe(true);
    const repetida = await ingresar(m, origen, { importe: pesos("1000.00") }, ctxEn(m, 40));
    expect(repetida.ok && repetida.valor.yaExistia).toBe(true);
  });

  it("CONCURRENCIA (a): el MISMO origen a la vez, varias veces, deja un solo ingreso y todas responden bien", async () => {
    for (let i = 0; i < 10; i += 1) {
      const m = await mundo();
      const sesion = await abrir(m);
      const origen = origenNuevo();
      const rs = await Promise.all([ingresar(m, origen), ingresar(m, origen), ingresar(m, origen)]);
      expect(
        rs.every((r) => r.ok),
        `ronda ${i}: ${JSON.stringify(rs)}`,
      ).toBe(true);
      expect(
        rs.filter((r) => r.ok && !r.valor.yaExistia),
        `ronda ${i}`,
      ).toHaveLength(1);
      expect(await movimientos(m, "INGRESO_MANUAL")).toBe(1);
      expect(await auditorias(m, "MOVIMIENTO_MANUAL_REGISTRADO")).toBe(1);
      expect(await esperado(m, sesion)).toBe("10000.00");
    }
  });

  it("CONCURRENCIA (b): dos orígenes distintos a la vez en la misma sesión entran los dos y el esperado es la suma exacta", async () => {
    for (let i = 0; i < 10; i += 1) {
      const m = await mundo();
      const sesion = await abrir(m, "0.10");
      const rs = await Promise.all([
        ingresar(m, origenNuevo(), { importe: pesos("0.10") }),
        ingresar(m, origenNuevo(), { importe: pesos("0.20") }),
      ]);
      expect(
        rs.every((r) => r.ok),
        `ronda ${i}: ${JSON.stringify(rs)}`,
      ).toBe(true);
      expect(await esperado(m, sesion)).toBe("0.40");
    }
  });

  it("CONCURRENCIA (c): un ingreso y el inicio del cierre a la vez: o entra antes del cierre y se cuenta, o se rechaza porque la caja está en cierre; nunca queda uno sin contar", async () => {
    let entraron = 0;
    let rechazados = 0;
    for (let i = 0; i < 20; i += 1) {
      const m = await mundo();
      const sesion = await abrir(m, "1000.00");
      const [ing, cierre] = await Promise.all([
        ingresar(m),
        casos().iniciarCierre(ctxEn(m, 6), { sesionId: sesion }),
      ]);
      expect(cierre.ok, `ronda ${i}: ${JSON.stringify(cierre)}`).toBe(true);
      const hay = await movimientos(m, "INGRESO_MANUAL");
      if (ing.ok) {
        entraron += 1;
        expect(hay, `ronda ${i}`).toBe(1);
        expect(await esperado(m, sesion)).toBe("11000.00");
      } else {
        rechazados += 1;
        expect(ing.error, `ronda ${i}`).toMatchObject({ codigo: "CAJA_EN_CIERRE" });
        expect(hay, `ronda ${i}`).toBe(0);
        expect(await esperado(m, sesion)).toBe("1000.00");
      }
    }
    expect(entraron + rechazados).toBe(20);
  });

  it("CONCURRENCIA (d): anular el ingreso y un egreso a la vez que juntos dejarían la caja por debajo de cero: pasa uno solo y el efectivo nunca queda negativo", async () => {
    for (let i = 0; i < 20; i += 1) {
      const m = await mundo();
      const sesion = await abrir(m, "1000.00");
      const origen = origenNuevo();
      expect((await ingresar(m, origen)).ok).toBe(true);
      // Esperado 11.000: anular saca 10.000 y el egreso saca 5.000; juntos dejarían −4.000.
      const [anulacion, egreso] = await Promise.all([
        anularIngreso(m, origen),
        gastar(m, "5000.00"),
      ]);
      expect([anulacion.ok, egreso.ok].filter(Boolean), `ronda ${i}`).toHaveLength(1);
      const rechazada = anulacion.ok ? egreso : anulacion;
      expect(rechazada, `ronda ${i}`).toEqual(
        anulacion.ok ? { ok: false, error: AVISO_DE_CAJA_EN_NEGATIVO } : SIN_EFECTIVO,
      );
      const final = Number(await esperado(m, sesion));
      expect(final, `ronda ${i}`).toBeGreaterThanOrEqual(0);
      expect(final).toBe(anulacion.ok ? 1000 : 6000);
    }
  });

  it("SIN SESIÓN: sin sesión abierta, en cierre, cerrada, de otra sucursal, inactiva o inexistente: error tipado y no escribe nada", async () => {
    const m = await mundo();
    const antes = await foto(m);
    expect(await ingresar(m)).toEqual({
      ok: false,
      error: { codigo: "SIN_SESION_ABIERTA", cajaId: m.cajaId },
    });
    expect(await foto(m)).toBe(antes);
    const sesion = await abrir(m, "1000.00");
    expect((await casos().iniciarCierre(ctxEn(m, 6), { sesionId: sesion })).ok).toBe(true);
    const enCierre = await ingresar(m);
    expect(enCierre).toMatchObject({ ok: false, error: { codigo: "CAJA_EN_CIERRE" } });
    expect(await movimientos(m, "INGRESO_MANUAL")).toBe(0);
    // Otra sucursal: la caja no es de la sucursal pedida.
    const otra = await otraSucursalDeCaja(dueno, m.empresa, "Anexo");
    expect(await ingresar(m, origenNuevo(), { sucursalId: otra })).toEqual({
      ok: false,
      error: "CAJA_DE_OTRA_SUCURSAL",
    });
    expect(
      await ingresar(m, origenNuevo(), { cajaId: "99999999-9999-4999-8999-999999999999" }),
    ).toEqual({ ok: false, error: "CAJA_NO_ENCONTRADA" });
    expect(await movimientos(m, "INGRESO_MANUAL")).toBe(0);
    // Una caja inactiva (sin sesión: la base no deja desactivar una con sesión sin cerrar).
    const n = await mundo();
    await dueno.query("update caja set activa = false where id = $1", [n.cajaId]);
    expect(await ingresar(n)).toEqual({ ok: false, error: "CAJA_INACTIVA" });
    expect(await movimientos(n, "INGRESO_MANUAL")).toBe(0);
  });

  it("SESIÓN CERRADA: el ingreso nuevo no entra (no hay sesión abierta) y tampoco queda «pendiente de ingresar»", async () => {
    const m = await mundo();
    const sesion = await abrir(m, "1000.00");
    const cierre = await casos().cerrarSesion(ctxEn(m, 30), {
      sesionId: sesion,
      conteo: { billetes: [{ denominacion: 1000, cantidad: 1 }], monedas: pesos("0.00") },
      otros: [],
      conformeGeneral: false,
      observacion: null,
    });
    expect(cierre.ok).toBe(true);
    expect(await ingresar(m, origenNuevo(), {}, ctxEn(m, 40))).toEqual({
      ok: false,
      error: { codigo: "SIN_SESION_ABIERTA", cajaId: m.cajaId },
    });
    expect(await movimientos(m, "INGRESO_MANUAL")).toBe(0);
  });

  it("ANULAR dos veces a la vez: una sola anulación se registra, la otra recibe MOVIMIENTO_YA_ANULADO y el efectivo queda exacto", async () => {
    for (let i = 0; i < 15; i += 1) {
      const m = await mundo();
      const sesion = await abrir(m, "1000.00");
      const origen = origenNuevo();
      expect((await ingresar(m, origen)).ok).toBe(true);
      const rs = await Promise.all([anularIngreso(m, origen), anularIngreso(m, origen)]);
      expect(
        rs.filter((r) => r.ok),
        `ronda ${i}: ${JSON.stringify(rs)}`,
      ).toHaveLength(1);
      expect(
        rs.find((r) => !r.ok),
        `ronda ${i}`,
      ).toEqual({
        ok: false,
        error: "MOVIMIENTO_YA_ANULADO",
      });
      expect(await movimientos(m, "ANULACION")).toBe(1);
      expect(await esperado(m, sesion)).toBe("1000.00");
    }
  });

  it("ANULAR: con la sesión abierta es el espejo (el efectivo vuelve), con motivo, como registro nuevo; dos veces es MOVIMIENTO_YA_ANULADO; el ingreso original sigue en el historial", async () => {
    const m = await mundo();
    const sesion = await abrir(m, "1000.00");
    const origen = origenNuevo();
    expect((await ingresar(m, origen)).ok).toBe(true);
    expect(await anularIngreso(m, origen, "")).toEqual({ ok: false, error: "MOTIVO_INVALIDO" });
    const r = await anularIngreso(m, origen);
    expect(r.ok && r.valor.anulacionId).toEqual(expect.any(String));
    expect(await esperado(m, sesion)).toBe("1000.00");
    const [espejo] = await filas(
      "select clase, importe::text as importe, motivo, registrado_por, anula_a, clave_idempotencia from movimiento_caja where empresa_id = $1 and clase = 'ANULACION'",
      [m.empresa],
    );
    expect(espejo).toMatchObject({
      clase: "ANULACION",
      importe: "-10000.00",
      motivo: "Se anula el reintegro",
      registrado_por: m.persona,
      clave_idempotencia: `anulacion_ingreso_reintegro_de_proveedor_${origen.id}`,
    });
    expect(espejo?.["anula_a"]).toEqual(expect.any(String));
    expect(await movimientos(m, "INGRESO_MANUAL")).toBe(1);
    expect(await auditorias(m, "MOVIMIENTO_ANULADO")).toBe(1);
    expect(await anularIngreso(m, origen)).toEqual({ ok: false, error: "MOVIMIENTO_YA_ANULADO" });
    expect(await movimientos(m, "ANULACION")).toBe(1);
  });

  it("ANULAR sin ingreso para ese origen (el reintegro no fue en efectivo) devuelve anulacionId null y no escribe", async () => {
    const m = await mundo();
    await abrir(m, "1000.00");
    const antes = await foto(m);
    expect(await anularIngreso(m, origenNuevo())).toEqual(ok({ anulacionId: null }));
    expect(await foto(m)).toBe(antes);
  });

  it("ANULAR con el piso de cero (DEC-CAJ-104): si la plata ya se gastó y quedaría negativo es CAJA_SIN_EFECTIVO_SUFICIENTE y no escribe; con plata alcanza", async () => {
    const m = await mundo();
    const sesion = await abrir(m, "0.00");
    const origen = origenNuevo();
    expect((await ingresar(m, origen)).ok).toBe(true);
    expect((await gastar(m, "4000.00")).ok).toBe(true);
    const antes = await foto(m);
    expect(await anularIngreso(m, origen)).toEqual(SIN_EFECTIVO);
    expect(await foto(m)).toBe(antes);
    expect(await esperado(m, sesion)).toBe("6000.00");
    // Si entra otro reintegro que cubre lo gastado, ahora sí se puede deshacer el primero.
    expect((await ingresar(m, origenNuevo(), { importe: pesos("4000.00") })).ok).toBe(true);
    expect((await anularIngreso(m, origen)).ok).toBe(true);
    expect(await esperado(m, sesion)).toBe("0.00");
  });

  it("ANULAR con la sesión en cierre o cerrada: error del dominio de caja y el ingreso queda", async () => {
    const m = await mundo();
    const sesion = await abrir(m, "1000.00");
    const origen = origenNuevo();
    expect((await ingresar(m, origen)).ok).toBe(true);
    expect((await casos().iniciarCierre(ctxEn(m, 12), { sesionId: sesion })).ok).toBe(true);
    expect(await anularIngreso(m, origen, "Se anula", ctxEn(m, 13))).toEqual({
      ok: false,
      error: "SESION_EN_CIERRE",
    });
    expect((await casos().cancelarCierre(ctxEn(m, 14), { sesionId: sesion })).ok).toBe(true);
    // Una sesión CERRADA no se puede bloquear (la base no deja UPDATE): igual se rechaza por su estado.
    const n = await mundo();
    const sesionN = await abrir(n, "0.00");
    const origenN = origenNuevo();
    expect((await ingresar(n, origenN, { importe: pesos("1000.00") })).ok).toBe(true);
    expect(
      (
        await casos().cerrarSesion(ctxEn(n, 30), {
          sesionId: sesionN,
          conteo: { billetes: [{ denominacion: 1000, cantidad: 1 }], monedas: pesos("0.00") },
          otros: [],
          conformeGeneral: false,
          observacion: null,
        })
      ).ok,
    ).toBe(true);
    expect(await anularIngreso(n, origenN, "Se anula", ctxEn(n, 40))).toEqual({
      ok: false,
      error: "SESION_CERRADA",
    });
    expect(await movimientos(n, "ANULACION")).toBe(0);
    expect(await esperado(n, sesionN)).toBe("1000.00");
  });

  it("ATOMICIDAD: si la transacción de quien llama falla después del ingreso, no queda ni el movimiento ni la auditoría", async () => {
    const m = await mundo();
    await abrir(m, "1000.00");
    const antes = await foto(m);
    const ctx = ctxEn(m);
    const r = await entorno.ejecutar(
      { contexto: ctx, reintentos: 20 },
      async (
        tx: TxDeCajaDePrueba,
      ): Promise<Resultado<never, ErrorAlIngresar | "COMPRAS_FALLO">> => {
        const ingreso = await cajaParaCompras.registrarIngresoEnTx(tx, ctx, {
          cajaId: m.cajaId,
          sucursalId: m.sucursal,
          origen: origenNuevo(),
          importe: pesos("500.00"),
          motivo: "Reintegro del proveedor",
        });
        if (!ingreso.ok) return ingreso;
        // Lo que sigue en Compras (el saldo del proveedor) falla: todo vuelve atrás.
        return err("COMPRAS_FALLO" as const);
      },
    );
    expect(r).toEqual({ ok: false, error: "COMPRAS_FALLO" });
    expect(await foto(m)).toBe(antes);
    expect(await movimientos(m, "INGRESO_MANUAL")).toBe(0);
  });

  it("AISLAMIENTO: el mismo origen en dos empresas no colisiona y una empresa no usa la caja de la otra", async () => {
    const a = await mundo();
    const b = await mundo();
    const sesionA = await abrir(a, "0.00");
    const sesionB = await abrir(b, "0.00");
    const origen = origenNuevo();
    expect((await ingresar(a, origen, { importe: pesos("100.00") })).ok).toBe(true);
    expect((await ingresar(b, origen, { importe: pesos("200.00") })).ok).toBe(true);
    expect(await esperado(a, sesionA)).toBe("100.00");
    expect(await esperado(b, sesionB)).toBe("200.00");
    // La empresa A pide la caja de la B: no existe para ella.
    expect(await ingresar(a, origenNuevo(), { cajaId: b.cajaId })).toEqual({
      ok: false,
      error: "CAJA_NO_ENCONTRADA",
    });
    // Anular el ingreso de la A no toca el de la B (misma clave de origen).
    expect((await anularIngreso(a, origen)).ok).toBe(true);
    expect(await esperado(a, sesionA)).toBe("0.00");
    expect(await esperado(b, sesionB)).toBe("200.00");
  });

  it("DINERO: cero, negativos, más de dos decimales, otra moneda, un monto con letras o por encima del tope se rechazan y no escriben; el tope exacto pasa", async () => {
    const m = await mundo();
    await abrir(m, "0.00");
    const antes = await foto(m);
    for (const importe of [
      pesos("0.00"),
      pesos("-1.00"),
      pesos("1.001"),
      pesos("1e3"),
      pesos("abc"),
      pesos("1000000000.00"),
      { moneda: "USD", monto: "1.00" },
    ]) {
      const r = await ingresar(m, origenNuevo(), { importe });
      expect(r.ok, JSON.stringify(importe)).toBe(false);
    }
    expect(await foto(m)).toBe(antes);
    expect((await ingresar(m, origenNuevo(), { importe: pesos("999999999.99") })).ok).toBe(true);
    expect((await ingresar(m, origenNuevo(), { importe: pesos("0.01") })).ok).toBe(true);
  });

  it("PERMISOS: sin persona en el contexto no entra nada (SIN_PERMISO); el motivo vacío o con caracteres no permitidos se rechaza", async () => {
    const m = await mundo();
    await abrir(m, "0.00");
    const sinPersona = { ...ctxEn(m), personaId: null } as unknown as ReturnType<typeof ctxEn>;
    expect(await ingresar(m, origenNuevo(), {}, sinPersona)).toEqual({
      ok: false,
      error: "SIN_PERMISO",
    });
    expect(await ingresar(m, origenNuevo(), { motivo: "" })).toEqual({
      ok: false,
      error: "MOTIVO_INVALIDO",
    });
    expect(await ingresar(m, origenNuevo(), { motivo: "<script>" })).toEqual({
      ok: false,
      error: "MOTIVO_INVALIDO",
    });
    expect(await movimientos(m, "INGRESO_MANUAL")).toBe(0);
  });

  describe("anulación de un pago a proveedor con la caja del egreso ya cerrada (A-116)", () => {
    const pagar = (m: MundoDeOperacion, pagoId: string, importe = "1000.00") => {
      const ctx = ctxEn(m, 2);
      return entorno.ejecutar({ contexto: ctx, reintentos: 20 }, (tx: TxDeCajaDePrueba) =>
        cajaParaCompras.registrarEgresoEnTx(tx, ctx, {
          cajaId: m.cajaId,
          sucursalId: m.sucursal,
          origen: { tipo: "PAGO_A_PROVEEDOR", id: pagoId },
          importe: pesos(importe),
          motivo: "Pago de factura",
        }),
      );
    };
    const cerrar = async (m: MundoDeOperacion, sesionId: string) => {
      expect((await casos().iniciarCierre(ctxEn(m, 3), { sesionId })).ok).toBe(true);
      const cierre = await casos().cerrarSesion(ctxEn(m, 4), {
        sesionId,
        conteo: { billetes: [{ denominacion: 1000, cantidad: 4 }], monedas: pesos("0.00") },
        otros: [],
        conformeGeneral: false,
        observacion: null,
      });
      if (!cierre.ok) throw new Error(`no cerró: ${JSON.stringify(cierre.error)}`);
    };
    const devolver = (m: MundoDeOperacion, pagoId: string, importe = "1000.00") =>
      ingresar(
        m,
        { tipo: "ANULACION_DE_PAGO_A_PROVEEDOR", id: pagoId },
        { importe: pesos(importe), motivo: "Se anula el pago" },
      );
    /** Un pago de 1.000 desde una sesión que se cierra, y otra abierta hoy. */
    const conPagoEnCajaCerrada = async () => {
      const m = await mundo();
      const primera = await abrir(m, "5000.00");
      const pagoId = claveNueva();
      const egreso = await pagar(m, pagoId);
      if (!egreso.ok) throw new Error(`no pagó: ${JSON.stringify(egreso.error)}`);
      await cerrar(m, primera);
      const hoy = await abrir(m, "100.00");
      return { m, pagoId, hoy, egresoId: egreso.valor.movimientoId };
    };

    it("entra UNA vez en la caja abierta de hoy, nombra el egreso original y no toca la sesión cerrada", async () => {
      const { m, pagoId, hoy, egresoId } = await conPagoEnCajaCerrada();
      const r = await devolver(m, pagoId);
      expect(r.ok && r.valor).toMatchObject({ yaExistia: false, sesionId: hoy });
      const repetido = await devolver(m, pagoId);
      expect(repetido.ok && repetido.valor.yaExistia).toBe(true);
      expect(await esperado(m, hoy)).toBe("1100.00");
      expect(await movimientos(m, "INGRESO_MANUAL")).toBe(1);
      const constancias = await filas<{ despues: Record<string, unknown> }>(
        "select despues from auditoria_empresa where empresa_id = $1 and despues ->> 'origenTipo' = 'ANULACION_DE_PAGO_A_PROVEEDOR'",
        [m.empresa],
      );
      expect(constancias.map((c) => c.despues["movimientoOriginalId"])).toEqual([egresoId]);
    });

    it("dos a la vez entran una sola vez", async () => {
      const { m, pagoId, hoy } = await conPagoEnCajaCerrada();
      const [a, b] = await Promise.all([devolver(m, pagoId), devolver(m, pagoId)]);
      expect([a.ok, b.ok]).toEqual([true, true]);
      expect(await movimientos(m, "INGRESO_MANUAL")).toBe(1);
      expect(await esperado(m, hoy)).toBe("1100.00");
    });

    it("no entra plata que no salió: sin egreso, con otro importe, de otra empresa o con la sesión del egreso abierta", async () => {
      const { m, pagoId } = await conPagoEnCajaCerrada();
      expect(await devolver(m, claveNueva())).toEqual({
        ok: false,
        error: "PAGO_SIN_EGRESO_DE_CAJA",
      });
      expect(await devolver(m, pagoId, "1000.01")).toEqual({
        ok: false,
        error: "INGRESO_NO_COINCIDE_CON_EL_EGRESO",
      });
      const ajena = await mundo();
      await abrir(ajena);
      expect(await devolver(ajena, pagoId)).toEqual({
        ok: false,
        error: "PAGO_SIN_EGRESO_DE_CAJA",
      });
      const abierta = await mundo();
      await abrir(abierta, "5000.00");
      const otroPago = claveNueva();
      expect((await pagar(abierta, otroPago)).ok).toBe(true);
      expect(await devolver(abierta, otroPago)).toEqual({
        ok: false,
        error: "EGRESO_DE_CAJA_SE_PUEDE_ANULAR",
      });
      for (const caso of [m, ajena, abierta]) {
        expect(await movimientos(caso, "INGRESO_MANUAL")).toBe(0);
      }
    });

    it("sin caja abierta se rechaza, y desde Caja ese ingreso no se anula", async () => {
      const { m, pagoId, hoy } = await conPagoEnCajaCerrada();
      const r = await devolver(m, pagoId);
      if (!r.ok) throw new Error("tenía que entrar");
      const desdeCaja = await casos().anularMovimientoDeCaja(ctxEn(m, 8), {
        claveDeIdempotencia: claveNueva(),
        movimientoId: r.valor.movimientoId,
        motivo: "A mano",
      });
      expect(desdeCaja).toMatchObject({ ok: false, error: { codigo: "MOVIMIENTO_CON_ORIGEN" } });
      const sinCaja = await mundo();
      const sesion = await abrir(sinCaja, "5000.00");
      const pago = claveNueva();
      expect((await pagar(sinCaja, pago)).ok).toBe(true);
      await cerrar(sinCaja, sesion);
      expect(await devolver(sinCaja, pago)).toMatchObject({
        ok: false,
        error: { codigo: "SIN_SESION_ABIERTA" },
      });
      expect(await esperado(m, hoy)).toBe("1100.00");
    });
  });
});
