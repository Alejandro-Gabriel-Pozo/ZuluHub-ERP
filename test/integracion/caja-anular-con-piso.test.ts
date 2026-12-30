import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { armarCaja, crearEntornoDeCaja, sumarPersona } from "./caja-configuracion-apoyo";
import {
  claveNueva,
  conAhora,
  crearMundoDeOperacion,
  instanteLocal,
  pesos,
  type MundoDeOperacion,
} from "./caja-operacion-apoyo";

/**
 * PR-CAJ-6: anular un movimiento de caja que SACA efectivo (la «cuarta vía» de CAJ-1) con una base real. La anulación genérica (`anularMovimientoDeCaja`, que usa `anularMovimientoEnTx`)
 * toma la sesión del original `FOR UPDATE` y, si el espejo saca efectivo y dejaría el esperado por debajo de cero (DEC-CAJ-104), responde `CAJA_SIN_EFECTIVO_SUFICIENTE` sin escribir. Cubre:
 * el caso del dueño (ingreso 100, gasto 80), anular dos veces a la vez, anulación contra egreso a la vez, idempotencia, sesión en cierre o cerrada, permisos, aislamiento, el ajuste y el dinero.
 * La anulación de una devolución (que no mide el piso) la cubren las pruebas existentes de `caja-devolucion`, que pasan sin modificarse.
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

describe.skipIf(base === null)(
  "caja: anular con la cerradura de la sesión y el piso de cero",
  () => {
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
    const manual = async (
      m: MundoDeOperacion,
      sesionId: string,
      sentido: "INGRESO" | "EGRESO",
      importe: string,
      ctx = ctxEn(m, 6),
    ): Promise<string> => {
      const r = await casos().registrarMovimientoManual(ctx, {
        claveDeIdempotencia: claveNueva(),
        sesionId,
        sentido,
        importe: pesos(importe),
        motivo: sentido === "INGRESO" ? "Ingreso de prueba" : "Gasto de prueba",
      });
      if (!r.ok) throw new Error(`no se pudo registrar: ${JSON.stringify(r.error)}`);
      return r.valor.movimientoId;
    };
    const anular = (
      m: MundoDeOperacion,
      movimientoId: string,
      resto: Partial<Parameters<ReturnType<typeof casos>["anularMovimientoDeCaja"]>[1]> = {},
      ctx = ctxEn(m, 10),
    ) =>
      casos().anularMovimientoDeCaja(ctx, {
        claveDeIdempotencia: claveNueva(),
        movimientoId,
        motivo: "Se anula por error",
        ...resto,
      });
    const efectivoDe = async (m: MundoDeOperacion) =>
      (
        await filas<{ id: string }>(
          "select id from medio_de_pago where empresa_id = $1 and tipo = 'EFECTIVO'",
          [m.empresa],
        )
      )[0]?.id as string;
    const esperado = async (m: MundoDeOperacion, sesionId: string) =>
      (
        await filas<{ t: string }>(
          "select coalesce(sum(importe), 0)::text as t from movimiento_caja where empresa_id = $1 and sesion_id = $2 and medio_de_pago_id = $3",
          [m.empresa, sesionId, await efectivoDe(m)],
        )
      )[0]?.t;
    const auditorias = (m: MundoDeOperacion, accion: string) =>
      contar("select count(*) as n from auditoria_empresa where empresa_id = $1 and accion = $2", [
        m.empresa,
        accion,
      ]);
    const anulaciones = (m: MundoDeOperacion) =>
      contar(
        "select count(*) as n from movimiento_caja where empresa_id = $1 and clase = 'ANULACION'",
        [m.empresa],
      );
    const foto = async (m: MundoDeOperacion) =>
      JSON.stringify({
        movimientos: await filas(
          "select * from movimiento_caja where empresa_id = $1 order by id",
          [m.empresa],
        ),
        auditoria: await contar(
          "select count(*) as n from auditoria_empresa where empresa_id = $1",
          [m.empresa],
        ),
      });

    it("EL CASO DEL DUEÑO: ingreso de 100 con el efectivo en 0 y se gastan 80: anular el ingreso se BLOQUEA y no escribe nada; anulando el gasto (+80) ahora sí se puede", async () => {
      const m = await mundo();
      const sesion = await abrir(m, "0.00");
      const ingreso = await manual(m, sesion, "INGRESO", "100.00");
      const gasto = await manual(m, sesion, "EGRESO", "80.00");
      expect(await esperado(m, sesion)).toBe("20.00");
      const antes = await foto(m);
      expect(await anular(m, ingreso)).toEqual(SIN_EFECTIVO);
      expect(await foto(m)).toBe(antes);
      expect(await esperado(m, sesion)).toBe("20.00");
      // Anular el gasto devuelve 80: el efectivo vuelve a 100 y ahora el ingreso se puede deshacer, justo hasta cero.
      expect((await anular(m, gasto)).ok).toBe(true);
      expect(await esperado(m, sesion)).toBe("100.00");
      expect((await anular(m, ingreso)).ok).toBe(true);
      expect(await esperado(m, sesion)).toBe("0.00");
      expect(await anulaciones(m)).toBe(2);
      // El original queda intacto: nada se borra ni se edita.
      expect(
        await contar(
          "select count(*) as n from movimiento_caja where empresa_id = $1 and clase in ('INGRESO_MANUAL','EGRESO_MANUAL')",
          [m.empresa],
        ),
      ).toBe(2);
    });

    it("ANULAR DOS VECES A LA VEZ: una sola anulación se registra, la otra recibe MOVIMIENTO_YA_ANULADO y el efectivo queda exacto", async () => {
      for (let i = 0; i < 15; i += 1) {
        const m = await mundo();
        const sesion = await abrir(m, "1000.00");
        const ingreso = await manual(m, sesion, "INGRESO", "100.00");
        const rs = await Promise.all([anular(m, ingreso), anular(m, ingreso)]);
        expect(
          rs.filter((r) => r.ok),
          `ronda ${i}: ${JSON.stringify(rs)}`,
        ).toHaveLength(1);
        expect(
          rs.find((r) => !r.ok),
          `ronda ${i}`,
        ).toEqual({ ok: false, error: "MOVIMIENTO_YA_ANULADO" });
        expect(await anulaciones(m)).toBe(1);
        expect(await esperado(m, sesion)).toBe("1000.00");
        expect(await auditorias(m, "MOVIMIENTO_ANULADO")).toBe(1);
      }
    });

    it("LA MISMA ANULACIÓN (misma clave) a la vez, dos pestañas: una anulación, una constancia y las dos responden bien", async () => {
      for (let i = 0; i < 15; i += 1) {
        const m = await mundo();
        const sesion = await abrir(m, "1000.00");
        const ingreso = await manual(m, sesion, "INGRESO", "100.00");
        const entrada = { claveDeIdempotencia: claveNueva() };
        const rs = await Promise.all([anular(m, ingreso, entrada), anular(m, ingreso, entrada)]);
        expect(
          rs.every((r) => r.ok),
          `ronda ${i}: ${JSON.stringify(rs)}`,
        ).toBe(true);
        expect(rs.filter((r) => r.ok && !r.valor.yaExistia)).toHaveLength(1);
        expect(await anulaciones(m)).toBe(1);
        expect(await auditorias(m, "MOVIMIENTO_ANULADO")).toBe(1);
        expect(await esperado(m, sesion)).toBe("1000.00");
      }
    });

    it("CONCURRENCIA CON EGRESO: anular un ingreso y un egreso a la vez que juntos dejarían la caja por debajo de cero: pasa uno solo y el efectivo nunca queda negativo", async () => {
      for (let i = 0; i < 20; i += 1) {
        const m = await mundo();
        const sesion = await abrir(m, "1000.00");
        const ingreso = await manual(m, sesion, "INGRESO", "10000.00");
        // Esperado 11.000: anular saca 10.000 y el egreso saca 5.000; juntos dejarían −4.000.
        const [anulacion, egreso] = await Promise.all([
          anular(m, ingreso),
          casos().registrarMovimientoManual(ctxEn(m, 7), {
            claveDeIdempotencia: claveNueva(),
            sesionId: sesion,
            sentido: "EGRESO",
            importe: pesos("5000.00"),
            motivo: "Gasto de prueba",
          }),
        ]);
        expect([anulacion.ok, egreso.ok].filter(Boolean), `ronda ${i}`).toHaveLength(1);
        expect(anulacion.ok ? egreso : anulacion, `ronda ${i}`).toEqual(
          anulacion.ok ? { ok: false, error: AVISO_DE_CAJA_EN_NEGATIVO } : SIN_EFECTIVO,
        );
        const final = await esperado(m, sesion);
        expect(Number(final), `ronda ${i}`).toBeGreaterThanOrEqual(0);
        expect(final).toBe(anulacion.ok ? "1000.00" : "6000.00");
      }
    });

    it("IDEMPOTENCIA: repetir la misma anulación devuelve yaExistia con una sola constancia; con otro motivo es CLAVE_REUTILIZADA; tras el cierre de la caja devuelve lo hecho", async () => {
      const m = await mundo();
      const sesion = await abrir(m, "1000.00");
      const ingreso = await manual(m, sesion, "INGRESO", "100.00");
      const clave = claveNueva();
      const primera = await anular(m, ingreso, { claveDeIdempotencia: clave });
      expect(primera.ok && primera.valor.yaExistia).toBe(false);
      const segunda = await anular(m, ingreso, { claveDeIdempotencia: clave });
      expect(segunda.ok && segunda.valor.yaExistia).toBe(true);
      expect(await auditorias(m, "MOVIMIENTO_ANULADO")).toBe(1);
      expect(await anulaciones(m)).toBe(1);
      expect(
        await anular(m, ingreso, { claveDeIdempotencia: clave, motivo: "Otro motivo" }),
      ).toEqual({ ok: false, error: "CLAVE_REUTILIZADA" });
      const cierre = await casos().cerrarSesion(ctxEn(m, 30), {
        sesionId: sesion,
        conteo: { billetes: [{ denominacion: 1000, cantidad: 1 }], monedas: pesos("0.00") },
        otros: [],
        conformeGeneral: false,
        observacion: null,
      });
      expect(cierre.ok).toBe(true);
      const repetida = await anular(m, ingreso, { claveDeIdempotencia: clave }, ctxEn(m, 40));
      expect(repetida.ok && repetida.valor.yaExistia).toBe(true);
    });

    it("SESIÓN: con la sesión en cierre es SESION_EN_CIERRE y con la sesión cerrada es SESION_CERRADA (una cerrada no se puede bloquear y se rechaza igual por su estado); ninguna escribe", async () => {
      const m = await mundo();
      const sesion = await abrir(m, "0.00");
      const ingreso = await manual(m, sesion, "INGRESO", "1000.00");
      expect((await casos().iniciarCierre(ctxEn(m, 12), { sesionId: sesion })).ok).toBe(true);
      const antes = await foto(m);
      expect(await anular(m, ingreso, {}, ctxEn(m, 13))).toEqual({
        ok: false,
        error: "SESION_EN_CIERRE",
      });
      expect(await foto(m)).toBe(antes);
      expect((await casos().cancelarCierre(ctxEn(m, 14), { sesionId: sesion })).ok).toBe(true);
      const cierre = await casos().cerrarSesion(ctxEn(m, 30), {
        sesionId: sesion,
        conteo: { billetes: [{ denominacion: 1000, cantidad: 1 }], monedas: pesos("0.00") },
        otros: [],
        conformeGeneral: false,
        observacion: null,
      });
      expect(cierre.ok).toBe(true);
      const despues = await foto(m);
      expect(await anular(m, ingreso, {}, ctxEn(m, 40))).toEqual({
        ok: false,
        error: "SESION_CERRADA",
      });
      expect(await foto(m)).toBe(despues);
    });

    it("PERMISOS (sin cambio): el operador anula solo lo que cargó él; el gerente cualquiera; sin alcance a la sucursal no anula", async () => {
      const m = await mundo();
      const sesion = await abrir(m, "1000.00");
      const operador = await sumarPersona(dueno, m, "OPERADOR", true);
      const ctxOperador = (minutos: number) => conAhora(operador(), en(minutos));
      const delGerente = await manual(m, sesion, "INGRESO", "100.00");
      const delOperador = await manual(m, sesion, "INGRESO", "50.00", ctxOperador(6));
      expect(await anular(m, delGerente, {}, ctxOperador(10))).toEqual({
        ok: false,
        error: "MOVIMIENTO_DE_OTRA_PERSONA",
      });
      expect((await anular(m, delOperador, {}, ctxOperador(11))).ok).toBe(true);
      expect((await anular(m, delGerente)).ok).toBe(true);
      const sinAlcance = await sumarPersona(dueno, m, "OPERADOR", false);
      const otro = await manual(m, sesion, "INGRESO", "10.00");
      expect((await anular(m, otro, {}, conAhora(sinAlcance(), en(12)))).ok).toBe(false);
      expect(await esperado(m, sesion)).toBe("1010.00");
    });

    it("AISLAMIENTO: un movimiento de la empresa A no se anula desde la B (no existe para ella) y no se mide contra el efectivo de la otra", async () => {
      const a = await mundo();
      const b = await mundo();
      const sesionA = await abrir(a, "0.00");
      await abrir(b, "100000.00");
      const ingresoA = await manual(a, sesionA, "INGRESO", "100.00");
      await manual(a, sesionA, "EGRESO", "100.00");
      expect(await anular(b, ingresoA)).toEqual({ ok: false, error: "MOVIMIENTO_NO_ENCONTRADO" });
      // La empresa B tiene efectivo de sobra: eso no ayuda a la A (el piso es por sesión).
      expect(await anular(a, ingresoA)).toEqual(SIN_EFECTIVO);
      expect(await anulaciones(a)).toBe(0);
    });

    it("AJUSTE: el positivo en efectivo SACA al anularlo (se mide el piso); el negativo AGREGA (no se mide, pero toma la cerradura); en otro medio no se mide", async () => {
      const m = await mundo();
      const sesion = await abrir(m, "0.00");
      const efectivo = await efectivoDe(m);
      const ajustar = async (importe: string, medio = efectivo) => {
        const r = await casos().registrarAjuste(ctxEn(m, 6), {
          claveDeIdempotencia: claveNueva(),
          sesionId: sesion,
          medioDePagoId: medio,
          cuentaDeCobroId: null,
          importe: pesos(importe),
          motivo: "Ajuste de prueba",
        });
        if (!r.ok) throw new Error(`no se pudo ajustar: ${JSON.stringify(r.error)}`);
        return r.valor.movimientoId;
      };
      const positivo = await ajustar("100.00");
      await manual(m, sesion, "EGRESO", "80.00");
      expect(await anular(m, positivo)).toEqual(SIN_EFECTIVO);
      // Un ajuste negativo (faltante) agrega al anularlo: no hay piso que medir.
      const faltante = await ajustar("-10.00");
      expect((await anular(m, faltante)).ok).toBe(true);
      // Un ajuste positivo en OTRO medio (transferencia) no se mide contra el efectivo.
      const transferencia = await casos().crearMedioDePago(m.ctx(), {
        tipo: "TRANSFERENCIA",
        nombre: null,
      });
      if (!transferencia.ok) throw new Error("no se creó el medio");
      const enOtroMedio = await ajustar("500.00", transferencia.valor.medioDePagoId);
      expect((await anular(m, enOtroMedio)).ok).toBe(true);
      expect(await esperado(m, sesion)).toBe("20.00");
    });

    it("DINERO: el piso se mide al centavo y sin flotantes; justo en cero se puede anular y un centavo menos no", async () => {
      const m = await mundo();
      const sesion = await abrir(m, "0.00");
      const a = await manual(m, sesion, "INGRESO", "0.10");
      const b = await manual(m, sesion, "INGRESO", "0.20");
      await manual(m, sesion, "EGRESO", "0.10");
      // Esperado 0,20: anular el de 0,20 deja justo 0,00 (pasa); después anular el de 0,10 dejaría −0,10 (no).
      expect((await anular(m, b)).ok).toBe(true);
      expect(await esperado(m, sesion)).toBe("0.00");
      expect(await anular(m, a)).toEqual(SIN_EFECTIVO);
      expect(await anulaciones(m)).toBe(1);
      // Un centavo menos de lo que hace falta: ingreso 0,30 y gasto 0,11 dejan 0,19; anular los 0,30 dejaría −0,11.
      const n = await mundo();
      const sesionN = await abrir(n, "0.00");
      const ingreso = await manual(n, sesionN, "INGRESO", "0.30");
      await manual(n, sesionN, "EGRESO", "0.11");
      expect(await anular(n, ingreso)).toEqual(SIN_EFECTIVO);
      expect(await esperado(n, sesionN)).toBe("0.19");
    });
  },
);
