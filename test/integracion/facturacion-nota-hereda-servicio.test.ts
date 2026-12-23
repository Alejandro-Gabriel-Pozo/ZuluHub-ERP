import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { PeriodoDeServicio } from "../../src/modulos/fiscal/dominio/comprobante-nuevo";
import { fecha } from "../utilidades/facturacion";
import { EmisionFalsa } from "../utilidades/emision-falsa";
import { crearBaseAparte } from "./entorno";
import {
  RelojDePrueba,
  casosDeFacturacion,
  crearEntornoDeFacturacion,
  crearEscenarioDeCasos,
  facturaManual,
  idDe,
  notaManual,
} from "./facturacion-casos-apoyo";

/**
 * La nota de crédito toma el concepto y el período del comprobante que anula, aunque el pedido diga otra cosa (ítem 43): lo guardado y lo que recibe ARCA. La misma clave dos veces, también a la vez, es UNA nota.
 * La nota de débito sigue usando lo que se le pide.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });

const PERIODO: PeriodoDeServicio = {
  desde: fecha("2026-10-01"),
  hasta: fecha("2026-10-31"),
  // Lejos en el futuro: el piso del día de la nota lo prueba la unidad del dominio.
  vencimientoDePago: fecha("2099-12-31"),
};

describe.skipIf(base === null)("nota de crédito: hereda concepto y período", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let dueno: pg.Client;
  let entorno: ReturnType<typeof crearEntornoDeFacturacion>;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entorno = crearEntornoDeFacturacion(propia.base, 6, (tx) => tx);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
  });
  afterAll(async () => {
    if (base === null) return;
    await dueno.end();
    await entorno.cerrar();
    await propia.destruir();
  });

  const preparar = async () => {
    const falsa = new EmisionFalsa();
    const e = await crearEscenarioDeCasos(dueno, propia.base, {});
    const reloj = new RelojDePrueba(new Date());
    const casos = casosDeFacturacion(entorno, { HOMOLOGACION: falsa, PRODUCCION: falsa }, reloj);
    const validar = (id: string) =>
      casos.validarComprobante(e.sistema(reloj.ahora()), { comprobanteId: idDe(id) });
    const factura = await casos.emitirComprobanteManual(
      e.como(reloj.ahora()),
      facturaManual(e, { concepto: "SERVICIOS", servicio: PERIODO }),
    );
    if (!factura.ok) throw new Error(JSON.stringify(factura.error));
    await validar(factura.valor.comprobanteId);
    return {
      e,
      casos,
      falsa,
      validar,
      como: () => e.como(reloj.ahora()),
      id: factura.valor.comprobanteId,
    };
  };

  const guardado = async (id: string) =>
    (
      await dueno.query<{ concepto: string; desde: string | null }>(
        "select concepto, to_char(servicio_desde, 'YYYY-MM-DD') as desde from comprobante where id = $1",
        [id],
      )
    ).rows[0];

  it("el pedido dice PRODUCTOS y la nota sale SERVICIOS con el período de la factura, también hacia ARCA; la clave repetida a la vez es una sola", async () => {
    const p = await preparar();
    const pedido = notaManual(idDe(p.id));
    const dos = await Promise.all([
      p.casos.emitirNotaDeCredito(p.como(), pedido),
      p.casos.emitirNotaDeCredito(p.como(), pedido),
    ]);
    const salidas = dos.map((r) => {
      if (!r.ok) throw new Error(JSON.stringify(r.error));
      return r.valor;
    });
    expect(new Set(salidas.map((s) => s.comprobanteId)).size).toBe(1);
    expect(salidas.map((s) => s.yaExistia).sort()).toEqual([false, true]);
    expect(await p.casos.emitirNotaDeCredito(p.como(), pedido)).toMatchObject({
      ok: true,
      valor: { yaExistia: true },
    });
    const id = salidas[0]?.comprobanteId ?? "";
    expect(await guardado(id)).toEqual({ concepto: "SERVICIOS", desde: "2026-10-01" });
    await p.validar(id);
    expect(p.falsa.pedidos.at(-1)).toMatchObject({
      tipo: "NOTA_CREDITO_B",
      concepto: "SERVICIOS",
      servicio: PERIODO,
    });
  });

  it("la nota de débito usa lo que se le pide", async () => {
    const p = await preparar();
    const r = await p.casos.emitirNotaDeDebito(p.como(), notaManual(idDe(p.id)));
    if (!r.ok) throw new Error(JSON.stringify(r.error));
    expect(await guardado(r.valor.comprobanteId)).toEqual({ concepto: "PRODUCTOS", desde: null });
  });
});
