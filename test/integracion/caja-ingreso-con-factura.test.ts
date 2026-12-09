import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { Resultado } from "../../src/primitivas/resultado/resultado";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { armarCaja, crearEntornoDeCaja } from "./caja-configuracion-apoyo";
import { crearMundoDeCobro, type MundoDeCobro } from "./caja-cobrar-apoyo";
import { claveNueva, conAhora, instanteLocal, pesos } from "./caja-operacion-apoyo";
import { hoyDeNegocio } from "./reloj-de-la-corrida";
import { cuitUnico } from "./unicos";
import {
  armarCasosDeVentaSinEmision,
  confirmarDatosFiscales,
  crearEntornoDeVentaSinEmision,
} from "./venta-sin-emision-casos-apoyo";

/**
 * CCB-1 (DEC-CVC-022; dueño, 08/12/2026): un cobro vinculado a un comprobante de venta cargado NO se anula; primero se desvincula. Con una base real: anular un ingreso de dinero con un cobro
 * vinculado se rechaza sin escribir nada (todo o nada), desvincular lo deja anular, anular y vincular al mismo cobro a la vez dejan exactamente una (en los dos órdenes: nunca un vínculo vigente
 * sobre un cobro anulado), repetir la anulación es idempotente y el vínculo de otra empresa no bloquea. El puerto lo cablea la composición; sin él, anular falla cerrado (prueba unitaria).
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });

const HOY = hoyDeNegocio();

describe.skipIf(base === null)(
  "caja: no se anula un ingreso con un cobro vinculado a una factura",
  () => {
    let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
    let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
    let entorno: ReturnType<typeof crearEntornoDeCaja>;
    let entornoVinculos: ReturnType<typeof crearEntornoDeVentaSinEmision>;
    let dueno: pg.Client;
    let caja: ReturnType<typeof armarCaja>;
    let comprobantes: ReturnType<typeof armarCasosDeVentaSinEmision>;
    let numero = 31000;

    beforeAll(async () => {
      if (base === null) return;
      propia = await crearBaseAparte(base);
      entornoBase = crearEntornoDePrueba(propia.base, 4);
      entorno = crearEntornoDeCaja(propia.base, 8);
      caja = armarCaja(entorno);
      entornoVinculos = crearEntornoDeVentaSinEmision(propia.base, 8);
      comprobantes = armarCasosDeVentaSinEmision(entornoVinculos);
      dueno = new pg.Client({ connectionString: propia.base.dueno });
      await dueno.connect();
    });
    afterAll(async () => {
      await dueno.end();
      await entornoVinculos.cerrar();
      await entorno.cerrar();
      await entornoBase.cerrar();
      await propia.destruir();
    });

    const casos = () => caja.casos;
    const filas = async <T extends Record<string, unknown> = Record<string, unknown>>(
      texto: string,
      parametros: unknown[] = [],
    ) => (await dueno.query<T>(texto, parametros)).rows;
    const contar = async (texto: string, parametros: unknown[] = []) =>
      Number((await filas<{ n: string }>(texto, parametros))[0]?.n);
    const en = (minutos = 0) => new Date(instanteLocal(1, "10:00").getTime() + minutos * 60_000);
    const ctxEn = (m: MundoDeCobro, minutos = 5) => conAhora(m.ctx(), en(minutos));
    const valor = <T, E>(r: Resultado<T, E>): T => {
      if (!r.ok) throw new Error(`se esperaba ok y fue ${JSON.stringify(r.error)}`);
      return r.valor;
    };

    /** Una empresa con caja abierta, y con lo necesario para cargar comprobantes (datos fiscales, punto de venta y concepto). */
    const mundo = async () => {
      const m = await crearMundoDeCobro(entornoBase, dueno, caja, {
        rol: "GERENTE",
        plan: ["caja", "cierre", "venta_sin_emision"],
      });
      const emisor = (
        await dueno.query<{ id: string }>(
          "select id from emisor where empresa_id = $1 and es_principal",
          [m.empresa],
        )
      ).rows[0]?.id as string;
      await confirmarDatosFiscales(
        dueno,
        m.empresa,
        emisor,
        m.persona,
        1,
        "RESPONSABLE_INSCRIPTO",
        "2020-01-01T03:00:00Z",
      );
      const abrir = await casos().abrirSesion(ctxEn(m, 0), {
        claveDeIdempotencia: claveNueva(),
        sucursalId: m.sucursal,
        cajaId: m.cajaId,
        fondoInicial: pesos("1000.00"),
      });
      if (!abrir.ok) throw new Error(`no se pudo abrir la sesión: ${JSON.stringify(abrir.error)}`);
      const punto = valor(
        await comprobantes.altaDePuntoDeVentaExterno(m.ctx(), {
          clave: randomUUID(),
          emisorId: emisor,
          sucursalId: m.sucursal,
          numero: 3,
          numerosIniciales: [],
        }),
      ).punto.id;
      const concepto = valor(
        await comprobantes.crearConceptoDeVentaCargada(m.ctx(), {
          clave: randomUUID(),
          nombre: "Alojamiento",
          alicuotaPorDefecto: "21",
        }),
      ).concepto.id;
      return { m, sesion: abrir.valor.sesionId, punto, concepto };
    };
    type Mundo = Awaited<ReturnType<typeof mundo>>;

    const ingresar = async (w: Mundo, importes: readonly [string, ...string[]]) => {
      const r = await casos().registrarIngresoDeDinero(ctxEn(w.m), {
        claveDeIdempotencia: claveNueva(),
        cajaId: w.m.cajaId,
        concepto: "Seña",
        tercero: { nombre: "Pérez" },
        cobros: importes.map((importe, i) => ({
          medioDePagoId: i === 0 ? w.m.medios.EFECTIVO : w.m.medios.TRANSFERENCIA,
          cuentaDeCobroId: i === 0 ? null : w.m.cuentas.banco,
          importe: pesos(importe),
        })),
      });
      return valor(r).movimientoDeDineroId;
    };
    const cobrosDe = async (acto: string) =>
      (
        await filas<{ movimiento_id: string }>(
          "select movimiento_id from cobro where origen_id = $1 order by origen_orden",
          [acto],
        )
      ).map((f) => f.movimiento_id);
    const comprobante = async (w: Mundo) =>
      valor(
        await comprobantes.cargarComprobante(w.m.ctx(), {
          clave: randomUUID(),
          puntoId: w.punto,
          tipo: "FACTURA_A",
          numero: numero++,
          fecha: HOY,
          receptorDocumento: cuitUnico(),
          lineas: [{ conceptoId: w.concepto, alicuota: "21", importe: "1000.00" }],
          total: "1210.00",
          cobro: { tipo: "A_CUENTA" },
        }),
      ).comprobante;
    const vincular = (w: Mundo, comprobanteId: string, cobroId: string, importe: string) =>
      comprobantes.vincularCobrosAlComprobante(w.m.ctx(), {
        comprobanteId,
        cobros: [{ cobroId, importeCubierto: importe }],
      });
    const desvincular = (w: Mundo, comprobanteId: string, cobroId: string) =>
      comprobantes.desvincularCobroDelComprobante(w.m.ctx(), {
        comprobanteId,
        cobroId,
        motivo: "Se vinculó por error",
      });
    const anular = (w: Mundo, acto: string, claveDeIdempotencia = claveNueva()) =>
      casos().anularIngresoDeDinero(ctxEn(w.m, 10), {
        claveDeIdempotencia,
        movimientoDeDineroId: acto,
        motivo: "Se cargó por error",
      });
    const anulaciones = (w: Mundo) =>
      contar(
        "select count(*) as n from movimiento_caja where empresa_id = $1 and clase = 'ANULACION'",
        [w.m.empresa],
      );
    const vigentes = (cobroId: string) =>
      contar(
        "select count(*) as n from vinculo_de_cobro_de_venta_cargada where cobro_id = $1 and vigente",
        [cobroId],
      );
    const foto = async (w: Mundo) =>
      JSON.stringify({
        movimientos: await filas(
          "select * from movimiento_caja where empresa_id = $1 order by id",
          [w.m.empresa],
        ),
        auditoria: await contar(
          "select count(*) as n from auditoria_empresa where empresa_id = $1",
          [w.m.empresa],
        ),
      });

    it("un ingreso con un cobro vinculado no se anula y no escribe nada; desvinculado, sí", async () => {
      const w = await mundo();
      const acto = await ingresar(w, ["500.00"]);
      const [cobro] = await cobrosDe(acto);
      const c = await comprobante(w);
      valor(await vincular(w, c.id, cobro as string, "500.00"));
      const antes = await foto(w);
      expect(await anular(w, acto)).toEqual({ ok: false, error: "COBRO_CON_FACTURA_VINCULADA" });
      expect(await foto(w)).toBe(antes);
      expect(await anulaciones(w)).toBe(0);
      valor(await desvincular(w, c.id, cobro as string));
      expect((await anular(w, acto)).ok).toBe(true);
      expect(await anulaciones(w)).toBe(1);
      expect(await vigentes(cobro as string)).toBe(0);
    });

    it("TODO O NADA: un ingreso en dos medios con UN solo cobro vinculado no se anula en ninguno", async () => {
      const w = await mundo();
      const acto = await ingresar(w, ["500.00", "700.00"]);
      const [efectivo, transferencia] = await cobrosDe(acto);
      const c = await comprobante(w);
      // Vinculado el SEGUNDO cobro: el primero se podría anular solo, y no debe quedar anulado.
      valor(await vincular(w, c.id, transferencia as string, "700.00"));
      const antes = await foto(w);
      expect(await anular(w, acto)).toEqual({ ok: false, error: "COBRO_CON_FACTURA_VINCULADA" });
      expect(await foto(w)).toBe(antes);
      expect(await anulaciones(w)).toBe(0);
      expect(efectivo).toBeDefined();
    });

    it("IDEMPOTENCIA: anular dos veces con la misma clave devuelve lo hecho, y con otra clave ya está anulado", async () => {
      const w = await mundo();
      const acto = await ingresar(w, ["500.00"]);
      const clave = claveNueva();
      const primera = valor(await anular(w, acto, clave));
      const antes = await foto(w);
      const segunda = valor(await anular(w, acto, clave));
      expect(segunda.yaExistia).toBe(true);
      expect(segunda.anulaciones).toEqual(primera.anulaciones);
      expect(await foto(w)).toBe(antes);
      expect(await anular(w, acto)).toEqual({ ok: false, error: "INGRESO_YA_ANULADO" });
    });

    it("CONCURRENCIA: anular y vincular el mismo cobro a la vez, en los dos órdenes: gana exactamente uno y nunca queda un vínculo vigente sobre un cobro anulado", async () => {
      for (const anulaPrimero of [true, false]) {
        for (let vuelta = 0; vuelta < 3; vuelta++) {
          const w = await mundo();
          const acto = await ingresar(w, ["500.00"]);
          const [cobro] = await cobrosDe(acto);
          const c = await comprobante(w);
          const pedirAnular = () => anular(w, acto);
          const pedirVincular = () => vincular(w, c.id, cobro as string, "500.00");
          const [ra, rv] = anulaPrimero
            ? await Promise.all([pedirAnular(), pedirVincular()])
            : (await Promise.all([pedirVincular(), pedirAnular()])).reverse();
          const anuladas = await anulaciones(w);
          const vinculosVigentes = await vigentes(cobro as string);
          // Exactamente una gana: o quedó anulado (y el vínculo rechazado), o quedó vinculado (y la anulación rechazada).
          expect(anuladas + vinculosVigentes, JSON.stringify({ ra, rv })).toBe(1);
          if (anuladas === 1) {
            expect((ra as { ok: boolean }).ok).toBe(true);
            expect((rv as { ok: boolean }).ok).toBe(false);
          } else {
            expect(ra).toEqual({ ok: false, error: "COBRO_CON_FACTURA_VINCULADA" });
            expect((rv as { ok: boolean }).ok).toBe(true);
          }
        }
      }
    });

    it("FALLA CERRADA: sin el puerto cableado, anular un ingreso no se hace (y no escribe nada)", async () => {
      const sinPuerto = crearEntornoDeCaja(propia.base, 4, (tx) => ({
        ...tx,
        cobrosConVinculoVigente: undefined,
      }));
      try {
        const w = await mundo();
        const acto = await ingresar(w, ["500.00"]);
        const antes = await foto(w);
        await expect(
          armarCaja(sinPuerto).casos.anularIngresoDeDinero(ctxEn(w.m, 10), {
            claveDeIdempotencia: claveNueva(),
            movimientoDeDineroId: acto,
            motivo: "Se cargó por error",
          }),
        ).rejects.toThrow(/cobrosConVinculoVigente/);
        expect(await foto(w)).toBe(antes);
        expect(await anulaciones(w)).toBe(0);
      } finally {
        await sinPuerto.cerrar();
      }
    });

    it("OTRA EMPRESA: el vínculo de una empresa no bloquea la anulación de un ingreso de otra", async () => {
      const a = await mundo();
      const b = await mundo();
      const actoA = await ingresar(a, ["500.00"]);
      const [cobroA] = await cobrosDe(actoA);
      valor(await vincular(a, (await comprobante(a)).id, cobroA as string, "500.00"));
      const actoB = await ingresar(b, ["500.00"]);
      expect((await anular(b, actoB)).ok).toBe(true);
      expect(await anular(a, actoA)).toEqual({ ok: false, error: "COBRO_CON_FACTURA_VINCULADA" });
    });
  },
);
