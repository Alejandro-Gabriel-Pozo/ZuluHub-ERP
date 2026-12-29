import { describe, expect, it } from "vitest";
import {
  armarMensajeDelPedido,
  etiquetaDelPedido,
  nombreDelTipoDeComprobante,
  type DatosDelMensaje,
} from "./mensaje-del-pedido";

const BASE: DatosDelMensaje = {
  numeroDelPedido: 123,
  proveedor: { razonSocial: "  Frigorífico   del Sur ", cuit: "30-12345678-9" },
  facturas: [
    {
      nombreDelTipo: "Factura A",
      puntoDeVenta: 3,
      numero: 4512,
      fecha: "2026-12-12",
      reparto: [
        { sucursal: "Hostería A", porcentaje: "50.00" },
        { sucursal: "Hostería B", porcentaje: "30.00" },
        { sucursal: "Hostería C", porcentaje: "20.00" },
      ],
      importe: "12100.00",
    },
    {
      nombreDelTipo: "Factura B",
      puntoDeVenta: 12,
      numero: 7,
      fecha: "2026-12-01",
      reparto: null,
      importe: "1500.5",
    },
  ],
  total: "13600.50",
  porSucursal: [
    { sucursal: "Hostería A", total: "7000.00" },
    { sucursal: "Hostería B", total: "3630.00" },
    { sucursal: "Hostería C", total: "2970.50" },
  ],
  nota: "Pagar esta semana",
  cuenta: null,
  archivos: ["Factura 4512.pdf"],
};

describe("el correo del pedido de pago", () => {
  it("el número que ve la gente lleva seis dígitos", () => {
    expect(etiquetaDelPedido(123)).toBe("PP-000123");
    expect(etiquetaDelPedido(1)).toBe("PP-000001");
    expect(etiquetaDelPedido(999999)).toBe("PP-999999");
  });

  it("el asunto lleva el proveedor y las sucursales, y el texto las palabras de la maqueta", () => {
    const m = armarMensajeDelPedido(BASE);
    expect(m.asunto).toBe(
      "Pedido de pago · Frigorífico del Sur · Hostería A, Hostería B y Hostería C",
    );
    expect(m.texto).toBe(
      [
        "Hola.",
        "",
        "Se pide pagar por transferencia estas facturas de Frigorífico del Sur (CUIT 30-12345678-9):",
        "",
        "Factura A 0003-00004512 · 12/12/2026 · repartida Hostería A 50 %, Hostería B 30 %, Hostería C 20 % · $ 12.100,00",
        "Factura B 0012-00000007 · 01/12/2026 · $ 1.500,50",
        "",
        "Total: $ 13.600,50",
        "",
        "Le toca a cada sucursal: Hostería A $ 7.000,00 · Hostería B $ 3.630,00 · Hostería C $ 2.970,50",
        "",
        "CBU pendiente",
        "",
        "Nota: Pagar esta semana",
        "",
        "Factura 4512.pdf",
        "",
        "Pedido PP-000123. Al pagar, respondé este correo con el comprobante de la transferencia y, si hubo, los certificados de retención.",
        "",
      ].join("\n"),
    );
  });

  it("con cuenta lleva titular, CUIT, banco, CBU y alias; sin alias esa línea no sale; nunca dice «sin confirmar»", () => {
    const cuenta = {
      titular: "Frigorífico del Sur SA",
      cuit: "30123456789",
      banco: "Banco del Ejemplo",
      cbu: "0000000000000000000000",
      alias: "sur.frigorifico",
    };
    const completa = armarMensajeDelPedido({ ...BASE, cuenta }).texto;
    expect(completa).toContain(
      [
        "Titular: Frigorífico del Sur SA · CUIT 30123456789",
        "Banco: Banco del Ejemplo",
        "CBU: 0000000000000000000000",
        "Alias: sur.frigorifico",
      ].join("\n"),
    );
    expect(completa).not.toContain("sin confirmar");
    const sinAlias = armarMensajeDelPedido({ ...BASE, cuenta: { ...cuenta, alias: null } }).texto;
    expect(sinAlias).not.toContain("Alias:");
  });

  it("sin nota, sin archivos, sin CUIT y con una sola sucursal: esas líneas no salen", () => {
    const m = armarMensajeDelPedido({
      ...BASE,
      proveedor: { razonSocial: "Panadería", cuit: null },
      facturas: [{ ...(BASE.facturas[1] as (typeof BASE.facturas)[number]) }],
      total: "1500.50",
      porSucursal: [{ sucursal: "Hostería A", total: "1500.50" }],
      nota: null,
      archivos: [],
    });
    expect(m.asunto).toBe("Pedido de pago · Panadería · Hostería A");
    expect(m.texto).not.toContain("Nota:");
    expect(m.texto).not.toContain("CUIT");
    expect(m.texto).toContain("Se pide pagar por transferencia estas facturas de Panadería:");
  });

  it("dos sucursales se unen con «y»; una factura sin número ni fecha se dice sin inventar", () => {
    const m = armarMensajeDelPedido({
      ...BASE,
      facturas: [
        {
          nombreDelTipo: "Factura C",
          puntoDeVenta: null,
          numero: null,
          fecha: null,
          reparto: null,
          importe: "10.00",
        },
      ],
      porSucursal: [
        { sucursal: "Norte", total: "5.00" },
        { sucursal: "Sur", total: "5.00" },
      ],
    });
    expect(m.asunto).toBe("Pedido de pago · Frigorífico del Sur · Norte y Sur");
    // Sin número ni fecha: la línea omite esos pedazos (cero palabras nuevas).
    expect(m.texto).toContain("\nFactura C · $ 10,00\n");
    expect(m.texto).not.toContain("sin número");
    expect(m.texto).not.toContain("sin fecha");
  });

  it("un porcentaje con decimales conserva la coma; los saltos de línea del nombre no rompen el texto", () => {
    const m = armarMensajeDelPedido({
      ...BASE,
      proveedor: { razonSocial: "Uno\nDos", cuit: null },
      facturas: [
        {
          nombreDelTipo: "Factura A",
          puntoDeVenta: 1,
          numero: 1,
          fecha: "2026-01-02",
          reparto: [
            { sucursal: "A", porcentaje: "33.33" },
            { sucursal: "B", porcentaje: "66.67" },
          ],
          importe: "100.00",
        },
      ],
    });
    expect(m.asunto.includes("\n")).toBe(false);
    expect(m.texto).toContain("repartida A 33,33 %, B 66,67 %");
  });

  it("un importe que no se puede mostrar no sale a medias (lanza)", () => {
    expect(() =>
      armarMensajeDelPedido({
        ...BASE,
        facturas: [{ ...(BASE.facturas[0] as (typeof BASE.facturas)[number]), importe: "1e3" }],
      }),
    ).toThrow(RangeError);
  });

  it("el nombre del tipo: factura y nota de débito con su letra; lo desconocido, «Comprobante»", () => {
    expect(nombreDelTipoDeComprobante("FACTURA_A")).toBe("Factura A");
    expect(nombreDelTipoDeComprobante("FACTURA_C")).toBe("Factura C");
    expect(nombreDelTipoDeComprobante("NOTA_DEBITO_B")).toBe("Nota de débito B");
    expect(nombreDelTipoDeComprobante("NOTA_CREDITO_A")).toBe("Comprobante");
    expect(nombreDelTipoDeComprobante("FACTURA_D")).toBe("Comprobante");
    expect(nombreDelTipoDeComprobante(null)).toBe("Comprobante");
  });
});

describe("bordes del correo del pedido", () => {
  const factura = BASE.facturas[1] as (typeof BASE.facturas)[number];

  it("sin sucursales, el asunto es solo el proveedor", () => {
    const m = armarMensajeDelPedido({ ...BASE, porSucursal: [] });
    expect(m.asunto).toBe("Pedido de pago · Frigorífico del Sur");
  });

  it("sin punto de venta o sin número, la línea no inventa un número", () => {
    for (const cambio of [{ puntoDeVenta: null }, { numero: null }]) {
      const m = armarMensajeDelPedido({ ...BASE, facturas: [{ ...factura, ...cambio }] });
      expect(m.texto).toContain("\nFactura B · 01/12/2026 · $ 1.500,50\n");
    }
  });

  it("los blancos de titular, banco, sucursal, nota y archivos se colapsan; varios archivos van separados por coma", () => {
    const m = armarMensajeDelPedido({
      ...BASE,
      facturas: [
        {
          ...factura,
          nombreDelTipo: " Factura   B ",
          reparto: [{ sucursal: " Norte \n ", porcentaje: "100.00" }],
        },
      ],
      porSucursal: [{ sucursal: " Norte \t", total: "1.00" }],
      nota: "  dos \n líneas ",
      archivos: [" a.pdf ", "b\n.pdf"],
      cuenta: {
        titular: " Uno \n Dos ",
        cuit: "30123456789",
        banco: " Banco \t X ",
        cbu: "1",
        alias: null,
      },
    });
    expect(m.texto).toContain("\nFactura B 0012-00000007 · 01/12/2026 · repartida Norte 100 % · ");
    expect(m.texto).toContain("\nLe toca a cada sucursal: Norte $ 1,00\n");
    expect(m.texto).toContain("\nNota: dos líneas\n");
    expect(m.texto).toContain("\na.pdf, b .pdf\n");
    expect(m.texto).toContain("\nTitular: Uno Dos · CUIT 30123456789\nBanco: Banco X\nCBU: 1\n");
    expect(m.texto.endsWith("retención.\n")).toBe(true);
  });

  it("solo se saca el «,00» del final del porcentaje", () => {
    const m = armarMensajeDelPedido({
      ...BASE,
      facturas: [{ ...factura, reparto: [{ sucursal: "A", porcentaje: "10.005" }] }],
    });
    expect(m.texto).toContain("repartida A 10,005 %");
  });

  it("el nombre del tipo no acepta nada antes ni después", () => {
    expect(nombreDelTipoDeComprobante("X_FACTURA_A")).toBe("Comprobante");
    expect(nombreDelTipoDeComprobante("FACTURA_AB")).toBe("Comprobante");
    expect(nombreDelTipoDeComprobante("NOTA_DEBITO_A")).toBe("Nota de débito A");
  });
});
