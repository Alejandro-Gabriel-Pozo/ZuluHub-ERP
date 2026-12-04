import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { nuevoId, valorDe } from "./clientes-apoyo";
import { montarCompras, type MontajeDeCompras } from "./compras-casos-apoyo";
import {
  armarMundo,
  gastoDe,
  pagoACuenta,
  retencion,
  type MundoDePagos,
} from "./compras-pago-a-cuenta-apoyo";
import { codigoDe } from "./concurrencia-apoyo";

/**
 * Compras CP-2a-2, las lecturas: «retenciones con datos incompletos» (S1: período por fecha del pago, S2: «N de M» y suma, S3: paginado estable de 200 con cursor, sin exportación), «anticipos sin factura aplicada» y «pagos de un
 * proveedor». Con la base real: qué entra y qué no, el cambio de versión, el borde del período, la autorización (solo con permiso de pagar y alcance sobre todas las sucursales) y el aislamiento entre empresas.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 600_000 });

const OCTUBRE = { desde: "2026-10-01", hasta: "2026-10-31" } as const;
const COMPLETOS = {
  numeroDeCertificado: "0001-00000001",
  fechaDelCertificado: "2026-10-11",
  regimen: "Ganancias 078",
  base: "1000.00",
  alicuota: "10.00",
};

describe.skipIf(base === null)("compras: lecturas de retenciones y anticipos", () => {
  let c: MontajeDeCompras;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const codigo = (r: Parameters<typeof codigoDe>[0]): string => codigoDe(r);
  const pagar = async (
    m: MundoDePagos,
    retenciones: Record<string, unknown>[],
    extra: Record<string, unknown> = {},
  ) =>
    valorDe(
      await c.casos.declararPagoACuenta(
        m.e.gerente,
        pagoACuenta(m, { retenciones, ...extra }) as never,
      ),
    ).pagoId;
  const retencionesDe = async (pagoId: string): Promise<string[]> =>
    (
      await c.filas<{ id: string }>(
        "select id from retencion_de_pago where pago_id = $1 and anula_a is null order by numero",
        [pagoId],
      )
    ).map((f) => f.id);
  const lista = (
    m: MundoDePagos,
    entrada: Record<string, unknown> = OCTUBRE,
    quien = m.e.gerente,
  ) => c.consultas.retencionesConDatosIncompletos(quien, entrada);

  it("S1: una retención con los cinco datos no aparece; si falta alguno de los cinco, sí; la referencia no cuenta", async () => {
    const m = await armarMundo(c);
    const completa = await pagar(m, [retencion({ importe: "10.00", ...COMPLETOS })]);
    const sinRegimen = await pagar(m, [
      retencion({ importe: "20.00", ...COMPLETOS, regimen: undefined }),
    ]);
    const soloReferencia = await pagar(m, [retencion({ importe: "30.00", referencia: "Expte 1" })]);
    const p = valorDe(await lista(m));
    const pagos = p.filas.map((f) => f.pagoId).sort();
    expect(pagos).toEqual([sinRegimen, soloReferencia].sort());
    expect(pagos).not.toContain(completa);
    // S2: «N incompletas de M» y la suma de lo incompleto, en texto decimal.
    expect(p.resumen).toEqual({ incompletas: 2, total: 3, sumaIncompleta: "50.00" });
    expect(p.periodo).toEqual(OCTUBRE);
    const fila = p.filas.find((f) => f.pagoId === sinRegimen);
    expect(fila).toMatchObject({
      tipo: "GANANCIAS",
      importe: "20.00",
      proveedorId: m.proveedor,
      fechaDePago: "2026-10-11",
    });
    expect(fila?.datos.regimenOCodigo).toBeNull();
    expect(fila?.datos.numeroDeCertificado).toBe("0001-00000001");
    // CP-2c-2: la versión de los datos vigentes viaja con la fila (0 = los originales), para completar sin pisar lo que otra persona completó antes.
    expect(fila?.versionDeLosDatos).toBe(0);
    valorDe(
      await c.casos.completarDatosDeRetencion(m.e.gerente, {
        clave: nuevoId(),
        retencionId: fila?.retencionId as string,
        versionVista: 0,
        regimen: "R-1",
      }),
    );
    // Con el régimen quedó completa: sale de la lista, y su versión vigente es la 1.
    expect(valorDe(await lista(m)).filas.find((f) => f.pagoId === sinRegimen)).toBeUndefined();
    const pagosDelProveedor = valorDe(
      await c.consultas.pagosDeUnProveedor(m.e.gerente, { proveedorId: m.proveedor }),
    );
    const retencionCompletada = pagosDelProveedor
      .flatMap((p) => p.retenciones)
      .find((r) => r.retencionId === fila?.retencionId);
    expect(retencionCompletada).toMatchObject({ versionDeLosDatos: 1 });
    expect(retencionCompletada?.datos.regimenOCodigo).toBe("R-1");
  });

  it("la versión que completa los datos saca la retención de la lista; una anulada o de un pago anulado no aparece", async () => {
    const m = await armarMundo(c);
    const aCompletar = await pagar(m, [retencion({ importe: "10.00" })]);
    const aAnular = await pagar(m, [retencion({ importe: "20.00" })]);
    const delPagoAnulado = await pagar(m, [retencion({ importe: "40.00" })]);
    expect(valorDe(await lista(m)).filas).toHaveLength(3);
    const [rCompletar] = await retencionesDe(aCompletar);
    valorDe(
      await c.casos.completarDatosDeRetencion(m.e.gerente, {
        clave: nuevoId(),
        retencionId: rCompletar as string,
        versionVista: 0,
        ...COMPLETOS,
      }),
    );
    const [rAnular] = await retencionesDe(aAnular);
    valorDe(
      await c.casos.anularRetencionDePago(m.e.gerente, {
        clave: nuevoId(),
        retencionId: rAnular as string,
        motivo: "Mal emitida",
      }),
    );
    valorDe(
      await c.casos.anularPagoACuenta(m.e.gerente, {
        clave: nuevoId(),
        pagoId: delPagoAnulado,
        motivo: "Error",
      }),
    );
    const p = valorDe(await lista(m));
    expect(p.filas).toEqual([]);
    expect(p.resumen).toEqual({ incompletas: 0, total: 1, sumaIncompleta: "0.00" });
  });

  it("el período es por fecha del PAGO con bordes inclusivos: el 31/10 entra en octubre y el 1/11 no; sin período es el mes en curso; el rango no pasa de 366 días", async () => {
    const m = await armarMundo(c);
    const finDeOctubre = await pagar(m, [retencion({ importe: "10.00" })], {
      fechaDePago: "2026-10-11",
    });
    // Con el reloj de la prueba no hay fechas posteriores al «hoy», así que el borde se prueba con el período mismo.
    const p1 = valorDe(await lista(m, { desde: "2026-10-11", hasta: "2026-10-11" }));
    expect(p1.filas.map((f) => f.pagoId)).toEqual([finDeOctubre]);
    const p2 = valorDe(await lista(m, { desde: "2026-10-12", hasta: "2026-10-31" }));
    expect(p2.filas).toEqual([]);
    const p3 = valorDe(await lista(m, { desde: "2026-10-01", hasta: "2026-10-10" }));
    expect(p3.filas).toEqual([]);
    expect(valorDe(await lista(m, {})).periodo.desde.endsWith("-01")).toBe(true);
    expect(codigo(await lista(m, { desde: "2026-10-31", hasta: "2026-10-01" }))).toBe(
      "PERIODO_INVALIDO",
    );
    expect(codigo(await lista(m, { desde: "2024-01-01", hasta: "2026-10-31" }))).toBe(
      "PERIODO_INVALIDO",
    );
    expect(codigo(await lista(m, { desde: "2026-13-01" }))).toBe("PERIODO_INVALIDO");
  });

  it("S3: paginado estable de 200 con cursor: sin repetidos ni salteados aunque entre un pago nuevo entre página y página", async () => {
    const m = await armarMundo(c);
    const esperadas: string[] = [];
    // 11 pagos de 19 retenciones: 209 en total.
    for (let i = 0; i < 11; i++) {
      const pagoId = await pagar(
        m,
        Array.from({ length: 19 }, () => retencion({ importe: "1.00" })),
        { fechaDePago: "2026-10-05" },
      );
      esperadas.push(...(await retencionesDe(pagoId)));
    }
    const primera = valorDe(await lista(m));
    expect(primera.filas).toHaveLength(200);
    expect(primera.siguiente).not.toBeNull();
    expect(primera.resumen).toMatchObject({ incompletas: 209, total: 209 });
    // Entra un pago nuevo (fecha más vieja) entre páginas: no mueve lo que falta.
    await pagar(m, [retencion({ importe: "1.00" })], { fechaDePago: "2026-10-01" });
    const segunda = valorDe(await lista(m, { ...OCTUBRE, despuesDe: primera.siguiente as string }));
    expect(segunda.siguiente).toBeNull();
    const vistas = [...primera.filas, ...segunda.filas].map((f) => f.retencionId);
    expect(new Set(vistas).size).toBe(vistas.length);
    expect(esperadas.every((id) => vistas.includes(id))).toBe(true);
    expect(segunda.filas.length).toBe(9);
    expect(codigo(await lista(m, { ...OCTUBRE, despuesDe: "no-es-un-cursor" }))).toBe(
      "CURSOR_INVALIDO",
    );
  });

  it("AUTORIZACIÓN Y ALCANCE: el operador no lee (SIN_PERMISO, antes de leer); quien no alcanza todas las sucursales recibe SUCURSAL_FUERA_DE_ALCANCE; otra empresa no ve nada", async () => {
    const m = await armarMundo(c);
    const otra = await armarMundo(c);
    await pagar(m, [retencion({ importe: "10.00" })]);
    expect(codigo(await lista(m, OCTUBRE, m.e.operador))).toBe("SIN_PERMISO");
    expect(valorDe(await lista(otra, OCTUBRE, otra.e.gerente)).filas).toEqual([]);
    const persona = m.e.administrador.personaId as string;
    c.alcances.set(persona, [m.e.sucursal]);
    try {
      expect(codigo(await lista(m, OCTUBRE, m.e.administrador))).toBe("SUCURSAL_FUERA_DE_ALCANCE");
      expect(codigo(await c.consultas.anticiposSinFacturaAplicada(m.e.administrador, {}))).toBe(
        "SUCURSAL_FUERA_DE_ALCANCE",
      );
    } finally {
      c.alcances.delete(persona);
    }
    expect(valorDe(await lista(m, OCTUBRE, m.e.administrador)).filas).toHaveLength(1);
  });

  it("anticipos sin factura aplicada: aparece con su pendiente, baja al aplicarse y desaparece cuando se aplica por completo; pagos de un proveedor lista el pago con sus retenciones", async () => {
    const m = await armarMundo(c);
    const f = await gastoDe(c, m, "10000.00", "12100.00");
    const { imputaciones: _i, ...pedido } = pagoACuenta(m, {
      retenciones: [retencion({ importe: "100.00" })],
    });
    void _i;
    const a = valorDe(await c.casos.registrarAnticipoAProveedor(m.e.gerente, pedido as never));
    const filas = async () =>
      valorDe(
        await c.consultas.anticiposSinFacturaAplicada(m.e.gerente, { proveedorId: m.proveedor }),
      );
    expect((await filas()).map((x) => [x.pagoId, x.orden, x.pendiente])).toEqual([
      [a.pagoId, 1, "1000.00"],
      [a.pagoId, 11, "100.00"],
    ]);
    valorDe(
      await c.casos.aplicarAnticipoAFactura(m.e.gerente, {
        clave: nuevoId(),
        pagoId: a.pagoId,
        comprobanteId: f,
        importe: "400.00",
      }),
    );
    expect((await filas()).map((x) => [x.orden, x.aplicado, x.pendiente])).toEqual([
      [1, "400.00", "600.00"],
      [11, "0.00", "100.00"],
    ]);
    valorDe(
      await c.casos.aplicarAnticipoAFactura(m.e.gerente, {
        clave: nuevoId(),
        pagoId: a.pagoId,
        comprobanteId: f,
        importe: "700.00",
      }),
    );
    expect(await filas()).toEqual([]);
    const pagos = valorDe(
      await c.consultas.pagosDeUnProveedor(m.e.gerente, { proveedorId: m.proveedor }),
    );
    expect(pagos).toHaveLength(1);
    expect(pagos[0]).toMatchObject({
      pagoId: a.pagoId,
      tipo: "ANTICIPO",
      estado: "VIGENTE",
      importe: "1000.00",
    });
    expect(pagos[0]?.retenciones.map((r) => [r.importe, r.estado, r.versionDeLosDatos])).toEqual([
      ["100.00", "VIGENTE", 0],
    ]);
    expect(
      codigo(await c.consultas.pagosDeUnProveedor(m.e.operador, { proveedorId: m.proveedor })),
    ).toBe("SIN_PERMISO");
  });

  it("facturas abiertas del proveedor: por vencimiento, con lo pendiente, solo dentro del alcance; con un pago parcial baja el pendiente; el operador no lee", async () => {
    const m = await armarMundo(c);
    const tarde = await gastoDe(c, m, "1000.00", "1210.00", { vencimientoDePago: "2026-12-20" });
    const temprano = await gastoDe(c, m, "2000.00", "2420.00", { vencimientoDePago: "2026-11-20" });
    const ajena = await gastoDe(c, m, "500.00", "605.00", {
      vencimientoDePago: "2026-11-25",
      imputaciones: [{ sucursalId: m.e.otraSucursal, porcentaje: "100" }],
    });
    const facturas = async (quien = m.e.gerente) =>
      valorDe(await c.consultas.facturasAbiertasDelProveedor(quien, { proveedorId: m.proveedor }));
    expect((await facturas()).map((f) => [f.comprobanteId, f.pendiente])).toEqual([
      [temprano, "2420.00"],
      [ajena, "605.00"],
      [tarde, "1210.00"],
    ]);
    valorDe(
      await c.casos.declararPagoACuenta(
        m.e.gerente,
        pagoACuenta(m, {
          medios: [{ medio: "TRANSFERENCIA", importe: "400.00" }],
          imputaciones: [{ comprobanteId: temprano, importe: "400.00" }],
        }) as never,
      ),
    );
    expect((await facturas())[0]).toMatchObject({
      comprobanteId: temprano,
      total: "2420.00",
      pendiente: "2020.00",
      vencimientoDePago: "2026-11-20",
    });
    // Quien alcanza solo una sucursal no ve la factura de la otra.
    const persona = m.e.administrador.personaId as string;
    c.alcances.set(persona, [m.e.sucursal]);
    try {
      expect((await facturas(m.e.administrador)).map((f) => f.comprobanteId)).toEqual([
        temprano,
        tarde,
      ]);
    } finally {
      c.alcances.delete(persona);
    }
    expect(
      codigo(
        await c.consultas.facturasAbiertasDelProveedor(m.e.operador, { proveedorId: m.proveedor }),
      ),
    ).toBe("SIN_PERMISO");
    expect(
      codigo(await c.consultas.facturasAbiertasDelProveedor(m.e.gerente, { proveedorId: "x" })),
    ).toBe("IDENTIFICADOR_INVALIDO");
  });
});
