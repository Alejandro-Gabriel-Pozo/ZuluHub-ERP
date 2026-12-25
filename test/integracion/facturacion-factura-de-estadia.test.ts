import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  puntoDeVentaId,
  type ComprobanteId,
  type EntradaDeFacturaDeOrigen,
} from "../../src/modulos/fiscal/publico";
import { cantidadDesdeTexto } from "../../src/primitivas/cantidad/cantidad";
import { importeDesdeTexto } from "../../src/primitivas/dinero/importe";
import { ARS } from "../../src/primitivas/dinero/moneda";
import { precioUnitarioDesdeTexto } from "../../src/primitivas/dinero/precio-unitario";
import { sucursalId } from "../../src/primitivas/identificadores/marca";
import { fechaCivilDesdeTexto } from "../../src/primitivas/tiempo/fecha-civil";
import { EmisionFalsa } from "../utilidades/emision-falsa";
import { consumidorFinal, receptorInscripto } from "../utilidades/facturacion";
import { crearBaseAparte } from "./entorno";
import { crearComprobante } from "./facturacion-apoyo";
import {
  RelojDePrueba,
  casosDeFacturacion,
  crearEntornoDeFacturacion,
  crearEscenarioDeCasos,
  type EscenarioDeCasos,
} from "./facturacion-casos-apoyo";

/**
 * La factura del alojamiento de una estadía (PR 1): la puerta de «un documento ajeno» con origen `ESTADIA`, concepto SERVICIOS y su período. Con la base real, el rol limitado de la
 * aplicación y ARCA siempre falsa. Cubre: A y B con $200.000 en 3 noches (IVA incluido: la suma da exacta), dos a la vez sobre la misma estadía (una sola factura), repetir, el período
 * obligatorio para la estadía y prohibido para los demás orígenes, el origen desconocido que la base sigue rechazando, ARCA sin respuesta (ni se libera ni toma otro número por
 * antigüedad: la «guarda de 10 días») y el rechazo (la reemisión usa otro origen y sale una sola); la reversión frena con datos.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });

const fecha = (texto: string) => {
  const r = fechaCivilDesdeTexto(texto);
  if (!r.ok) throw new Error(r.error);
  return r.valor;
};
const exito = <T>(r: { ok: true; valor: T } | { ok: false; error: unknown }): T => {
  if (!r.ok) throw new Error(`tenía que ser un éxito: ${JSON.stringify(r.error)}`);
  return r.valor;
};

describe.skipIf(base === null)("factura del alojamiento de una estadía", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let dueno: pg.Client;
  let entorno: ReturnType<typeof crearEntornoDeFacturacion>;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entorno = crearEntornoDeFacturacion(propia.base, 16);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await propia.destruir();
  });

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
    const validar = (id: ComprobanteId) =>
      casos.validarComprobante(e.sistema(reloj.ahora()), { comprobanteId: id });
    const reconciliar = () => casos.reconciliarComprobantes(e.sistema(reloj.ahora()));
    return { e, reloj, falsa, casos, como, validar, reconciliar };
  }

  /** $200.000,00 en 3 noches con IVA incluido (21 %): el reparto de centavos da 66.666,67 + 66.666,67 + 66.666,66. */
  const noches = ["66666.67", "66666.67", "66666.66"];
  const deEstadia = (
    e: EscenarioDeCasos,
    cambios: Partial<EntradaDeFacturaDeOrigen> = {},
  ): EntradaDeFacturaDeOrigen => ({
    condicionDeVenta: ["CONTADO"],
    origen: { tipo: "ESTADIA", id: randomUUID() },
    comprobanteId: randomUUID(),
    puntoDeVentaId: puntoDeVentaId(e.pv),
    sucursalEsperadaId: sucursalId(e.sucursal),
    receptor: consumidorFinal,
    renglones: noches.map((precio, i) => ({
      descripcion: `Alojamiento, noche ${i + 1}`,
      cantidad: cantidadDesdeTexto("1"),
      unidad: null,
      codigo: null,
      precioUnitario: precioUnitarioDesdeTexto(precio),
      alicuota: "21",
    })),
    totalEsperado: importeDesdeTexto(ARS, "200000.00"),
    servicio: {
      desde: fecha("2026-12-01"),
      hasta: fecha("2026-12-04"),
      vencimientoDePago: fecha("2099-12-31"),
    },
    ...cambios,
  });

  const delOrigen = async (e: EscenarioDeCasos, id: string) =>
    (
      await dueno.query<{ id: string; estado: string }>(
        "select id, estado from comprobante where empresa_id = $1 and origen_tipo = 'ESTADIA' and origen_id = $2 order by creado_en",
        [e.empresa, id],
      )
    ).rows;

  it.each([
    ["B", consumidorFinal, "FACTURA_B"],
    ["A", receptorInscripto, "FACTURA_A"],
  ] as const)(
    "letra %s: nace como servicio con su período y la suma da exacta ($200.000 en 3 noches)",
    async (_letra, receptor, tipo) => {
      const p = await preparar();
      const entrada = deEstadia(p.e, { receptor });
      const salida = exito(await p.casos.emitirFacturaDeOrigen(p.como(), entrada));
      expect(salida).toMatchObject({ tipo, total: "200000.00", yaExistia: false });
      const fila = (
        await dueno.query<Record<string, string>>(
          `select concepto, modo_de_precio, to_char(servicio_desde, 'YYYY-MM-DD') as desde, to_char(servicio_hasta, 'YYYY-MM-DD') as hasta,
                  (neto_gravado + iva)::text as neto_mas_iva, total::text as total,
                  (select sum(importe)::text from comprobante_linea l where l.comprobante_id = c.id) as lineas
             from comprobante c where id = $1`,
          [entrada.comprobanteId],
        )
      ).rows[0];
      expect(fila).toEqual({
        concepto: "SERVICIOS",
        modo_de_precio: "IVA_INCLUIDO",
        desde: "2026-12-01",
        hasta: "2026-12-04",
        neto_mas_iva: "200000.00",
        total: "200000.00",
        lineas: "200000.00",
      });
    },
  );

  it("dos personas facturan la misma estadía a la vez (con ids distintos): una sola factura y las dos reciben la misma", async () => {
    for (let ronda = 0; ronda < 15; ronda += 1) {
      const p = await preparar();
      const entrada = deEstadia(p.e);
      const [uno, dos] = await Promise.all([
        p.casos.emitirFacturaDeOrigen(p.como(), entrada),
        p.casos.emitirFacturaDeOrigen(p.como(), { ...entrada, comprobanteId: randomUUID() }),
      ]);
      expect(exito(uno).comprobanteId).toBe(exito(dos).comprobanteId);
      expect(await delOrigen(p.e, entrada.origen.id)).toHaveLength(1);
    }
  });

  it("repetir el mismo pedido da yaExistia sin escribir; con otro período, CLAVE_REUTILIZADA", async () => {
    const p = await preparar();
    const entrada = deEstadia(p.e);
    exito(await p.casos.emitirFacturaDeOrigen(p.como(), entrada));
    expect(exito(await p.casos.emitirFacturaDeOrigen(p.como(), entrada)).yaExistia).toBe(true);
    expect(
      await p.casos.emitirFacturaDeOrigen(p.como(), {
        ...entrada,
        servicio: {
          desde: fecha("2026-12-01"),
          hasta: fecha("2026-12-05"),
          vencimientoDePago: fecha("2099-12-31"),
        },
      }),
    ).toEqual({ ok: false, error: "CLAVE_REUTILIZADA" });
    expect(await delOrigen(p.e, entrada.origen.id)).toHaveLength(1);
  });

  it("la estadía exige período y los demás orígenes no lo admiten: ORIGEN_INVALIDO sin escribir", async () => {
    const p = await preparar();
    const conPeriodo = deEstadia(p.e);
    const sinPeriodo: EntradaDeFacturaDeOrigen = {
      origen: conPeriodo.origen,
      comprobanteId: conPeriodo.comprobanteId,
      puntoDeVentaId: conPeriodo.puntoDeVentaId,
      sucursalEsperadaId: conPeriodo.sucursalEsperadaId,
      receptor: conPeriodo.receptor,
      renglones: conPeriodo.renglones,
      condicionDeVenta: conPeriodo.condicionDeVenta,
      totalEsperado: conPeriodo.totalEsperado,
    };
    const ticketConPeriodo = deEstadia(p.e, {
      origen: { tipo: "EJEMPLAR_DE_TICKET", id: randomUUID() },
    });
    for (const entrada of [sinPeriodo, ticketConPeriodo]) {
      expect(await p.casos.emitirFacturaDeOrigen(p.como(), entrada)).toEqual({
        ok: false,
        error: "ORIGEN_INVALIDO",
      });
    }
    expect(await delOrigen(p.e, sinPeriodo.origen.id)).toEqual([]);
  });

  it("la base sigue rechazando un origen que no está en la lista", async () => {
    const p = await preparar();
    await expect(crearComprobante(dueno, p.e, { origen_tipo: "RESERVA" })).rejects.toThrow(
      /comprobante_origen_tipo_ck/,
    );
  });

  it("ARCA sin respuesta: queda confirmando y NADA lo libera ni toma otro número por antigüedad (11 días)", async () => {
    const p = await preparar();
    const entrada = deEstadia(p.e);
    exito(await p.casos.emitirFacturaDeOrigen(p.como(), entrada));
    p.falsa.programar("INCIERTO");
    p.falsa.consultaCaida = true;
    await p.validar(entrada.comprobanteId as ComprobanteId);
    const [antes] = await delOrigen(p.e, entrada.origen.id);
    expect(antes?.estado).toBe("INCIERTO");
    p.reloj.avanzar(11 * 24 * 60);
    await p.reconciliar();
    expect(await delOrigen(p.e, entrada.origen.id)).toEqual([antes]);
    // La repetición del cobro devuelve la misma, y otra estadía de la misma serie no puede pedir número mientras esta esté en vuelo.
    expect(exito(await p.casos.emitirFacturaDeOrigen(p.como(), entrada)).yaExistia).toBe(true);
    const otra = deEstadia(p.e);
    exito(await p.casos.emitirFacturaDeOrigen(p.como(), otra));
    await p.validar(otra.comprobanteId as ComprobanteId);
    expect((await delOrigen(p.e, otra.origen.id))[0]?.estado).toBe("PENDIENTE");
    expect(p.falsa.pedidos).toHaveLength(1);
  });

  it("ARCA rechaza: ese origen queda con su rechazada; la reemisión usa otro origen y sale UNA sola, también de a dos", async () => {
    const p = await preparar();
    const entrada = deEstadia(p.e);
    exito(await p.casos.emitirFacturaDeOrigen(p.como(), entrada));
    p.falsa.programar("RECHAZA");
    await p.validar(entrada.comprobanteId as ComprobanteId);
    expect((await delOrigen(p.e, entrada.origen.id))[0]?.estado).toBe("RECHAZADO");
    // El mismo origen no crea otra: devuelve la rechazada.
    const repetida = exito(
      await p.casos.emitirFacturaDeOrigen(p.como(), { ...entrada, comprobanteId: randomUUID() }),
    );
    expect(repetida).toMatchObject({ yaExistia: true, estado: "RECHAZADO" });
    const reemision = {
      ...entrada,
      origen: { tipo: "REEMISION_DE_ESTADIA" as const, id: randomUUID() },
      comprobanteId: randomUUID(),
    };
    const [uno, dos] = await Promise.all([
      p.casos.emitirFacturaDeOrigen(p.como(), reemision),
      p.casos.emitirFacturaDeOrigen(p.como(), { ...reemision, comprobanteId: randomUUID() }),
    ]);
    expect(exito(uno).comprobanteId).toBe(exito(dos).comprobanteId);
    const todas = await dueno.query<{ origen_tipo: string; estado: string }>(
      "select origen_tipo, estado from comprobante where empresa_id = $1 order by creado_en",
      [p.e.empresa],
    );
    expect(todas.rows).toEqual([
      { origen_tipo: "ESTADIA", estado: "RECHAZADO" },
      { origen_tipo: "REEMISION_DE_ESTADIA", estado: "PENDIENTE" },
    ]);
  });

  it("la reversión de 0300 frena si hay facturas de estadía", async () => {
    const p = await preparar();
    exito(await p.casos.emitirFacturaDeOrigen(p.como(), deEstadia(p.e)));
    const sql = readFileSync("migraciones/reversiones/0300_revertir_origen_estadia.sql", "utf8");
    await dueno.query("begin");
    await expect(dueno.query(sql)).rejects.toThrow(/hay facturas de estadía/);
    await dueno.query("rollback");
  });
});
