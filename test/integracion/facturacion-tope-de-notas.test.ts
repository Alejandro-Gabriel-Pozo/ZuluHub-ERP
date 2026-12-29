import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { ComprobanteId } from "../../src/modulos/fiscal/publico";
import { EmisionFalsa } from "../utilidades/emision-falsa";
import { renglon } from "../utilidades/facturacion";
import { crearBaseAparte } from "./entorno";
import {
  RelojDePrueba,
  casosDeFacturacion,
  crearEntornoDeFacturacion,
  crearEscenarioDeCasos,
  facturaManual,
  notaManual,
} from "./facturacion-casos-apoyo";

/**
 * El tope de las notas de crédito (dueño, 29/12/2026) contra una base real: autorizadas más en trámite no pasan la factura, también con dos
 * personas a la vez y editando el importe; una rechazada libera lo suyo; repetir el mismo pedido no cuenta dos veces.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });

describe.skipIf(base === null)("facturación: el tope de las notas de crédito", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let dueno: pg.Client;
  let entorno: ReturnType<typeof crearEntornoDeFacturacion>;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entorno = crearEntornoDeFacturacion(propia.base, 8);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await propia.destruir();
  });

  const exito = <T>(r: { ok: true; valor: T } | { ok: false; error: unknown }): T => {
    if (!r.ok) throw new Error(`tenía que ser un éxito: ${JSON.stringify(r.error)}`);
    return r.valor;
  };
  const supera = (enTramite: string | null, falta: string) => ({
    ok: false,
    error: { codigo: "NOTA_SUPERA_LO_FACTURADO", enTramite, falta },
  });
  const porImporte = (total: string) => ({ renglones: [renglon(total, "1", "21")] });

  /** Una factura AUTORIZADA de 121,00. */
  async function preparar() {
    const e = await crearEscenarioDeCasos(dueno, propia.base);
    const reloj = new RelojDePrueba(new Date());
    const falsa = new EmisionFalsa();
    const casos = casosDeFacturacion(
      entorno,
      { HOMOLOGACION: falsa, PRODUCCION: new EmisionFalsa() },
      reloj,
    );
    const como = () => e.como(reloj.ahora());
    const validar = async (id: ComprobanteId) =>
      exito(await casos.validarComprobante(e.sistema(reloj.ahora()), { comprobanteId: id }));
    const factura = exito(
      await casos.emitirComprobanteManual(como(), facturaManual(e)),
    ).comprobanteId;
    await validar(factura);
    const pedirNota = (total: string) =>
      casos.emitirNotaDeCredito(como(), notaManual(factura, porImporte(total)));
    const notasGuardadas = async () =>
      (
        await dueno.query<{ total: string }>(
          "select total::numeric(20,2)::text as total from comprobante where empresa_id = $1 and comprobante_asociado_id = $2 order by total",
          [e.empresa, factura],
        )
      ).rows.map((f) => f.total);
    /** ARCA tiene ese número con otros datos (lo usó otro sistema) y la reconciliación deja la nota en CONFLICTO. */
    const enConflicto = async (id: ComprobanteId) => {
      falsa.programar("AUTORIZA_CON_OTROS_DATOS");
      await validar(id);
      reloj.avanzar(6);
      await casos.reconciliarComprobantes(e.sistema(reloj.ahora()));
    };
    return { casos, como, falsa, factura, validar, enConflicto, pedirNota, notasGuardadas };
  }

  it("dos notas a la vez que juntas superan la factura: entra una sola y la otra dice cuánto hay en trámite", async () => {
    for (let vuelta = 0; vuelta < 5; vuelta += 1) {
      const p = await preparar();
      const resultados = await Promise.all([p.pedirNota("100.00"), p.pedirNota("100.00")]);
      expect(resultados.filter((r) => r.ok)).toHaveLength(1);
      expect(resultados.find((r) => !r.ok)).toEqual(supera("100.00", "21.00"));
      expect(await p.notasGuardadas()).toEqual(["100.00"]);
    }
  });

  it("dos notas a la vez que juntas NO superan la factura: entran las dos", async () => {
    const p = await preparar();
    const resultados = await Promise.all([p.pedirNota("60.50"), p.pedirNota("60.50")]);
    expect(resultados.every((r) => r.ok)).toBe(true);
    expect(await p.notasGuardadas()).toEqual(["60.50", "60.50"]);
  });

  it("la misma clave dos veces, a la vez y después, es una sola nota aunque ocupe todo el total", async () => {
    const p = await preparar();
    const pedido = notaManual(p.factura, porImporte("121.00"));
    const [a, b] = await Promise.all([
      p.casos.emitirNotaDeCredito(p.como(), pedido),
      p.casos.emitirNotaDeCredito(p.como(), pedido),
    ]);
    const c = await p.casos.emitirNotaDeCredito(p.como(), pedido);
    expect(exito(a).comprobanteId).toBe(exito(b).comprobanteId);
    expect(exito(c).yaExistia).toBe(true);
    expect(await p.notasGuardadas()).toEqual(["121.00"]);
  });

  it("cuentan juntas la autorizada y la en trámite; un centavo de más no entra y la rechazada libera lo suyo", async () => {
    const p = await preparar();
    const autorizada = exito(await p.pedirNota("21.00"));
    await p.validar(autorizada.comprobanteId);
    const enTramite = exito(await p.pedirNota("50.00"));
    expect(await p.pedirNota("50.01")).toEqual(supera("50.00", "50.00"));
    p.falsa.programar("RECHAZA");
    await p.validar(enTramite.comprobanteId);
    // Sin nada en trámite se dice cuánto falta acreditar.
    expect(await p.pedirNota("100.01")).toEqual(supera(null, "100.00"));
    expect((await p.pedirNota("100.00")).ok).toBe(true);
  });

  it("una nota INCIERTA sigue ocupando su importe (pudo haber salido en ARCA)", async () => {
    const p = await preparar();
    const incierta = exito(await p.pedirNota("121.00"));
    p.falsa.programar("INCIERTO");
    await p.validar(incierta.comprobanteId);
    expect(await p.pedirNota("0.01")).toEqual(supera("121.00", "0.00"));
  });

  it("una nota en CONFLICTO ocupa su importe y al descartarla lo libera: no queda trabado en el servidor", async () => {
    const p = await preparar();
    const nota = exito(await p.pedirNota("121.00"));
    await p.enConflicto(nota.comprobanteId);
    expect(await p.pedirNota("121.00")).toEqual(supera("121.00", "0.00"));
    const guardada = await dueno.query<{ estado: string; version: number }>(
      "select estado, version from comprobante where id = $1",
      [nota.comprobanteId],
    );
    expect(guardada.rows[0]?.estado).toBe("CONFLICTO");
    const descarte = {
      comprobanteId: nota.comprobanteId,
      motivo: "Número usado por otro sistema",
      versionEsperada: guardada.rows[0]?.version ?? 0,
    };
    expect(exito(await p.casos.descartarComprobante(p.como(), descarte))).toEqual({
      yaEstaba: false,
    });
    expect((await p.pedirNota("121.00")).ok).toBe(true);
  });

  it("sobre una nota de débito no hay tope (nadie lo pidió): dos notas de crédito por su total entran", async () => {
    const p = await preparar();
    const debito = exito(
      await p.casos.emitirNotaDeDebito(p.como(), notaManual(p.factura, porImporte("10.00"))),
    );
    await p.validar(debito.comprobanteId);
    const pedir = () =>
      p.casos.emitirNotaDeCredito(p.como(), notaManual(debito.comprobanteId, porImporte("10.00")));
    expect((await pedir()).ok).toBe(true);
    expect((await pedir()).ok).toBe(true);
  });
});
