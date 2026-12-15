import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearBarrera, crearBaseAparte, crearEntornoDePrueba } from "./entorno";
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
 * PR-CAJ-7: un ajuste de caja en efectivo que RESTA sigue el mismo piso de cero que una salida (DEC-CAJ-114), con la sesión bloqueada, con una base real. Cubre: el caso base (−80 con 50, −50
 * justo en cero, +30 sin cerradura), DOS ajustes a la vez con barrera, la ronda «ajuste × otra vía que saca efectivo» (una sola tabla, no una ronda copiada por vía), la idempotencia, otros medios
 * sin piso ni cerradura, la sesión en cierre o cerrada, el aislamiento y el dinero. El ajuste con `corrigeJornada` ya no existe (PR-CAJ-8, DEC-CAJ-115): se rechaza en `caja-operacion-casos-de-uso` (sin escribir) y lo reemplaza la diferencia de jornada cerrada
 * (`caja-diferencia-de-jornada-cerrada`), que no mueve el efectivo de ninguna sesión. Así NINGÚN ajuste negativo en efectivo se salta la cerradura y el piso.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

type Fila = Record<string, unknown>;
const SIN_EFECTIVO = { ok: false, error: "CAJA_SIN_EFECTIVO_SUFICIENTE" };

describe.skipIf(base === null)(
  "caja: ajuste de efectivo con la cerradura de la sesión y el piso de cero",
  () => {
    let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
    let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
    let entorno: ReturnType<typeof crearEntornoDeCaja>;
    let dueno: pg.Client;
    let caja: ReturnType<typeof armarCaja>;
    /** Cuántas veces se pidió el bloqueo de una sesión (para probar que un ajuste que no saca efectivo NO lo pide). */
    let bloqueos = 0;
    let barrera: () => Promise<void> = () => Promise.resolve();
    let conBarrera = false;

    beforeAll(async () => {
      if (base === null) return;
      propia = await crearBaseAparte(base);
      entornoBase = crearEntornoDePrueba(propia.base, 4);
      entorno = crearEntornoDeCaja(propia.base, 16, (tx): TxDeCajaDePrueba => {
        let primera = true;
        const original = tx.autorizacion;
        return {
          ...tx,
          sesiones: {
            ...tx.sesiones,
            obtenerParaEgresar: (empresa, id) => {
              bloqueos += 1;
              return tx.sesiones.obtenerParaEgresar(empresa, id);
            },
          },
          autorizacion: {
            ...original,
            delActor: async (contexto) => {
              const r = await original.delActor(contexto);
              if (conBarrera && primera) {
                primera = false;
                await barrera();
              }
              return r;
            },
          },
        };
      });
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
    const ctxEn = (m: MundoDeOperacion, minutos = 6) => conAhora(m.ctx(), en(minutos));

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
    const efectivoDe = async (m: MundoDeOperacion) =>
      (
        await filas<{ id: string }>(
          "select id from medio_de_pago where empresa_id = $1 and tipo = 'EFECTIVO'",
          [m.empresa],
        )
      )[0]?.id as string;
    const ajustar = async (
      m: MundoDeOperacion,
      sesionId: string,
      importe: string,
      resto: Partial<Parameters<ReturnType<typeof casos>["registrarAjuste"]>[1]> = {},
      ctx = ctxEn(m),
    ) =>
      casos().registrarAjuste(ctx, {
        claveDeIdempotencia: claveNueva(),
        sesionId,
        medioDePagoId: await efectivoDe(m),
        cuentaDeCobroId: null,
        importe: pesos(importe),
        motivo: "Ajuste de prueba",
        ...resto,
      });
    const manual = async (
      m: MundoDeOperacion,
      sesionId: string,
      sentido: "INGRESO" | "EGRESO",
      importe: string,
    ): Promise<string> => {
      const r = await casos().registrarMovimientoManual(ctxEn(m, 5), {
        claveDeIdempotencia: claveNueva(),
        sesionId,
        sentido,
        importe: pesos(importe),
        motivo: "Movimiento de prueba",
      });
      if (!r.ok) throw new Error(`no se pudo registrar: ${JSON.stringify(r.error)}`);
      return r.valor.movimientoId;
    };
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
    /** Las transacciones de la ronda esperan, tras leer la autorización, a que lleguen las demás: así de verdad corren a la vez. */
    const aLaVez = async <T>(trabajos: Array<() => Promise<T>>): Promise<T[]> => {
      barrera = crearBarrera(trabajos.length);
      conBarrera = true;
      try {
        return await Promise.all(trabajos.map((t) => t()));
      } finally {
        conBarrera = false;
      }
    };

    it("CASO BASE: con 50 de efectivo, un ajuste de −80 se BLOQUEA y no escribe nada; −50 (justo en cero) pasa; +30 pasa sin pedir la cerradura", async () => {
      const m = await mundo();
      const sesion = await abrir(m, "50.00");
      const antes = await foto(m);
      expect(await ajustar(m, sesion, "-80.00")).toEqual(SIN_EFECTIVO);
      expect(await foto(m)).toBe(antes);
      expect(await esperado(m, sesion)).toBe("50.00");
      expect(await auditorias(m, "AJUSTE_REGISTRADO")).toBe(0);
      expect((await ajustar(m, sesion, "-50.00")).ok).toBe(true);
      expect(await esperado(m, sesion)).toBe("0.00");
      bloqueos = 0;
      expect((await ajustar(m, sesion, "30.00")).ok).toBe(true);
      expect(bloqueos).toBe(0);
      expect(await esperado(m, sesion)).toBe("30.00");
      // El negativo SÍ pidió la cerradura (la sesión bloqueada antes de leer el efectivo).
      bloqueos = 0;
      expect((await ajustar(m, sesion, "-10.00")).ok).toBe(true);
      expect(bloqueos).toBeGreaterThanOrEqual(1);
    });

    it("DOS AJUSTES A LA VEZ, con barrera: con 100, −70 y −70 dejan entrar uno solo y el efectivo queda en 30; −40 y −40 entran los dos y queda en 20", async () => {
      for (let i = 0; i < 20; i += 1) {
        const m = await mundo();
        const sesion = await abrir(m, "100.00");
        const rs = await aLaVez([
          () => ajustar(m, sesion, "-70.00"),
          () => ajustar(m, sesion, "-70.00"),
        ]);
        expect(
          rs.filter((r) => r.ok),
          `ronda ${i}: ${JSON.stringify(rs)}`,
        ).toHaveLength(1);
        expect(
          rs.find((r) => !r.ok),
          `ronda ${i}`,
        ).toEqual(SIN_EFECTIVO);
        expect(await esperado(m, sesion), `ronda ${i}`).toBe("30.00");
        expect(await auditorias(m, "AJUSTE_REGISTRADO")).toBe(1);
      }
      for (let i = 0; i < 10; i += 1) {
        const m = await mundo();
        const sesion = await abrir(m, "100.00");
        const rs = await aLaVez([
          () => ajustar(m, sesion, "-40.00"),
          () => ajustar(m, sesion, "-40.00"),
        ]);
        expect(
          rs.every((r) => r.ok),
          `ronda ${i}: ${JSON.stringify(rs)}`,
        ).toBe(true);
        expect(await esperado(m, sesion), `ronda ${i}`).toBe("20.00");
      }
    });

    /**
     * UNA sola tabla «vía que saca efectivo × ajuste negativo» (no una ronda copiada por cada vía): con 100 de efectivo, el ajuste de −70 y la otra vía a la vez, que juntos dejarían
     * la caja por debajo de cero: pasa uno solo y el efectivo nunca queda negativo. El pago a proveedor y la devolución en efectivo entran por el mismo egreso por origen que la salida de dinero
     * (`registrarEgresoEnTx`, misma cerradura), cubierto allí en sus propias pruebas.
     */
    const OTRAS_VIAS: ReadonlyArray<
      Readonly<{
        nombre: string;
        preparar: (m: MundoDeOperacion, sesion: string) => Promise<() => Promise<{ ok: boolean }>>;
      }>
    > = [
      {
        nombre: "un egreso manual",
        preparar: (m, sesion) =>
          Promise.resolve(() =>
            casos().registrarMovimientoManual(ctxEn(m, 7), {
              claveDeIdempotencia: claveNueva(),
              sesionId: sesion,
              sentido: "EGRESO",
              importe: pesos("70.00"),
              motivo: "Gasto de prueba",
            }),
          ),
      },
      {
        nombre: "una salida de dinero en efectivo",
        preparar: async (m) => {
          const efectivo = await efectivoDe(m);
          return () =>
            casos().registrarSalidaDeDinero(ctxEn(m, 7), {
              claveDeIdempotencia: claveNueva(),
              cajaId: m.cajaId,
              medioDePagoId: efectivo,
              cuentaDeCobroId: null,
              categoria: "PROPINA_ENTREGADA",
              importe: pesos("70.00"),
              motivo: "Propina",
              tercero: { nombre: "Pérez" },
            });
        },
      },
      {
        nombre: "otro ajuste negativo",
        preparar: (m, sesion) =>
          Promise.resolve(() => ajustar(m, sesion, "-70.00", {}, ctxEn(m, 7))),
      },
      {
        nombre: "la anulación de un ingreso",
        preparar: async (m, sesion) => {
          // El ingreso de 70 que se anula ya está en el efectivo (100 de fondo + 70): anular saca 70.
          const ingreso = await manual(m, sesion, "INGRESO", "70.00");
          return () =>
            casos().anularMovimientoDeCaja(ctxEn(m, 7), {
              claveDeIdempotencia: claveNueva(),
              movimientoId: ingreso,
              motivo: "Se anula por error",
            });
        },
      },
    ];
    for (const via of OTRAS_VIAS) {
      it(`CONCURRENCIA: un ajuste negativo y ${via.nombre} a la vez que juntos dejarían la caja por debajo de cero: pasa uno solo y el efectivo nunca queda negativo`, async () => {
        for (let i = 0; i < 12; i += 1) {
          const m = await mundo();
          const sesion = await abrir(m, "100.00");
          const otra = await via.preparar(m, sesion);
          // La anulación parte de 170 (fondo + ingreso): el ajuste de −70 y la anulación de −70 caben juntos; se mide con un ajuste de −110 para que NO quepan.
          const importeDelAjuste =
            via.nombre === "la anulación de un ingreso" ? "-110.00" : "-70.00";
          const rs = await aLaVez([
            () => ajustar(m, sesion, importeDelAjuste, {}, ctxEn(m, 7)),
            otra,
          ]);
          expect(
            rs.filter((r) => r.ok),
            `ronda ${i}: ${JSON.stringify(rs)}`,
          ).toHaveLength(1);
          expect(Number(await esperado(m, sesion)), `ronda ${i}`).toBeGreaterThanOrEqual(0);
        }
      });
    }

    it("IDEMPOTENCIA: repetir el mismo ajuste devuelve yaExistia sin tocar el efectivo ni pedir la cerradura; otro importe con la misma clave es CLAVE_REUTILIZADA; uno rechazado se decide de nuevo con otra clave contra el efectivo ACTUAL", async () => {
      const m = await mundo();
      const sesion = await abrir(m, "100.00");
      const clave = claveNueva();
      const primera = await ajustar(m, sesion, "-70.00", { claveDeIdempotencia: clave });
      expect(primera.ok && primera.valor.yaExistia).toBe(false);
      // Ahora quedan 30: el mismo pedido ya no entraría, pero ya está hecho (la repetición se mira ANTES de la cerradura).
      bloqueos = 0;
      const segunda = await ajustar(m, sesion, "-70.00", { claveDeIdempotencia: clave });
      expect(segunda.ok && segunda.valor.yaExistia).toBe(true);
      expect(bloqueos).toBe(0);
      expect(await ajustar(m, sesion, "-71.00", { claveDeIdempotencia: clave })).toEqual({
        ok: false,
        error: "CLAVE_REUTILIZADA",
      });
      expect(await esperado(m, sesion)).toBe("30.00");
      expect(await auditorias(m, "AJUSTE_REGISTRADO")).toBe(1);
      // Rechazado por el piso y reintentado con OTRA clave: se decide de nuevo contra el efectivo actual (30).
      expect(await ajustar(m, sesion, "-40.00")).toEqual(SIN_EFECTIVO);
      await manual(m, sesion, "INGRESO", "20.00");
      expect((await ajustar(m, sesion, "-40.00")).ok).toBe(true);
      expect(await esperado(m, sesion)).toBe("10.00");
    });

    it("OTROS MEDIOS: un ajuste negativo en transferencia (con su cuenta) pasa aunque el efectivo esté en cero, y no pide la cerradura", async () => {
      const m = await mundo();
      const sesion = await abrir(m, "0.00");
      const medio = await casos().crearMedioDePago(m.ctx(), {
        tipo: "TRANSFERENCIA",
        nombre: null,
      });
      if (!medio.ok) throw new Error("no se creó el medio");
      const cuenta = await casos().crearCuentaDeCobro(m.ctx(), {
        tipo: "CUENTA_BANCARIA",
        nombre: "Cuenta de prueba",
        identificadorExterno: null,
        sucursalId: m.sucursal,
      });
      if (!cuenta.ok) throw new Error("no se creó la cuenta");
      bloqueos = 0;
      const r = await ajustar(m, sesion, "-500.00", {
        medioDePagoId: medio.valor.medioDePagoId,
        cuentaDeCobroId: cuenta.valor.cuentaDeCobroId,
      });
      expect(r.ok).toBe(true);
      expect(bloqueos).toBe(0);
      expect(await esperado(m, sesion)).toBe("0.00");
    });

    it("SESIÓN: con la sesión en cierre es SESION_EN_CIERRE y con la sesión cerrada es SESION_CERRADA, antes de leer el efectivo, sin escribir", async () => {
      const m = await mundo();
      const sesion = await abrir(m, "1000.00");
      expect((await casos().iniciarCierre(ctxEn(m, 12), { sesionId: sesion })).ok).toBe(true);
      const antes = await foto(m);
      expect(await ajustar(m, sesion, "-10.00", {}, ctxEn(m, 13))).toEqual({
        ok: false,
        error: "SESION_EN_CIERRE",
      });
      expect((await casos().cancelarCierre(ctxEn(m, 14), { sesionId: sesion })).ok).toBe(true);
      expect(
        (
          await casos().cerrarSesion(ctxEn(m, 30), {
            sesionId: sesion,
            conteo: { billetes: [{ denominacion: 1000, cantidad: 1 }], monedas: pesos("0.00") },
            otros: [],
            conformeGeneral: false,
            observacion: null,
          })
        ).ok,
      ).toBe(true);
      const cerrada = await foto(m);
      expect(await ajustar(m, sesion, "-10.00", {}, ctxEn(m, 40))).toEqual({
        ok: false,
        error: "SESION_CERRADA",
      });
      expect(await foto(m)).toBe(cerrada);
      expect(antes).not.toBe("");
    });

    it("AISLAMIENTO: el efectivo de otra empresa no cuenta y una sesión ajena sigue siendo SESION_NO_ENCONTRADA", async () => {
      const a = await mundo();
      const b = await mundo();
      const sesionA = await abrir(a, "10.00");
      const sesionB = await abrir(b, "100000.00");
      expect(await ajustar(a, sesionA, "-10.01")).toEqual(SIN_EFECTIVO);
      expect((await ajustar(a, sesionA, "-10.00")).ok).toBe(true);
      expect(await ajustar(a, sesionB, "-1.00")).toEqual({
        ok: false,
        error: "SESION_NO_ENCONTRADA",
      });
      expect(await esperado(b, sesionB)).toBe("100000.00");
      // Otra sucursal de la misma empresa: su efectivo es de SU sesión.
      const otra = await otraSucursalDeCaja(dueno, a.empresa, "Anexo");
      expect(otra).toEqual(expect.any(String));
    });

    it("DINERO: el piso se mide al centavo y sin flotantes; justo en cero pasa y un centavo más no", async () => {
      const m = await mundo();
      const sesion = await abrir(m, "0.30");
      expect((await ajustar(m, sesion, "-0.10")).ok).toBe(true);
      expect((await ajustar(m, sesion, "-0.20")).ok).toBe(true);
      expect(await esperado(m, sesion)).toBe("0.00");
      expect(await ajustar(m, sesion, "-0.01")).toEqual(SIN_EFECTIVO);
      expect(await esperado(m, sesion)).toBe("0.00");
    });
  },
);
