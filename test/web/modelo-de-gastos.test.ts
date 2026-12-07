import { describe, expect, it } from "vitest";
import { textosDeNuevaCompra } from "../../apps/web/ui/plantillas/compras/nueva/textos-de-nueva-compra";
import {
  armarLaFichaDelGasto,
  armarLaListaDeGastos,
  periodoParaMostrar,
  textoDelEstadoDelGasto,
  type FichaDeGastoParaLaPantalla,
} from "../../apps/web/ui/plantillas/compras/gastos/modelo-de-gastos";
import { textosDeGastos } from "../../apps/web/ui/plantillas/compras/gastos/textos-de-gastos";

const textos = textosDeGastos();
const ID = "5d5d5d5d-1111-4222-8333-444444444444";
const CENTRO = "9c9c9c9c-1111-4222-8333-444444444444";

describe("el modelo de «Gastos»", () => {
  it("el período se muestra MM/AAAA y sin período es «—»; el estado es «A pagar» o «Anulado»", () => {
    expect(periodoParaMostrar("2026-10-01")).toBe("10/2026");
    expect(periodoParaMostrar(null)).toBe("—");
    expect(textoDelEstadoDelGasto("A_PAGAR", textos)).toBe("A pagar");
    expect(textoDelEstadoDelGasto("ANULADO", textos)).toBe("Anulado");
  });

  it("la lista arma el título, el resto y el enlace de cada fila; sin total (sin costos.ver) no hay importe; sin filas dice «Sin resultados»", () => {
    const armada = armarLaListaDeGastos(
      {
        gastos: [
          {
            comprobanteId: ID,
            proveedor: "Edenor",
            tipo: "FACTURA_B",
            puntoDeVenta: 1,
            numero: 2,
            fechaNegocio: "2026-11-24",
            periodo: null,
            rubros: ["Luz"],
            totalSegunFactura: null,
            estado: "A_PAGAR",
          },
        ],
        siguiente: null,
      },
      textos,
    );
    expect(armada.filas).toEqual([
      {
        id: ID,
        href: `/compras/gastos/${ID}`,
        titulo: "Factura B 00001-00000002 · Edenor",
        segunda: "A pagar · Luz · — · 24/11/2026",
        nombreAccesible: "Factura B 00001-00000002 · Edenor, A pagar · Luz · — · 24/11/2026",
      },
    ]);
    expect(armada.vacio).toBeNull();
    expect(armarLaListaDeGastos({ gastos: [], siguiente: null }, textos).vacio).toBe(
      "Sin resultados",
    );
  });

  it("la ficha rotula la imputación con el nombre de la sucursal, «Sin sucursal» con su etiqueta y una sucursal que no se ve con «—»; sin importes no hay ninguno", () => {
    const ficha: FichaDeGastoParaLaPantalla = {
      comprobanteId: ID,
      proveedor: null,
      tipo: "FACTURA_A",
      puntoDeVenta: 1,
      numero: 2,
      fechaDelComprobante: "2026-10-15",
      fechaDeVencimientoDePago: null,
      periodo: "2026-10-01",
      estado: "A_PAGAR",
      motivoDeAnulacion: null,
      ajusteVigente: 1,
      historial: [
        {
          numero: 0,
          motivo: null,
          registradoPor: null,
          registradoEn: null,
          imputaciones: [{ sucursalId: CENTRO, porcentaje: "100.00" }],
        },
        {
          numero: 1,
          motivo: "El medidor es compartido",
          registradoPor: "ana@hotel.test",
          registradoEn: "2026-12-04T23:30:00.000Z",
          imputaciones: [
            { sucursalId: CENTRO, porcentaje: "50.00" },
            { sucursalId: null, porcentaje: "50.00" },
          ],
        },
      ],
      renglones: [
        { numero: 1, rubro: "Luz", alicuota: "EXENTO", netoDeLinea: "100.00", ivaDeLinea: "0.00" },
        { numero: 2, rubro: "Gas", alicuota: null, netoDeLinea: null, ivaDeLinea: null },
      ],
      imputaciones: [
        { sucursalId: CENTRO, porcentaje: "50.00", importe: "50.00" },
        { sucursalId: ID, porcentaje: "25.00", importe: null },
        { sucursalId: null, porcentaje: "25.00", importe: null },
      ],
      totales: { totalCalculado: "100.00", totalSegunFactura: "100.00" },
    };
    const f = armarLaFichaDelGasto(
      ficha,
      [{ id: CENTRO, nombre: "Casa central" }],
      textos,
      textosDeNuevaCompra(),
    );
    expect(f.titulo).toBe("Factura A 00001-00000002");
    expect(f.proveedor).toBe("—");
    expect(f.fechas).toEqual(["15/10/2026"]);
    expect(f.periodo).toBe("10/2026");
    expect(f.imputaciones.map((i) => [i.sucursal, i.detalle])).toEqual([
      ["Casa central", "50.00 % · $ 50,00"],
      ["—", "25.00 %"],
      ["Sin sucursal (administración central)", "25.00 %"],
    ]);
    // El historial: la original sin encabezado y cada ajuste con quién, cuándo y por qué.
    expect(
      f.historial.map((h) => [h.id, h.encabezado, h.imputaciones.map((i) => i.detalle)]),
    ).toEqual([
      [0, "", ["100.00 %"]],
      [1, "ana@hotel.test · 04/12/2026 · El medidor es compartido", ["50.00 %", "50.00 %"]],
    ]);
    expect(f.motivoDeAnulacion).toBeNull();
    expect(
      armarLaFichaDelGasto(
        { ...ficha, estado: "ANULADO", motivoDeAnulacion: "Se cargó mal" },
        [],
        textos,
        textosDeNuevaCompra(),
      ).motivoDeAnulacion,
    ).toBe("Se cargó mal");
    expect(f.renglones[1]?.detalle).toBe("");
    expect(f.renglones[0]?.detalle).toContain("$ 100,00");
    expect(f.totalSegunFactura).toBe("$ 100,00");
    expect(
      armarLaFichaDelGasto({ ...ficha, totales: null }, [], textos, textosDeNuevaCompra())
        .totalSegunFactura,
    ).toBeNull();
  });
});
