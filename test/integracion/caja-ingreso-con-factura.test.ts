import { readFileSync } from "node:fs";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { armarCaja, crearEntornoDeCaja } from "./caja-configuracion-apoyo";
import { claveNueva, pesos } from "./caja-operacion-apoyo";
import {
  armarCasosDeVentaSinEmision,
  crearEntornoDeVentaSinEmision,
} from "./venta-sin-emision-casos-apoyo";
import { armarApoyoDeFactura, valorDe, type MundoConFactura } from "./caja-con-factura-apoyo";

/**
 * CCB-1 (DEC-CVC-022; dueño, 08/12/2026): un cobro vinculado a un comprobante de venta cargado NO se anula; primero se desvincula. Con una base real: anular un ingreso de dinero con un cobro
 * vinculado se rechaza sin escribir nada (todo o nada), desvincular lo deja anular, anular y vincular al mismo cobro a la vez dejan exactamente una (en los dos órdenes: nunca un vínculo vigente
 * sobre un cobro anulado), repetir la anulación es idempotente y el vínculo de otra empresa no bloquea. El puerto lo cablea la composición; sin él, anular falla cerrado (prueba unitaria).
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });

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
    let apoyo: ReturnType<typeof armarApoyoDeFactura>;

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
      apoyo = armarApoyoDeFactura({ entornoBase, dueno, caja, comprobantes });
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
    const valor = valorDe;
    const ctxEn = (m: MundoConFactura["m"], minutos = 5) => apoyo.ctxEn(m, minutos);

    const mundo = () => apoyo.mundo();
    type Mundo = MundoConFactura;
    const comprobante = (w: Mundo) => apoyo.comprobante(w);
    const vincular = (w: Mundo, comprobanteId: string, cobroId: string, importe: string) =>
      apoyo.vincular(w, comprobanteId, cobroId, importe);
    const desvincular = (w: Mundo, comprobanteId: string, cobroId: string) =>
      apoyo.desvincular(w, comprobanteId, cobroId);
    const vigentes = (cobroId: string) => apoyo.vigentes(cobroId);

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

    /** Una anulación escrita por fuera del caso de uso (sin el disparador del alta, que exige el contexto firmado): acá se prueba SOLO la regla de 0250. */
    const anularPorSql = async (cobroId: string) => {
      await dueno.query("alter table movimiento_caja disable trigger movimiento_caja_alta");
      try {
        await dueno.query(
          `insert into movimiento_caja (empresa_id, sesion_id, clase, medio_de_pago_id, cuenta_de_cobro_id, importe, motivo, anula_a, clave_idempotencia, huella, registrado_por, registrado_en)
           select empresa_id, sesion_id, 'ANULACION', medio_de_pago_id, cuenta_de_cobro_id, -importe, 'x', id, $2, $3, registrado_por, now() from movimiento_caja where id = $1`,
          [cobroId, claveNueva(), "a".repeat(64)],
        );
      } finally {
        await dueno.query("alter table movimiento_caja enable trigger movimiento_caja_alta");
      }
    };

    it("LA BASE (0250, DEC-CAJ-143): anular por fuera del caso de uso un cobro facturado se rechaza; lo anulado antes de la regla queda como está", async () => {
      const w = await mundo();
      const acto = await ingresar(w, ["500.00"]);
      const [cobro] = await cobrosDe(acto);
      const c = await comprobante(w);
      valor(await vincular(w, c.id, cobro as string, "500.00"));
      await expect(anularPorSql(cobro as string)).rejects.toMatchObject({
        constraint: "movimiento_caja_anulacion_de_cobro_facturado",
      });
      expect(await anulaciones(w)).toBe(0);
      // Revertir, anular como se podía antes y volver a aplicar: la fila queda y la regla vuelve a regir.
      const leer = (nombre: string) => readFileSync(nombre, "utf8");
      await dueno.query(
        `begin; ${leer("migraciones/reversiones/0250_revertir_no_anular_ingreso_aplicado.sql")}; commit;`,
      );
      await anularPorSql(cobro as string);
      await dueno.query(
        `begin; ${leer("migraciones/0250_no_anular_ingreso_aplicado.sql")}; commit;`,
      );
      expect(await anulaciones(w)).toBe(1);
    });

    it("DEVOLVER (T1a, DEC-CVC-029): un ingreso con un cobro vinculado no se devuelve y no escribe nada; desvinculado, sí", async () => {
      const w = await mundo();
      const acto = await ingresar(w, ["500.00"]);
      const [cobro] = await cobrosDe(acto);
      const c = await comprobante(w);
      valor(await vincular(w, c.id, cobro as string, "500.00"));
      const devolver = () =>
        casos().devolverIngresoDeDinero(ctxEn(w.m, 10), {
          claveDeIdempotencia: claveNueva(),
          cajaId: w.m.cajaId,
          ingresoId: acto,
          medioDePagoId: w.m.medios.TRANSFERENCIA,
          cuentaDeCobroId: w.m.cuentas.banco,
          importe: pesos("500.00"),
          motivo: "Se cancela la reserva",
        });
      const antes = await foto(w);
      expect(await devolver()).toEqual({ ok: false, error: "COBRO_CON_FACTURA_VINCULADA" });
      expect(await foto(w)).toBe(antes);
      valor(await desvincular(w, c.id, cobro as string));
      expect((await devolver()).ok).toBe(true);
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

    it("CONCURRENCIA EN LA BASE (0250): una anulación por fuera del caso de uso, sin confirmar, contra un vínculo en otra conexión: nunca quedan las dos cosas", async () => {
      const w = await mundo();
      const acto = await ingresar(w, ["500.00"]);
      const [cobro] = await cobrosDe(acto);
      const c = await comprobante(w);
      const otra = new pg.Client({ connectionString: propia.base.dueno });
      await otra.connect();
      await dueno.query("alter table movimiento_caja disable trigger movimiento_caja_alta");
      try {
        await otra.query("begin");
        await otra.query(
          `insert into movimiento_caja (empresa_id, sesion_id, clase, medio_de_pago_id, cuenta_de_cobro_id, importe, motivo, anula_a, clave_idempotencia, huella, registrado_por, registrado_en)
           select empresa_id, sesion_id, 'ANULACION', medio_de_pago_id, cuenta_de_cobro_id, -importe, 'x', id, $2, $3, registrado_por, now() from movimiento_caja where id = $1`,
          [cobro, claveNueva(), "a".repeat(64)],
        );
        const vinculo = vincular(w, c.id, cobro as string, "500.00");
        // Si el vínculo no espera a la anulación, confirma primero; si espera, el `commit` lo libera.
        await Promise.race([vinculo, new Promise((listo) => setTimeout(listo, 1000))]);
        const confirmada = await otra.query("commit").then(
          () => true,
          () => false,
        );
        const vinculado = (await vinculo).ok;
        expect([confirmada, vinculado].filter(Boolean)).toHaveLength(1);
        expect((await anulaciones(w)) + (await vigentes(cobro as string))).toBe(1);
      } finally {
        await otra.end();
        await dueno.query("alter table movimiento_caja enable trigger movimiento_caja_alta");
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
