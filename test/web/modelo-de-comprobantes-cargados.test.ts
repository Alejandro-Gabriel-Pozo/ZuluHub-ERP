import { describe, expect, it } from "vitest";
import {
  armarElDetalle,
  armarLasTarjetas,
  direccionDeLaLista,
  leerLaPagina,
  leerLosFiltros,
  nombreDelComprobante,
  numeroImpreso,
  pedidoALaLista,
  type DetalleParaLaPantalla,
  type FilaDeLaListaParaLaPantalla,
  type ListaParaLaPantalla,
} from "../../apps/web/ui/plantillas/ventas-cargadas/modelo-de-comprobantes-cargados";

/**
 * El modelo de vista de la lista y del detalle de los comprobantes cargados (CVC-3b-2): los filtros se leen con lista de permitidos y vuelven a la dirección sin lo que no corresponde; el pedido al servidor nunca
 * lleva la empresa; el nombre y el número se arman con lo de Facturación (y el nombre de los tres tipos nuevos, con el catálogo); el cliente es el nombre, el documento o «Consumidor final»; el anulado dice por cuál se
 * reemplazó o su motivo; el tique y la factura T muestran SOLO el total; la historia nombra a las personas por su correo y no inventa lo que no sabe.
 */
const U1 = "0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b";
const U2 = "7d2e1f00-1111-4222-8333-944455556666";

const fila = (parcial: Partial<FilaDeLaListaParaLaPantalla> = {}): FilaDeLaListaParaLaPantalla => ({
  id: U1,
  tipo: "FACTURA_A",
  letra: "A",
  tratamiento: "CON_DESGLOSE",
  puntoNumero: 3,
  numero: 430,
  fecha: "2026-12-12",
  importe: "217800.00",
  receptorNombre: "Distribuidora Sur S.R.L.",
  receptorDocumento: "CUIT 30712345678",
  sucursalId: U2,
  estado: "REGISTRADO",
  motivoDeAnulacion: null,
  reemplazadaPor: null,
  sobreLaFactura: null,
  sinCobroVinculado: false,
  ...parcial,
});
const lista = (filas: readonly FilaDeLaListaParaLaPantalla[]): ListaParaLaPantalla => ({
  sucursal: { id: U2, nombre: "Centro", activa: true },
  sucursalesParaElegir: [{ id: U2, nombre: "Centro", activa: true }],
  filas,
  siguiente: null,
});

describe("los filtros", () => {
  it("se leen con lista de permitidos: lo que no es una de las formas declaradas es «sin filtro»", () => {
    expect(
      leerLosFiltros({
        sucursal: U2,
        estado: "ANULADO",
        punto: U1,
        desde: "2026-12-01",
        hasta: "2026-12-31",
      }),
    ).toEqual({
      sucursal: U2,
      estado: "ANULADO",
      punto: U1,
      desde: "2026-12-01",
      hasta: "2026-12-31",
    });
    expect(
      leerLosFiltros({
        sucursal: "todas",
        estado: "PENDIENTE",
        punto: "x",
        desde: "01/12/2026",
        hasta: ["2026-12-31", "otro"],
        empresa: U1,
      }),
    ).toEqual({ sucursal: "", estado: "", punto: "", desde: "", hasta: "2026-12-31" });
    expect(leerLosFiltros({})).toEqual({
      sucursal: "",
      estado: "",
      punto: "",
      desde: "",
      hasta: "",
    });
  });

  it("la dirección lleva solo lo que se aparta del «sin filtro» y la página que sigue; sin nada es la lista tal cual", () => {
    const sin = leerLosFiltros({});
    expect(direccionDeLaLista(sin, null)).toBe("/ventas-cargadas");
    expect(direccionDeLaLista({ ...sin, estado: "CARGADO", desde: "2026-12-01" }, U1)).toBe(
      `/ventas-cargadas?estado=CARGADO&desde=2026-12-01&despues=${U1}`,
    );
    expect(leerLaPagina({ despues: U1 })).toBe(U1);
    expect(leerLaPagina({ despues: "mal" })).toBeNull();
  });

  it("el pedido al servidor solo trae filtros, la sucursal de la dirección o la del dispositivo, y nunca la empresa", () => {
    const sin = leerLosFiltros({});
    expect(pedidoALaLista(sin, null, null)).toEqual({});
    expect(pedidoALaLista(sin, null, U2)).toEqual({ sucursalElegida: U2 });
    expect(pedidoALaLista({ ...sin, sucursal: U1 }, null, U2)).toEqual({ sucursalElegida: U1 });
    expect(
      pedidoALaLista({ ...sin, estado: "ANULADO", punto: U1, hasta: "2026-12-31" }, U2, null),
    ).toEqual({
      estado: "ANULADO",
      puntoDeVentaExternoId: U1,
      hasta: "2026-12-31",
      despuesDe: U2,
    });
  });
});

describe("el nombre del comprobante", () => {
  it("los nueve tipos de siempre salen con el nombre de Facturación y el número en cinco y ocho dígitos", () => {
    expect(numeroImpreso(3, 430)).toBe("00003-00000430");
    expect(nombreDelComprobante("FACTURA_A", 3, 430)).toBe("Factura A 00003-00000430");
    expect(nombreDelComprobante("NOTA_CREDITO_B", 3, 12)).toBe("Nota de crédito B 00003-00000012");
    expect(nombreDelComprobante("NOTA_DEBITO_A", 3, 1)).toBe("Nota de débito A 00003-00000001");
  });

  it("los tres tipos nuevos salen con el nombre del catálogo (DEC-CVC-039); uno que no se conoce, con su propio código", () => {
    expect(nombreDelComprobante("TIQUE_FACTURA_A", 3, 1)).toBe("Tique factura A 00003-00000001");
    expect(nombreDelComprobante("TIQUE", 3, 1)).toBe("Tique 00003-00000001");
    expect(nombreDelComprobante("FACTURA_T", 3, 1)).toBe("Factura T 00003-00000001");
    expect(nombreDelComprobante("OTRO_TIPO", 3, 1)).toBe("OTRO_TIPO 00003-00000001");
  });
});

describe("las tarjetas", () => {
  it("fecha, cliente y sucursal; el importe con su signo; el cliente es el nombre, el documento o «Consumidor final»", () => {
    const [a, b, c, d] = armarLasTarjetas(
      lista([
        fila(),
        fila({ id: U2, receptorNombre: null }),
        fila({ id: "c", receptorNombre: null, receptorDocumento: null }),
        fila({ id: "d", tipo: "NOTA_CREDITO_A", importe: "-21780.00" }),
      ]),
    );
    expect(a).toMatchObject({
      titulo: "Factura A 00003-00000430",
      importe: "$ 217.800,00",
      linea: "12/12/2026 · Distribuidora Sur S.R.L. · Centro",
      estado: "Cargado",
      anulada: false,
      href: `/ventas-cargadas/${U1}`,
    });
    expect(b?.linea).toBe("12/12/2026 · CUIT 30712345678 · Centro");
    expect(c?.linea).toBe("12/12/2026 · Consumidor final · Centro");
    expect(d?.importe).toBe("-$ 21.780,00");
  });

  it("el anulado dice por cuál se reemplazó o su motivo; la nota, sobre qué factura está; lo pendiente no lleva marca", () => {
    const [reemplazada, conMotivo, nota, pendiente] = armarLasTarjetas(
      lista([
        fila({
          estado: "ANULADO",
          reemplazadaPor: { id: U2, tipo: "FACTURA_A", puntoNumero: 3, numero: 430 },
        }),
        fila({ id: "m", estado: "ANULADO", motivoDeAnulacion: "Error de carga" }),
        fila({
          id: "n",
          tipo: "NOTA_CREDITO_A",
          sobreLaFactura: { id: U1, tipo: "FACTURA_A", puntoNumero: 3, numero: 430 },
        }),
        fila({ id: "p", estado: "PENDIENTE_DE_COMPLETAR" }),
      ]),
    );
    expect(reemplazada).toMatchObject({
      estado: "Anulado",
      anulada: true,
      anulacion: "Reemplazada por la 00003-00000430",
    });
    expect(conMotivo).toMatchObject({ estado: "Anulado", anulacion: "Error de carga" });
    expect(nota?.sobre).toBe("Sobre la factura 00003-00000430");
    expect(pendiente?.estado).toBeNull();
  });
});

const detalle = (parcial: Partial<DetalleParaLaPantalla> = {}): DetalleParaLaPantalla =>
  ({
    ...fila(),
    clase: "FACTURA",
    fechaDeServicioDesde: null,
    fechaDeServicioHasta: null,
    fechaDeVencimientoDePago: null,
    netoGravado: "180000.00",
    noGravado: null,
    exento: null,
    iva: "37800.00",
    moneda: "ARS",
    medioDePago: { tipo: "EFECTIVO", nombre: null },
    aCuenta: false,
    referencia: null,
    cae: null,
    caeVencimiento: null,
    lineas: [
      { numero: 1, concepto: "Alojamiento", alicuota: "21", neto: "180000.00", iva: "37800.00" },
    ],
    notas: [
      {
        id: U2,
        tipo: "NOTA_CREDITO_A",
        puntoNumero: 3,
        numero: 12,
        fecha: "2026-12-13",
        importe: "-21780.00",
        estado: "REGISTRADO",
      },
    ],
    registradoPor: "ana@ejemplo.com",
    registradoEn: "2026-12-12T14:02:00.000Z",
    cobrosVinculados: [],
    enCuentaCorriente: false,
    sinCobroVinculado: false,
    completadoPor: null,
    completadoEn: null,
    anuladoPor: null,
    anuladoEn: null,
    reemplazaA: null,
    ...parcial,
  }) as DetalleParaLaPantalla;
const ALICUOTAS = { "21": "21 %", "10.5": "10,5 %" };

describe("el detalle", () => {
  it("fecha, cliente, sucursal, total y medio de pago; conceptos con su importe y alícuota; notas y la historia con el correo y la hora de Argentina", () => {
    const d = armarElDetalle(detalle(), "Centro", ALICUOTAS);
    expect(d.titulo).toBe("Factura A 00003-00000430");
    expect(d.filas).toEqual([
      { rotulo: "Fecha", valor: "12/12/2026" },
      { rotulo: "Cliente", valor: "Distribuidora Sur S.R.L." },
      { rotulo: "Sucursal", valor: "Centro" },
      { rotulo: "Total", valor: "$ 217.800,00" },
      { rotulo: "Neto gravado", valor: "$ 180.000,00" },
      { rotulo: "IVA", valor: "$ 37.800,00" },
      { rotulo: "Medio de pago", valor: "Efectivo" },
    ]);
    expect(d.conceptos).toEqual([
      { nombre: "Alojamiento", alicuota: "21 %", importe: "$ 180.000,00" },
    ]);
    expect(d.notas).toEqual([
      {
        id: U2,
        href: `/ventas-cargadas/${U2}`,
        titulo: "Nota de crédito A 00003-00000012",
        importe: "-$ 21.780,00",
        vigente: true,
      },
    ]);
    expect(d.historia).toEqual(["Registrado por ana@ejemplo.com · 12/12/2026 11:02"]);
  });

  it("una nota anulada no cuenta como vigente", () => {
    const base = detalle();
    const d = armarElDetalle(
      { ...base, notas: base.notas.map((n) => ({ ...n, estado: "ANULADO" })) },
      "Centro",
      ALICUOTAS,
    );
    expect(d.notas.map((n) => n.vigente)).toEqual([false]);
  });

  it("la corrección cuenta «Reemplaza a la…» y «Corregido por … · Motivo: …»; sin poder mostrar al corrector, solo lo primero", () => {
    const reemplazo = {
      id: U2,
      tipo: "FACTURA_A",
      puntoNumero: 3,
      numero: 429,
      motivo: "El número del papel es el 430",
      corregidoPor: "gerente@ejemplo.com",
      corregidoEn: "2026-12-12T15:10:00.000Z",
    };
    expect(
      armarElDetalle(detalle({ reemplazaA: reemplazo }), "Centro", ALICUOTAS).historia,
    ).toEqual([
      "Registrado por ana@ejemplo.com · 12/12/2026 11:02",
      "Reemplaza a la 00003-00000429",
      "Corregido por gerente@ejemplo.com · 12/12/2026 12:10 · Motivo: El número del papel es el 430",
    ]);
    expect(
      armarElDetalle(
        detalle({ registradoPor: null, reemplazaA: { ...reemplazo, corregidoPor: null } }),
        "Centro",
        ALICUOTAS,
      ).historia,
    ).toEqual(["Reemplaza a la 00003-00000429"]);
  });

  it("el tique y la factura T muestran SOLO el total: sin conceptos aunque el comprobante los traiga", () => {
    for (const tipo of ["TIQUE_FACTURA_A", "TIQUE", "FACTURA_T"]) {
      const d = armarElDetalle(detalle({ tipo, tratamiento: "SOLO_TOTAL" }), "Centro", ALICUOTAS);
      expect(d.conceptos, tipo).toBeNull();
      expect(d.filas.map((f) => f.rotulo)).toContain("Total");
    }
  });

  it("sin sucursal que nombrar no se dibuja la fila; sin medio de pago tampoco", () => {
    const d = armarElDetalle(detalle({ medioDePago: null }), null, ALICUOTAS);
    expect(d.filas.map((f) => f.rotulo)).toEqual([
      "Fecha",
      "Cliente",
      "Total",
      "Neto gravado",
      "IVA",
    ]);
  });

  it("muestra IVA, no gravado, exento y CAE tal como se cargaron, con los rótulos que ya existen", () => {
    const d = armarElDetalle(
      detalle({ noGravado: "0.00", exento: "1500.50", cae: "70123456789012", medioDePago: null }),
      null,
      ALICUOTAS,
    );
    expect(d.filas).toEqual([
      { rotulo: "Fecha", valor: "12/12/2026" },
      { rotulo: "Cliente", valor: "Distribuidora Sur S.R.L." },
      { rotulo: "Total", valor: "$ 217.800,00" },
      { rotulo: "Neto gravado", valor: "$ 180.000,00" },
      { rotulo: "IVA", valor: "$ 37.800,00" },
      { rotulo: "No gravado", valor: "$ 0,00" },
      { rotulo: "Exento", valor: "$ 1.500,50" },
      { rotulo: "CAE", valor: "70123456789012" },
    ]);
  });

  it("el pendiente de completar (sin desglose) y el tique o la T (solo total) no muestran IVA, no gravado ni exento; el CAE sí si lo hay", () => {
    const pendiente = armarElDetalle(
      detalle({ netoGravado: null, iva: null, noGravado: null, exento: null, medioDePago: null }),
      null,
      ALICUOTAS,
    );
    expect(pendiente.filas.map((f) => f.rotulo)).toEqual(["Fecha", "Cliente", "Total"]);
    const t = armarElDetalle(
      detalle({
        tipo: "FACTURA_T",
        tratamiento: "SOLO_TOTAL",
        cae: "70123456789012",
        noGravado: "5.00",
        exento: "6.00",
      }),
      "Centro",
      ALICUOTAS,
    );
    expect(t.filas.map((f) => f.rotulo)).toEqual([
      "Fecha",
      "Cliente",
      "Sucursal",
      "Total",
      "CAE",
      "Medio de pago",
    ]);
  });
});
