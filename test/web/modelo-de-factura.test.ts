import { describe, expect, it } from "vitest";
import {
  ALICUOTAS_PARA_ELEGIR,
  CLAVE_DE_TEXTO_DE_LA_ALICUOTA,
  CLAVE_DE_TEXTO_DEL_TIPO,
  FACTURA_VACIA,
  TIPOS_DE_FACTURA,
  alicuotaDeLaLinea,
  cantidadDeLaLinea,
  conLinea,
  facturaParaCotizar,
  facturaParaElServidor,
  lineasParaAvisar,
  sinLinea,
  type FacturaEscrita,
} from "../../apps/web/ui/plantillas/compras/nueva/modelo-de-factura";
import {
  renglonNuevo,
  type RenglonCotizado,
  type RenglonEscrito,
} from "../../apps/web/ui/plantillas/compras/nueva/modelo-de-nueva-compra";
import { texto } from "../../src/capacidades/vocabulario/vocabulario";
import {
  ALICUOTAS_DE_COMPRA,
  TIPOS_DE_COMPROBANTE_DE_PROVEEDOR,
} from "../../src/modulos/compras/publico";
import { discriminaIva } from "../../src/modulos/compras/dominio/comprobante";

/**
 * Compras PR 7: el modelo puro de la factura de «Nueva compra». Las listas de la pantalla son subconjuntos de las del dominio (una regla, un lugar); qué se precarga del renglón; cuándo la factura está completa y qué sale al servidor
 * (todo texto, sin importes calculados); y que una A discrimina IVA y una B o C no (coincide con el dominio).
 */
const renglon = (cambios: Partial<RenglonEscrito> = {}): RenglonEscrito => ({
  ...renglonNuevo(1, { productoId: "p1", nombre: "Bife", unidadBase: "GRAMO" }),
  cantidad: "2000",
  precio: "1.5",
  ...cambios,
});
const factura = (cambios: Partial<FacturaEscrita> = {}): FacturaEscrita => ({
  ...FACTURA_VACIA,
  tipo: "FACTURA_A",
  puntoDeVenta: "5",
  numero: "1187",
  fecha: "2026-11-20",
  totalSegunFactura: "3630.00",
  ...cambios,
});
const SIN_COTIZAR = new Map<string, RenglonCotizado>();

describe("las listas de la pantalla son las del dominio", () => {
  it("los tipos son facturas del dominio y cada uno tiene su texto; las alícuotas existen en el dominio y cada una tiene el suyo", () => {
    for (const t of TIPOS_DE_FACTURA) expect(TIPOS_DE_COMPROBANTE_DE_PROVEEDOR).toContain(t);
    expect(TIPOS_DE_FACTURA.map((t) => texto({}, CLAVE_DE_TEXTO_DEL_TIPO[t]))).toEqual([
      "Factura A",
      "Factura B",
      "Factura C",
    ]);
    // Ni una de menos ni una de más: la pantalla ofrece TODAS las alícuotas que el dominio (y la base) aceptan.
    expect([...ALICUOTAS_PARA_ELEGIR].sort()).toEqual([...ALICUOTAS_DE_COMPRA].sort());
    expect(ALICUOTAS_PARA_ELEGIR.map((a) => texto({}, CLAVE_DE_TEXTO_DE_LA_ALICUOTA[a]))).toEqual([
      "21 %",
      "10,5 %",
      "27 %",
      "5 %",
      "2,5 %",
      "0 %",
      "Exento",
      "No gravado",
    ]);
  });

  it("solo una A discrimina IVA, igual que el dominio", () => {
    for (const t of TIPOS_DE_FACTURA) {
      expect(discriminaIva(t)).toBe(t === "FACTURA_A");
    }
  });
});

describe("la factura que sale", () => {
  it("precarga cantidad y precio del renglón (unidad base), con la alícuota inicial en una A; todo texto", () => {
    const f = facturaParaElServidor(factura(), [renglon()], SIN_COTIZAR, false);
    expect(f).toEqual({
      tipo: "FACTURA_A",
      puntoDeVenta: "5",
      numero: "1187",
      fecha: "2026-11-20",
      vencimientoDePago: null,
      periodo: null,
      lineas: [{ renglon: 1, cantidadFacturada: "2000", precioNeto: "1.5", alicuota: "21" }],
      percepciones: [],
      totalSegunFactura: "3630.00",
      cuitDelProveedor: null,
    });
  });

  it("el período sale como el mes (AAAA-MM); vacío es null (el mes de la fecha); no es obligatorio", () => {
    const con = (periodo: string) =>
      facturaParaElServidor(factura({ periodo }), [renglon()], SIN_COTIZAR, false);
    expect(con("2026-12-01")).toMatchObject({ periodo: "2026-12" });
    expect(con("2026-09-17")).toMatchObject({ periodo: "2026-09" });
    expect(con("")).toMatchObject({ periodo: null });
  });

  it("lo que la persona escribe pisa lo precargado; una B o C no manda alícuota", () => {
    let f = factura({
      tipo: "FACTURA_B",
      percepciones: { importes: { PERCEPCION_IVA: "10.50" }, descripcion: "" },
      vencimientoDePago: "2026-12-01",
    });
    f = conLinea(f, 1, { cantidad: "1999", precio: "2", alicuota: "10.5" });
    expect(facturaParaElServidor(f, [renglon()], SIN_COTIZAR, false)).toMatchObject({
      lineas: [{ cantidadFacturada: "1999", precioNeto: "2", alicuota: null }],
      percepciones: [{ tipo: "PERCEPCION_IVA", importe: "10.50" }],
      vencimientoDePago: "2026-12-01",
    });
    expect(
      facturaParaElServidor(
        conLinea(factura(), 1, { alicuota: "10.5" }),
        [renglon()],
        SIN_COTIZAR,
        false,
      ),
    ).toMatchObject({ lineas: [{ alicuota: "10.5" }] });
  });

  it("si se compró en otra unidad, la cantidad es la que el servidor dice que entra al stock y el precio queda vacío (no se convierte en la pantalla)", () => {
    const r = renglon({
      unidadDeCompra: "KILOGRAMO",
      unidadDePrecio: "KILOGRAMO",
      cantidad: "2",
      precio: "1500",
    });
    const cotizados = new Map([
      [
        "p1",
        {
          productoId: "p1",
          cantidadEnStock: "2000.0000",
          importe: "3000.00",
          costoPorUnidadDeStock: "1.500000",
          entraAlStock: true,
        },
      ],
    ]);
    expect(facturaParaElServidor(factura(), [r], cotizados, false)).toBeNull();
    expect(facturaParaCotizar(factura(), [r], cotizados)).toBeNull();
    const conPrecio = conLinea(factura(), 1, { precio: "1.5" });
    expect(facturaParaElServidor(conPrecio, [r], cotizados, false)).toMatchObject({
      lineas: [{ cantidadFacturada: "2000", precioNeto: "1.5" }],
    });
  });

  it("falta algo → no sale: sin tipo, sin total, sin punto de venta, número o fecha, o sin CUIT cuando se pide", () => {
    const r = [renglon()];
    expect(facturaParaElServidor(factura({ tipo: "" }), r, SIN_COTIZAR, false)).toBeNull();
    expect(facturaParaElServidor(factura({ tipo: "FACTURA_Z" }), r, SIN_COTIZAR, false)).toBeNull();
    expect(
      facturaParaElServidor(factura({ totalSegunFactura: "" }), r, SIN_COTIZAR, false),
    ).toBeNull();
    expect(facturaParaElServidor(factura({ puntoDeVenta: "" }), r, SIN_COTIZAR, false)).toBeNull();
    expect(facturaParaElServidor(factura({ numero: "" }), r, SIN_COTIZAR, false)).toBeNull();
    expect(facturaParaElServidor(factura({ fecha: "" }), r, SIN_COTIZAR, false)).toBeNull();
    expect(facturaParaElServidor(factura(), r, SIN_COTIZAR, true)).toBeNull();
    expect(
      facturaParaElServidor(factura({ cuit: "20123456786" }), r, SIN_COTIZAR, true),
    ).toMatchObject({
      cuitDelProveedor: "20123456786",
    });
  });

  it("para cotizar alcanza con tipo, total y las líneas (sin punto de venta ni número); sin renglones no hay nada", () => {
    expect(
      facturaParaCotizar(
        factura({ puntoDeVenta: "", numero: "", fecha: "" }),
        [renglon()],
        SIN_COTIZAR,
      ),
    ).toEqual({
      tipo: "FACTURA_A",
      lineas: [{ cantidadFacturada: "2000", precioNeto: "1.5", alicuota: "21" }],
      percepciones: [],
      totalSegunFactura: "3630.00",
    });
    expect(facturaParaCotizar(factura(), [], SIN_COTIZAR)).toBeNull();
  });
});

describe("el IVA con el que arranca la línea (la ficha del producto)", () => {
  const conFicha = (alicuota: string | null) =>
    renglon({
      ...renglonNuevo(1, { productoId: "p1", nombre: "Agua", unidadBase: "UNIDAD", alicuota }),
      cantidad: "2000",
      precio: "1.5",
    });

  it("con alícuota en la ficha arranca con esa (también «0»), y es la que sale al servidor", () => {
    for (const alicuota of ["21", "10.5", "27", "5", "2.5", "0"]) {
      expect(alicuotaDeLaLinea(factura(), conFicha(alicuota))).toBe(alicuota);
      expect(
        facturaParaElServidor(factura(), [conFicha(alicuota)], SIN_COTIZAR, false),
      ).toMatchObject({ lineas: [{ alicuota }] });
    }
  });

  it("sin ficha, sin alícuota o con una que no se ofrece, arranca en 21", () => {
    for (const r of [renglon(), conFicha(null), conFicha(""), conFicha("13")]) {
      expect(alicuotaDeLaLinea(factura(), r)).toBe("21");
    }
  });

  it("lo que elige la persona gana (manda el comprobante) y la ficha del renglón no cambia", () => {
    const r = conFicha("10.5");
    const f = conLinea(factura(), 1, { alicuota: "27" });
    expect(alicuotaDeLaLinea(f, r)).toBe("27");
    expect(facturaParaElServidor(f, [r], SIN_COTIZAR, false)).toMatchObject({
      lineas: [{ alicuota: "27" }],
    });
    expect(r.alicuotaDeLaFicha).toBe("10.5");
  });

  it("una B o C no manda alícuota aunque la ficha la tenga", () => {
    expect(
      facturaParaElServidor(factura({ tipo: "FACTURA_B" }), [conFicha("10.5")], SIN_COTIZAR, false),
    ).toMatchObject({ lineas: [{ alicuota: null }] });
  });

  it("quitar un renglón borra solo lo escrito de ese renglón y no toca el resto de la factura", () => {
    const f = conLinea(conLinea(factura(), 1, { precio: "9" }), 2, { alicuota: "5" });
    expect(sinLinea(f, 2)).toEqual({ ...f, lineas: { 1: { precio: "9" } } });
    expect(sinLinea(f, 7)).toEqual(f);
    expect(f.lineas[2]).toEqual({ alicuota: "5" });
  });
});

describe("una factura sin empezar", () => {
  it("no trae nada escrito: ni datos del comprobante, ni total, ni un mes de IVA tocado", () => {
    expect(FACTURA_VACIA).toMatchObject({
      tipo: "",
      puntoDeVenta: "",
      numero: "",
      fecha: "",
      vencimientoDePago: "",
      periodo: "",
      periodoTocado: false,
      totalSegunFactura: "",
      cuit: "",
      lineas: {},
    });
  });
});

describe("la cantidad que se precarga cuando se compra por presentación", () => {
  // «3 cajas» de un producto que se guarda en unidades: la unidad de compra es la base, pero la cantidad son cajas.
  const porCajas = renglon({
    unidadBase: "UNIDAD",
    unidadDeCompra: "UNIDAD",
    unidadDePrecio: "UNIDAD",
    cantidad: "3",
    presentacionId: "caja",
    presentaciones: [{ id: "caja", nombre: "Caja x12", cantidad: "12", dePesoVariable: false }],
  });

  it("es lo que entra al stock según el servidor, sin ceros de relleno; nunca la cantidad de cajas", () => {
    const cotizado: RenglonCotizado = {
      productoId: "p1",
      cantidadEnStock: "36.0000",
      importe: "3600.00",
      costoPorUnidadDeStock: "100.000000",
      entraAlStock: true,
    };
    expect(cantidadDeLaLinea(factura(), porCajas, cotizado)).toBe("36");
  });

  it("mientras el servidor no cotizó queda vacía y la factura no está completa", () => {
    expect(cantidadDeLaLinea(factura(), porCajas, undefined)).toBe("");
    expect(facturaParaCotizar(factura(), [porCajas], SIN_COTIZAR)).toBeNull();
  });
});

describe("las líneas para pedir los avisos", () => {
  const completo = renglon();
  const sinPrecio = renglon({ id: 2, productoId: "p2", precio: "" });
  const sinCantidad = renglon({ id: 3, productoId: "p3", cantidad: "" });

  it("salen solo las que tienen cantidad y precio, con el número de su renglón, sin exigir total ni datos del comprobante", () => {
    const f = factura({ totalSegunFactura: "", puntoDeVenta: "", numero: "", fecha: "" });
    expect(lineasParaAvisar(f, [sinPrecio, completo, sinCantidad], SIN_COTIZAR)).toEqual([
      { renglon: 2, cantidadFacturada: "2000", precioNeto: "1.5", alicuota: "21" },
    ]);
  });

  it("sin tipo de factura elegido (o con uno que no existe) no sale ninguna", () => {
    for (const tipo of ["", "FACTURA_Z"]) {
      expect(lineasParaAvisar(factura({ tipo }), [completo], SIN_COTIZAR)).toEqual([]);
    }
  });

  it("con UNA línea incompleta la factura no se cotiza ni sale, aunque las demás estén completas", () => {
    for (const incompleto of [sinPrecio, sinCantidad]) {
      const renglones = [completo, incompleto];
      expect(facturaParaCotizar(factura(), renglones, SIN_COTIZAR)).toBeNull();
      expect(facturaParaElServidor(factura(), renglones, SIN_COTIZAR, false)).toBeNull();
    }
  });
});
