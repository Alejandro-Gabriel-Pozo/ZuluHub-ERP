import { describe, expect, it } from "vitest";
import {
  entradaDeCotizarCompra,
  entradaDeCotizarFactura,
  entradaDeProductosParaComprar,
  entradaDeRegistrarCompra,
  motivoDeLaDiferencia,
} from "./entradas-de-comprar";

describe("entradaDeProductosParaComprar", () => {
  it.each([undefined, {}, { texto: "" }, { texto: "   " }])(
    "sin texto (%j) es «sin filtro»",
    (crudo) => {
      expect(entradaDeProductosParaComprar(crudo)).toEqual({
        ok: true,
        valor: { ninguno: false, texto: undefined },
      });
    },
  );

  it("un texto válido pasa tal cual", () => {
    expect(entradaDeProductosParaComprar({ texto: "Harina 000" })).toEqual({
      ok: true,
      valor: { ninguno: false, texto: "Harina 000" },
    });
  });

  it.each(["a\u0000b", "<b>", "a​b", "x".repeat(121), "+uno"])(
    "un texto que la búsqueda no permite (%j) es «nada puede coincidir», no una búsqueda ancha",
    (texto) => {
      expect(entradaDeProductosParaComprar({ texto })).toEqual({
        ok: true,
        valor: { ninguno: true },
      });
    },
  );

  it.each([{ texto: 5 }, { texto: "x".repeat(1001) }, "texto"])(
    "un pedido sin la forma pedida (%j) es un dato inválido",
    (crudo) => {
      expect(entradaDeProductosParaComprar(crudo)).toMatchObject({ ok: false });
    },
  );

  it("ignora lo que el navegador mande de más (empresa, tope, clase)", () => {
    expect(
      entradaDeProductosParaComprar({
        texto: "sal",
        empresaId: "otra",
        limite: 9999,
        clase: "VENDIBLE",
      }),
    ).toEqual({ ok: true, valor: { ninguno: false, texto: "sal" } });
  });
});

describe("entradaDeCotizarCompra", () => {
  const ID = "0b0b0b0b-1111-4222-8333-444444444444";
  const renglon = {
    productoId: ID,
    unidadDeCompraId: "KILOGRAMO",
    cantidad: "2.5",
    precioPor: "UNIDAD",
    unidadDePrecioId: "KILOGRAMO",
    precio: "1234.5678",
  };

  it("toma solo los campos declarados, con cantidades y precio como texto, y la presentación elegida", () => {
    expect(
      entradaDeCotizarCompra({
        renglones: [{ ...renglon, presentacionId: ID, empresaId: "otra", importe: "1" }],
        sucursalId: ID,
      }),
    ).toEqual({
      ok: true,
      valor: {
        renglones: [
          {
            productoId: ID,
            presentacionId: ID,
            unidadDeCompraId: "KILOGRAMO",
            cantidad: "2.5",
            pesoReal: null,
            precioPor: "UNIDAD",
            unidadDePrecioId: "KILOGRAMO",
            precio: "1234.5678",
          },
        ],
      },
    });
  });

  it("la presentación ausente o nula es «por unidad» (null); el peso real viaja como texto", () => {
    const sin = entradaDeCotizarCompra({ renglones: [renglon] });
    expect(sin).toMatchObject({ ok: true, valor: { renglones: [{ presentacionId: null }] } });
    const nula = entradaDeCotizarCompra({
      renglones: [{ ...renglon, presentacionId: null, pesoReal: "8.5" }],
    });
    expect(nula).toMatchObject({
      ok: true,
      valor: { renglones: [{ presentacionId: null, pesoReal: "8.5" }] },
    });
  });

  it.each([
    ["no es un identificador", "no-es-un-id"],
    ["es un número", 12],
    ["es vacía", ""],
  ])("una presentación que %s se rechaza", (_caso, presentacionId) => {
    expect(entradaDeCotizarCompra({ renglones: [{ ...renglon, presentacionId }] })).toMatchObject({
      ok: false,
    });
  });

  it("un precio ausente o nulo es «sin precio» (null), nunca cero", () => {
    const sin = entradaDeCotizarCompra({ renglones: [{ ...renglon, precio: null }] });
    expect(sin).toMatchObject({ ok: true, valor: { renglones: [{ precio: null }] } });
    const ausente = entradaDeCotizarCompra({
      renglones: [
        { productoId: ID, unidadDeCompraId: "KILOGRAMO", cantidad: "1", precioPor: "UNIDAD" },
      ],
    });
    expect(ausente).toMatchObject({ ok: true, valor: { renglones: [{ precio: null }] } });
  });

  it.each([
    ["number en la cantidad", { ...renglon, cantidad: 2.5 }],
    ["number en el precio", { ...renglon, precio: 10 }],
    ["producto que no es uuid", { ...renglon, productoId: "x" }],
    ["unidad inventada", { ...renglon, unidadDeCompraId: "PALADA" }],
    ["precioPor inventado", { ...renglon, precioPor: "BULTO" }],
    ["decimal enorme", { ...renglon, cantidad: "1".repeat(41) }],
  ])("%s es un dato inválido", (_n, r) => {
    expect(entradaDeCotizarCompra({ renglones: [r] })).toMatchObject({ ok: false });
  });

  it.each([undefined, {}, { renglones: [] }, { renglones: "x" }])(
    "sin renglones (%j) es un dato inválido",
    (crudo) => {
      expect(entradaDeCotizarCompra(crudo)).toMatchObject({ ok: false });
    },
  );
});

describe("entradaDeRegistrarCompra", () => {
  const ID = "0b0b0b0b-1111-4222-8333-444444444444";
  const CLAVE = "5a5a5a5a-1111-4222-8333-444444444444";
  const renglon = {
    productoId: ID,
    unidadDeCompraId: "KILOGRAMO",
    cantidad: "2.5",
    precioPor: "UNIDAD",
    unidadDePrecioId: "KILOGRAMO",
    precio: "1234.50",
  };
  const pedido = { clave: CLAVE, proveedorId: ID, renglones: [renglon] };

  it("toma la clave, el proveedor y los renglones, y no inventa remito, depósito ni factura", () => {
    expect(entradaDeRegistrarCompra(pedido)).toEqual({
      ok: true,
      valor: {
        clave: CLAVE,
        proveedorId: ID,
        depositoId: null,
        remito: null,
        renglones: [{ ...renglon, presentacionId: null, pesoReal: null }],
        factura: null,
      },
    });
  });

  it("un remito todo en blanco es «sin remito»", () => {
    expect(
      entradaDeRegistrarCompra({ ...pedido, remito: { puntoDeVenta: "", numero: " ", fecha: "" } }),
    ).toMatchObject({ ok: true, valor: { remito: null } });
  });

  it("un remito completo llega con el punto de venta y el número como enteros", () => {
    expect(
      entradaDeRegistrarCompra({
        ...pedido,
        remito: { puntoDeVenta: "2", numero: "7842", fecha: "2026-11-05" },
      }),
    ).toMatchObject({
      ok: true,
      valor: { remito: { puntoDeVenta: 2, numero: 7842, fecha: "2026-11-05" } },
    });
  });

  it.each([
    { puntoDeVenta: "2", numero: "", fecha: "" },
    { puntoDeVenta: "", numero: "7842", fecha: "2026-11-05" },
    { puntoDeVenta: "2x", numero: "7842", fecha: "2026-11-05" },
    { puntoDeVenta: "-2", numero: "7842", fecha: "2026-11-05" },
    { puntoDeVenta: "2", numero: "1e3", fecha: "2026-11-05" },
  ])(
    "un remito a medio llenar o mal escrito (%j) se rechaza: no se guarda la compra sin él",
    (remito) => {
      expect(entradaDeRegistrarCompra({ ...pedido, remito })).toMatchObject({ ok: false });
    },
  );

  it.each([
    { ...pedido, clave: "no-es-un-uuid" },
    { ...pedido, proveedorId: "no-es-un-uuid" },
    { ...pedido, depositoId: "no-es-un-uuid" },
    { ...pedido, renglones: [] },
    { clave: CLAVE, proveedorId: ID },
    { ...pedido, renglones: [{ ...renglon, cantidad: 2.5 }] },
    { ...pedido, renglones: [{ ...renglon, precio: 1234.5 }] },
    { ...pedido, renglones: [{ ...renglon, precioPor: "CAJA" }] },
    { ...pedido, renglones: [{ ...renglon, unidadDeCompraId: "PARSEC" }] },
  ])("un pedido sin la forma pedida (%j) es un dato inválido", (crudo) => {
    expect(entradaDeRegistrarCompra(crudo)).toMatchObject({ ok: false });
  });

  it("ignora lo que el navegador mande de más: la empresa, la persona y la sucursal las pone el servidor", () => {
    const r = entradaDeRegistrarCompra({
      ...pedido,
      empresaId: "otra",
      personaId: "otra",
      sucursalId: ID,
      hechoEn: "2020-01-01T00:00:00Z",
      pago: { medio: "EFECTIVO" },
    });
    expect(r).toMatchObject({ ok: true });
    if (r.ok) {
      expect(Object.keys(r.valor).sort()).toEqual([
        "clave",
        "depositoId",
        "factura",
        "proveedorId",
        "remito",
        "renglones",
      ]);
      expect(r.valor.factura).toBeNull();
    }
  });
});

describe("entradaDeRegistrarCompra: la factura («Con factura», Compras PR 7)", () => {
  const ID = "0b0b0b0b-1111-4222-8333-444444444444";
  const factura = {
    tipo: "FACTURA_A",
    puntoDeVenta: "5",
    numero: "1187",
    fecha: "2026-10-31",
    vencimientoDePago: "",
    lineas: [{ renglon: 1, cantidadFacturada: "2000", precioNeto: "1.5", alicuota: "21" }],
    percepciones: [],
    totalSegunFactura: "3630.00",
    cuitDelProveedor: "",
    condicionIva: "",
  };
  const pedido = (extra: Record<string, unknown> = {}) => ({
    clave: ID,
    proveedorId: ID,
    renglones: [
      {
        productoId: ID,
        unidadDeCompraId: "KILOGRAMO",
        cantidad: "2",
        precioPor: "UNIDAD",
        unidadDePrecioId: "KILOGRAMO",
        precio: "1000",
      },
    ],
    ...extra,
  });

  it("el motivo de la diferencia (COM-02b) llega como texto de 1 a 500 caracteres; ausente, null o ausente es «no hay»; vacío, solo espacios, sin letra, de más de 500, de varias líneas o que no es un texto se rechaza", () => {
    const con = (motivoDeLaDiferencia: unknown) =>
      entradaDeRegistrarCompra(pedido({ factura: { ...factura, motivoDeLaDiferencia } }));
    const bueno = con("El proveedor redondeó el total a mano");
    expect(bueno.ok && bueno.valor.factura?.motivoDeLaDiferencia).toBe(
      "El proveedor redondeó el total a mano",
    );
    expect(con("x".repeat(500)).ok).toBe(true);
    for (const sinMotivo of [undefined, null]) {
      const r = con(sinMotivo);
      expect(r.ok && r.valor.factura?.motivoDeLaDiferencia).toBeNull();
    }
    for (const malo of ["", "   ", "x".repeat(501), "1234", "primera\nsegunda", 12, true, {}])
      expect(con(malo).ok, JSON.stringify(malo)).toBe(false);
  });

  it("toma la factura campo por campo: punto de venta y número como enteros, importes y cantidades como TEXTO, y los opcionales en blanco son «no hay»", () => {
    const r = entradaDeRegistrarCompra(pedido({ factura }));
    expect(r).toMatchObject({ ok: true });
    if (!r.ok) return;
    expect(r.valor.factura).toEqual({
      tipo: "FACTURA_A",
      puntoDeVenta: 5,
      numero: 1187,
      fecha: "2026-10-31",
      vencimientoDePago: null,
      periodo: null,
      lineas: [{ renglon: 1, cantidadFacturada: "2000", precioNeto: "1.5", alicuota: "21" }],
      percepciones: [],
      totalSegunFactura: "3630.00",
      cuitDelProveedor: null,
      condicionIva: null,
      motivoDeLaDiferencia: null,
    });
  });

  it("el período (PERIODO-1) pasa tal cual como texto «AAAA-MM»; en blanco, null o ausente es «no hay»; lo que no es un texto se rechaza", () => {
    const con = (periodo: unknown) =>
      entradaDeRegistrarCompra(pedido({ factura: { ...factura, periodo } }));
    const r = con("2026-12");
    expect(r.ok && r.valor.factura?.periodo).toBe("2026-12");
    for (const vacio of ["", "  ", null]) {
      const v = con(vacio);
      expect(v.ok && v.valor.factura?.periodo).toBeNull();
    }
    const sin = entradaDeRegistrarCompra(pedido({ factura }));
    expect(sin.ok && sin.valor.factura?.periodo).toBeNull();
    expect(con(202612).ok).toBe(false);
    expect(con({}).ok).toBe(false);
  });

  it("una línea sin alícuota (comprobante B o C) llega con alícuota nula; el CUIT y la condición de la primera factura llegan tal cual", () => {
    const r = entradaDeRegistrarCompra(
      pedido({
        factura: {
          ...factura,
          tipo: "FACTURA_C",
          lineas: [{ renglon: 1, cantidadFacturada: "2000", precioNeto: "1.5" }],
          cuitDelProveedor: "20123456786",
          condicionIva: "MONOTRIBUTO",
          percepciones: [{ tipo: "PERCEPCION_IVA", importe: "10.50" }],
          vencimientoDePago: "2026-11-30",
        },
      }),
    );
    expect(r).toMatchObject({ ok: true });
    if (!r.ok) return;
    expect(r.valor.factura).toMatchObject({
      lineas: [{ alicuota: null }],
      cuitDelProveedor: "20123456786",
      condicionIva: "MONOTRIBUTO",
      percepciones: [{ tipo: "PERCEPCION_IVA", importe: "10.50", descripcion: null }],
      vencimientoDePago: "2026-11-30",
    });
  });

  it.each([
    ["un campo de más (pago)", { pago: { medio: "TRANSFERENCIA" } }],
    ["el total calculado", { totalCalculado: "3630.00" }],
    ["la empresa", { empresaId: ID }],
    ["una moneda", { moneda: "USD" }],
    ["un tipo que no es de la lista", { tipo: "FACTURA_Z" }],
    [
      "una alícuota que no es de la lista",
      { lineas: [{ renglon: 1, cantidadFacturada: "1", precioNeto: "1", alicuota: "99" }] },
    ],
    [
      "una línea con un campo de más",
      { lineas: [{ renglon: 1, cantidadFacturada: "1", precioNeto: "1", importe: "5" }] },
    ],
    ["un punto de venta decimal", { puntoDeVenta: "5.5" }],
    ["un número negativo", { numero: "-1" }],
    ["un total que es número", { totalSegunFactura: 3630 }],
    ["una factura sin líneas", { lineas: [] }],
  ])("rechaza %s", (_nombre, cambios) => {
    expect(entradaDeRegistrarCompra(pedido({ factura: { ...factura, ...cambios } })).ok).toBe(
      false,
    );
  });

  it("sin factura (o con factura nula) es «sin factura»", () => {
    for (const extra of [{}, { factura: null }]) {
      const r = entradaDeRegistrarCompra(pedido(extra));
      expect(r).toMatchObject({ ok: true });
      if (r.ok) expect(r.valor.factura).toBeNull();
    }
  });
});

describe("entradaDeCotizarCompra y entradaDeRegistrarCompra: más casos de la forma", () => {
  const ID = "0b0b0b0b-1111-4222-8333-444444444444";
  const renglon = {
    productoId: ID,
    unidadDeCompraId: "KILOGRAMO",
    cantidad: "2",
    precioPor: "PRESENTACION",
    unidadDePrecioId: "KILOGRAMO",
    precio: "1000",
  };

  it("el precio por presentación es válido (las dos formas de pagar el precio)", () => {
    expect(entradaDeCotizarCompra({ renglones: [renglon] })).toMatchObject({
      ok: true,
      valor: { renglones: [{ precioPor: "PRESENTACION" }] },
    });
  });

  it("varios renglones llegan todos, en el mismo orden; sin renglones es inválido", () => {
    const otro = { ...renglon, cantidad: "7", precioPor: "UNIDAD" };
    const r = entradaDeRegistrarCompra({
      clave: ID,
      proveedorId: ID,
      renglones: [renglon, otro],
    });
    expect(r).toMatchObject({ ok: true });
    expect(r.ok && r.valor.renglones.map((x) => x.cantidad)).toEqual(["2", "7"]);
    expect(entradaDeCotizarCompra({ renglones: [] })).toMatchObject({ ok: false });
  });

  it("un remito nulo es «sin remito» (no se lee como un remito a medio llenar)", () => {
    expect(
      entradaDeRegistrarCompra({ clave: ID, proveedorId: ID, renglones: [renglon], remito: null }),
    ).toMatchObject({ ok: true, valor: { remito: null } });
  });
});

describe("entradaDeCotizarFactura", () => {
  const linea = { cantidadFacturada: "2000", precioNeto: "1.5", alicuota: "21" };
  const cotizar = {
    tipo: "FACTURA_A",
    lineas: [linea],
    percepciones: [{ tipo: "PERCEPCION_IVA", importe: "12.50" }],
    totalSegunFactura: "3630.00",
  };

  it("toma solo lo que entra en la cuenta, todo como texto", () => {
    expect(entradaDeCotizarFactura(cotizar)).toStrictEqual({
      ok: true,
      valor: {
        tipo: "FACTURA_A",
        lineas: [{ cantidadFacturada: "2000", precioNeto: "1.5", alicuota: "21" }],
        percepciones: [{ tipo: "PERCEPCION_IVA", importe: "12.50", descripcion: null }],
        totalSegunFactura: "3630.00",
      },
    });
  });

  it("una línea sin alícuota (B o C) o con alícuota nula es null; percepciones ausentes, nulas o vacías son «no hay»", () => {
    for (const percepciones of [undefined, null, []]) {
      const r = entradaDeCotizarFactura({
        ...cotizar,
        lineas: [
          { cantidadFacturada: "1", precioNeto: "2" },
          { ...linea, alicuota: null },
        ],
        percepciones,
      });
      expect(r).toStrictEqual({
        ok: true,
        valor: {
          tipo: "FACTURA_A",
          lineas: [
            { cantidadFacturada: "1", precioNeto: "2", alicuota: null },
            { cantidadFacturada: "2000", precioNeto: "1.5", alicuota: null },
          ],
          percepciones: [],
          totalSegunFactura: "3630.00",
        },
      });
    }
  });

  it("varias líneas llegan todas; sin líneas es inválido", () => {
    const r = entradaDeCotizarFactura({ ...cotizar, lineas: [linea, linea, linea] });
    expect(r.ok && r.valor.lineas).toHaveLength(3);
    expect(entradaDeCotizarFactura({ ...cotizar, lineas: [] })).toMatchObject({ ok: false });
  });

  it("las percepciones son una lista cerrada: un texto suelto, un tipo ajeno o «sin clasificar», un campo de más o más de seis se rechazan", () => {
    const con = (percepciones: unknown) => entradaDeCotizarFactura({ ...cotizar, percepciones });
    for (const mala of [
      "12.50",
      12.5,
      [{ tipo: "PERCEPCION_SIN_CLASIFICAR", importe: "1" }],
      [{ tipo: "OTRA", importe: "1" }],
      [{ tipo: "PERCEPCION_IVA", importe: 1 }],
      [{ tipo: "PERCEPCION_IVA", importe: "1", base: "5" }],
      Array.from({ length: 7 }, () => ({ tipo: "PERCEPCION_IVA", importe: "1" })),
    ]) {
      expect(con(mala), JSON.stringify(mala)).toMatchObject({ ok: false });
    }
  });

  it("la descripción en blanco de «otro tributo» es «no hay»; con texto pasa tal cual", () => {
    const r = entradaDeCotizarFactura({
      ...cotizar,
      percepciones: [
        { tipo: "OTRO_TRIBUTO", importe: "1", descripcion: "  " },
        { tipo: "IMPUESTO_INTERNO", importe: "2", descripcion: "Tasa" },
      ],
    });
    expect(r.ok && r.valor.percepciones).toEqual([
      { tipo: "OTRO_TRIBUTO", importe: "1", descripcion: null },
      { tipo: "IMPUESTO_INTERNO", importe: "2", descripcion: "Tasa" },
    ]);
  });

  it("no acepta campos de más: ni el renglón de la factura, ni un pago, ni lo que el navegador invente", () => {
    expect(
      entradaDeCotizarFactura({ ...cotizar, lineas: [{ ...linea, renglon: 1 }] }),
    ).toMatchObject({ ok: false });
    expect(entradaDeCotizarFactura({ ...cotizar, pago: { medio: "QR" } })).toMatchObject({
      ok: false,
    });
    expect(entradaDeCotizarFactura({ ...cotizar, tipo: "OTRA" })).toMatchObject({ ok: false });
    expect(entradaDeCotizarFactura({})).toMatchObject({ ok: false });
  });
});

describe("motivoDeLaDiferencia", () => {
  it("un motivo que no vale se rechaza con su mensaje", () => {
    const leidoMal = motivoDeLaDiferencia.safeParse("   ");
    expect(leidoMal.error?.issues.map((i) => i.message)).toEqual([
      "motivo de la diferencia inválido",
    ]);
  });
});

describe("la factura con IVA impreso, en dólares y con lo confirmado", () => {
  const ID = "0b0b0b0b-1111-4222-8333-444444444444";
  const factura = {
    tipo: "FACTURA_A",
    puntoDeVenta: "5",
    numero: "1187",
    fecha: "2026-10-31",
    lineas: [{ renglon: 1, cantidadFacturada: "1", precioNeto: "100", alicuota: "21" }],
    percepciones: [],
    totalSegunFactura: "121.00",
  };
  const leida = (extra: Record<string, unknown>) => {
    const r = entradaDeRegistrarCompra({
      clave: ID,
      proveedorId: ID,
      renglones: [
        {
          productoId: ID,
          unidadDeCompraId: "KILOGRAMO",
          cantidad: "1",
          precioPor: "UNIDAD",
          unidadDePrecioId: "KILOGRAMO",
          precio: "100",
        },
      ],
      factura: { ...factura, ...extra },
    });
    return r.ok ? r.valor.factura : "rechazada";
  };
  const SIN_NADA = {
    tipo: "FACTURA_A",
    puntoDeVenta: 5,
    numero: 1187,
    fecha: "2026-10-31",
    vencimientoDePago: null,
    periodo: null,
    lineas: [{ renglon: 1, cantidadFacturada: "1", precioNeto: "100", alicuota: "21" }],
    percepciones: [],
    totalSegunFactura: "121.00",
    cuitDelProveedor: null,
    condicionIva: null,
    motivoDeLaDiferencia: null,
  };
  const impreso = { alicuota: "21", importe: "21.01" };

  it("sin ninguno de los tres (ausente o nulo) no aparece ninguna clave de más", () => {
    expect(leida({})).toStrictEqual(SIN_NADA);
    expect(leida({ ivaImpreso: null, enDolares: null, confirmado: null })).toStrictEqual(SIN_NADA);
    expect(leida({ ivaImpreso: { importes: [] } })).toStrictEqual(SIN_NADA);
  });

  it("el IVA impreso llega con su motivo, que ausente es nulo", () => {
    expect(leida({ ivaImpreso: { importes: [impreso] } })).toStrictEqual({
      ...SIN_NADA,
      ivaImpreso: { importes: [impreso], motivo: null },
    });
    expect(leida({ ivaImpreso: { importes: [impreso], motivo: "así vino" } })).toStrictEqual({
      ...SIN_NADA,
      ivaImpreso: { importes: [impreso], motivo: "así vino" },
    });
  });

  it("lo impreso es una lista cerrada: hasta una por alícuota y sin campos de más", () => {
    const con = (ivaImpreso: unknown) => leida({ ivaImpreso });
    const ocho = Array.from({ length: 8 }, () => impreso);
    expect(con({ importes: ocho })).toStrictEqual({
      ...SIN_NADA,
      ivaImpreso: { importes: ocho, motivo: null },
    });
    for (const malo of [
      { importes: [...ocho, ...ocho] },
      { importes: [{ ...impreso, alicuota: "99" }] },
      { importes: [{ ...impreso, importe: 1 }] },
      { importes: [{ ...impreso, otro: "1" }] },
      { importes: [impreso], otro: "1" },
    ]) {
      expect(con(malo)).toBe("rechazada");
    }
  });

  it("en dólares llega el total original y la cotización, y nada más", () => {
    const enDolares = { totalOriginal: "10", cotizacion: "1450.5" };
    expect(leida({ enDolares })).toStrictEqual({ ...SIN_NADA, enDolares });
    for (const malo of [
      { totalOriginal: "10" },
      { cotizacion: "1450" },
      { ...enDolares, moneda: "EUR" },
    ]) {
      expect(leida({ enDolares: malo })).toBe("rechazada");
    }
  });

  it("lo confirmado lleva solo la diferencia que vino", () => {
    expect(leida({ confirmado: {} })).toStrictEqual({ ...SIN_NADA, confirmado: {} });
    expect(leida({ confirmado: { diferencia: "1.50" } })).toStrictEqual({
      ...SIN_NADA,
      confirmado: { diferencia: "1.50" },
    });
    expect(leida({ confirmado: { otra: "1" } })).toBe("rechazada");
  });

  it("al cotizar, el IVA impreso entra en la cuenta", () => {
    const r = entradaDeCotizarFactura({
      tipo: "FACTURA_A",
      lineas: [{ cantidadFacturada: "1", precioNeto: "100", alicuota: "21" }],
      percepciones: [],
      totalSegunFactura: "121.00",
      ivaImpreso: { importes: [impreso] },
    });
    expect(r.ok && r.valor.ivaImpreso).toStrictEqual({ importes: [impreso], motivo: null });
  });
});
