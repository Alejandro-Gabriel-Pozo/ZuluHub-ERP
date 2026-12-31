import { describe, expect, it } from "vitest";
import {
  armarMensajeDelPedido,
  textoDelPedidoParaDescargar,
  etiquetaDelPedido,
  nombreDelTipoDeComprobante,
  type DatosDelMensaje,
  type FacturaDelMensaje,
} from "./mensaje-del-pedido";

/** El ejemplo de la maqueta v3 aprobada por el dueño (datos inventados). */
const PARCIAL: FacturaDelMensaje = {
  nombreDelTipo: "Factura A",
  puntoDeVenta: 5,
  numero: 1187,
  sucursales: [{ sucursal: "Centro", importe: "81000.00" }],
  importe: "81000.00",
  totalDeLaFactura: "121000.00",
  tieneArchivo: true,
};
const REPARTIDA: FacturaDelMensaje = {
  nombreDelTipo: "Factura A",
  puntoDeVenta: 5,
  numero: 1190,
  sucursales: [
    { sucursal: "Centro", importe: "48000.00" },
    { sucursal: "Lago", importe: "32000.00" },
  ],
  importe: "80000.00",
  totalDeLaFactura: "80000.00",
  tieneArchivo: true,
};
const CUENTA = {
  titular: "Almacén Los Ceibos SRL",
  cuit: "30000000001",
  banco: "Banco del Ejemplo",
  cbu: "0000000000000000000001",
  alias: "ceibos.almacen",
};
const BASE: DatosDelMensaje = {
  numeroDelPedido: 41,
  proveedor: { razonSocial: "  Almacén   Los Ceibos SRL " },
  facturas: [PARCIAL, REPARTIDA],
  total: "161000.00",
  nota: "Pagar antes de fin de mes.",
  cuenta: CUENTA,
};

describe("el correo del pedido de pago (maqueta v3)", () => {
  it("el número que ve la gente lleva seis dígitos", () => {
    expect(etiquetaDelPedido(123)).toBe("PP-000123");
    expect(etiquetaDelPedido(999999)).toBe("PP-999999");
  });

  it("el asunto y el texto son los de la maqueta", () => {
    const m = armarMensajeDelPedido(BASE);
    expect(m.asunto).toBe("Solicitud de pago PP-000041 · Almacén Los Ceibos SRL · $ 161.000,00");
    expect(m.texto).toBe(
      [
        "SOLICITUD DE PAGO",
        "Almacén Los Ceibos SRL",
        "PP-000041",
        "",
        "Hola. Solicitamos el pago por transferencia de estas facturas:",
        "",
        "Factura A 0005-00001187 · Centro · $ 81.000,00",
        "  (Saldo de una factura de $ 121.000,00)",
        "Factura A 0005-00001190 · Centro $ 48.000,00 / Lago $ 32.000,00 · $ 80.000,00",
        "Total a pagar: $ 161.000,00",
        "",
        "Datos para la transferencia",
        "Titular: Almacén Los Ceibos SRL",
        "CUIT: 30-00000000-1",
        "Banco: Banco del Ejemplo",
        "CBU: 0000000000000000000001",
        "Alias: ceibos.almacen",
        "",
        "Nota: Pagar antes de fin de mes.",
        "",
        "Se adjuntan 2 facturas.",
        "",
        "Al pagar, respondé este correo con el comprobante de la transferencia y, si hubo, el certificado de retención.",
        "",
      ].join("\n"),
    );
  });

  it("el asunto, la suma de las filas y el total dicen lo mismo en el texto y en el HTML, con parcial y repartida", () => {
    const m = armarMensajeDelPedido(BASE);
    const total = "$ 161.000,00";
    expect(m.asunto.endsWith(total)).toBe(true);
    expect(m.texto).toContain(`Total a pagar: ${total}\n`);
    expect(m.html).toContain(`colspan="2">Total a pagar</td>`);
    expect(m.html).toContain(">$\u00a0161.000,00</td></tr></table>");
  });

  it("si las filas no suman el total guardado del pedido, no se arma ningún correo", () => {
    for (const total of ["161000.01", "160999.99", "81000.00"]) {
      expect(() => armarMensajeDelPedido({ ...BASE, total }), total).toThrow(RangeError);
    }
  });

  it("sin floats: los centavos que un número decimal no suma bien, cierran", () => {
    const fila = (importe: string): FacturaDelMensaje => ({
      ...PARCIAL,
      importe,
      totalDeLaFactura: importe,
    });
    const m = armarMensajeDelPedido({
      ...BASE,
      facturas: [fila("0.10"), fila("0.20")],
      total: "0.30",
    });
    expect(m.asunto).toContain("$ 0,30");
  });

  it("en el HTML el signo va pegado a su importe en la columna de sucursales, sin basura a la vista", () => {
    const { html } = armarMensajeDelPedido(BASE);
    expect(html).toContain("Centro $\u00a048.000,00<br>Lago $\u00a032.000,00");
    expect(html).not.toContain("nbsp");
  });

  it("sin cuenta confirmada dice solo «CBU pendiente»: ni título, ni titular, ni número, ni «sin confirmar»", () => {
    const m = armarMensajeDelPedido({ ...BASE, cuenta: null });
    for (const salida of [m.texto, m.html]) {
      expect(salida).toContain("CBU pendiente");
      for (const no of [
        "Titular",
        "Banco",
        "Alias",
        "Datos para la transferencia",
        "sin confirmar",
      ])
        expect(salida, no).not.toContain(no);
    }
  });

  it("sin alias y sin nota esas líneas no salen; nunca dice «Pagar antes del» ni «Le toca»", () => {
    const m = armarMensajeDelPedido({ ...BASE, nota: null, cuenta: { ...CUENTA, alias: null } });
    for (const salida of [m.texto, m.html]) {
      for (const no of ["Alias", "Nota:", "Pagar antes del", "Le toca"])
        expect(salida, no).not.toContain(no);
    }
  });

  it("la frase de los adjuntos según cuántas facturas van con archivo", () => {
    const con = (tiene: readonly boolean[]): string =>
      armarMensajeDelPedido({
        ...BASE,
        nota: null,
        facturas: tiene.map((tieneArchivo, n) => ({
          ...PARCIAL,
          numero: n + 1,
          tieneArchivo,
          importe: "1.00",
          totalDeLaFactura: "1.00",
        })),
        total: `${String(tiene.length)}.00`,
      }).texto;
    expect(con([true])).toContain("\nSe adjunta la factura.\n");
    expect(con([true, false])).toContain(
      "\nSe adjunta 1 de 2 facturas. Faltan los archivos de estas facturas:\nA 0005-00000002\n",
    );
    expect(con([true, false, true])).toContain(
      "\nSe adjuntan 2 de 3 facturas. Faltan los archivos de estas facturas:\nA 0005-00000002\n",
    );
    expect(con([false, false])).toContain(
      "\nNo se adjunta ninguna factura. Faltan los archivos de estas facturas:\nA 0005-00000001\nA 0005-00000002\n",
    );
    expect(con([false])).toContain(
      "\nNo se adjunta la factura. Falta el archivo de esta factura:\nA 0005-00000001\n",
    );
  });

  it("lo que no es factura conserva su nombre; sin número no se inventa uno", () => {
    const m = armarMensajeDelPedido({
      ...BASE,
      facturas: [
        { ...PARCIAL, nombreDelTipo: "Nota de débito A" },
        { ...REPARTIDA, puntoDeVenta: null },
      ],
    });
    expect(m.html).toContain(">Nota de débito A 0005-00001187</td>");
    expect(m.texto).toContain("\nNota de débito A 0005-00001187 · ");
    expect(m.texto).toContain("\nFactura A · Centro $ 48.000,00");
  });

  it("lo que escribe una persona no entra como HTML, y sus saltos de línea no rompen el asunto", () => {
    const malo = '<img src=x onerror="1">&';
    const m = armarMensajeDelPedido({
      ...BASE,
      proveedor: { razonSocial: `Uno\n${malo}` },
      nota: malo,
      cuenta: { ...CUENTA, titular: malo, banco: malo, alias: malo },
      facturas: [{ ...PARCIAL, sucursales: [{ sucursal: malo, importe: "81000.00" }] }, REPARTIDA],
    });
    expect(m.html).not.toContain("<img");
    expect(m.html).toContain("&lt;img src=x");
    expect(m.asunto.includes("\n")).toBe(false);
  });

  it("un saldo no separa el signo de la cifra", () => {
    expect(armarMensajeDelPedido(BASE).html).toContain("de $\u00a0121.000,00</span>");
  });

  it("de 999.999.999,99 para arriba el correo sale igual: 1.987.654.321,00", () => {
    for (const [importe, mostrado] of [
      ["999999999.99", "999.999.999,99"],
      ["1987654321.00", "1.987.654.321,00"],
    ] as const) {
      const m = armarMensajeDelPedido({
        ...BASE,
        facturas: [{ ...PARCIAL, importe, totalDeLaFactura: importe }],
        total: importe,
      });
      expect(m.asunto.endsWith(`$ ${mostrado}`)).toBe(true);
      expect(m.html).toContain(`$\u00a0${mostrado}</td></tr></table>`);
    }
  });

  it("un importe que no se puede mostrar no sale a medias (lanza)", () => {
    expect(() =>
      armarMensajeDelPedido({ ...BASE, facturas: [{ ...PARCIAL, importe: "1e3" }] }),
    ).toThrow();
  });

  it("el nombre del tipo: factura y nota de débito con su letra; lo desconocido, «Comprobante»", () => {
    expect(nombreDelTipoDeComprobante("FACTURA_A")).toBe("Factura A");
    expect(nombreDelTipoDeComprobante("NOTA_DEBITO_B")).toBe("Nota de débito B");
    for (const otro of ["NOTA_CREDITO_A", "FACTURA_D", "X_FACTURA_A", "FACTURA_AB", null]) {
      expect(nombreDelTipoDeComprobante(otro)).toBe("Comprobante");
    }
  });
});

describe("el texto para bajar y mandar por otro medio (DEC-COM-276)", () => {
  it("con archivo cargado no dice que se adjunta nada ni pide responder un correo", () => {
    const texto = textoDelPedidoParaDescargar({
      numeroDelPedido: 1,
      proveedor: { razonSocial: "Distribuidora" },
      facturas: [
        {
          nombreDelTipo: "Factura C",
          puntoDeVenta: 5,
          numero: 1,
          importe: "100.00",
          totalDeLaFactura: "100.00",
          sucursales: [{ sucursal: "Casa central", importe: "100.00" }],
          tieneArchivo: true,
        },
      ],
      total: "100.00",
      nota: null,
      cuenta: null,
    });
    expect(texto).toContain("Total a pagar: $ 100,00");
    expect(texto).not.toMatch(/adjunt|respondé este correo/i);
  });
});
