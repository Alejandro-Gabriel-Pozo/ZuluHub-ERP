import { describe, expect, it } from "vitest";
import type { ContenidoDelPedido } from "./mensaje-del-pedido-contenido";
import { htmlDelPedido } from "./mensaje-del-pedido-html";

const BORDE = "border:1px solid #9aa5af;padding:8px 4px";
const CELDA = `${BORDE};vertical-align:top;text-align:left`;
const MONTO = `${BORDE};vertical-align:top;text-align:right`;
const CHICO = "display:block;font-size:11px;color:#4a5560;font-weight:normal";

const ENCABEZADO = [
  '<!DOCTYPE html><html lang="es-AR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>',
  '<body style="margin:0;padding:0;background:#ffffff;color:#1d2530;font-family:Arial,Helvetica,sans-serif">',
  '<div style="max-width:600px;margin:0 auto">',
  '<div style="background:#dbe7f5;border-left:8px solid #1f4e8c;border-bottom:2px solid #1f4e8c;padding:12px 14px;color:#102a4c">',
  '<div style="font-size:18px;font-weight:bold">Solicitud de pago</div>',
].join("");
const TABLA = [
  '<div style="padding:14px 8px;font-size:15px;line-height:1.45">',
  '<p style="margin:0 0 6px">Hola. Solicitamos el pago por transferencia de estas facturas:</p>',
  '<table style="width:100%;border-collapse:collapse;margin:10px 0 14px;font-size:13px">',
  `<tr style="background:#eef1f4"><th style="${CELDA}">Factura</th><th style="${CELDA}">Sucursal</th><th style="${MONTO}">Monto</th></tr>`,
].join("");
const filaDelTotal = (total: string): string =>
  `<tr style="background:#f0f3f5;font-weight:bold"><td style="${CELDA}" colspan="2">Total a pagar</td><td style="${MONTO}">${total}</td></tr></table>`;
const FINAL =
  '<p style="margin:0">Al pagar, respondé este correo con el comprobante de la transferencia y, si hubo, el certificado de retención.</p></div></div></body></html>';
const CAJA =
  "background:#f7f9fa;border:1px solid #9aa5af;border-radius:6px;padding:10px 12px;margin:8px 0 14px;font-size:14px";
const DATOS = `<p style="margin:0 0 4px;font-weight:bold">Datos para la transferencia</p><div style="${CAJA}">`;
const CBU = '<span style="font-size:16px;font-weight:bold;word-break:break-all">CBU: 01</span>';
const PENDIENTE = '<p style="margin:8px 0 14px;font-weight:bold">CBU pendiente</p>';

const COMPLETO: ContenidoDelPedido = {
  proveedor: "Los <Ceibos>",
  pedido: "PP-000041",
  filas: [
    {
      corto: "A 0005-1 & B",
      completo: "Factura A",
      sucursales: ["Centro $ 1,00", "Lago $ 2,00"],
      importe: "$ 3,00",
      saldo: "Saldo de una factura de $ 9,00",
    },
    { corto: "A 2", completo: "Factura A 2", sucursales: ["Sur"], importe: "$ 4,00", saldo: null },
  ],
  total: "$ 7,00",
  cuenta: ["Titular: <T>", "Banco: B"],
  cbu: "CBU: 01",
  alias: "Alias: a<b",
  nota: "<ya>",
  adjuntos: { frase: "Faltan:", faltan: ["A 1", "A 2"] },
};

const armado = (transferencia: string, resto = ""): string =>
  [
    ENCABEZADO,
    '<div style="font-size:16px;font-weight:bold;margin-top:2px">P</div>',
    '<div style="font-size:11px;margin-top:2px">PP-1</div></div>',
    TABLA,
    filaDelTotal("$\u00a07,00"),
    transferencia,
    resto,
    FINAL,
  ].join("");

const MINIMO: ContenidoDelPedido = {
  ...COMPLETO,
  proveedor: "P",
  pedido: "PP-1",
  filas: [],
  alias: null,
  nota: null,
  adjuntos: null,
};

describe("el HTML del correo del pedido de pago", () => {
  it("completo: filas, saldo, datos de la cuenta, nota y adjuntos, todo escapado", () => {
    expect(htmlDelPedido(COMPLETO)).toBe(
      [
        ENCABEZADO,
        '<div style="font-size:16px;font-weight:bold;margin-top:2px">Los &lt;Ceibos&gt;</div>',
        '<div style="font-size:11px;margin-top:2px">PP-000041</div></div>',
        TABLA,
        `<tr><td style="${CELDA}">A 0005-1 &amp; B</td><td style="${CELDA}">Centro $\u00a01,00<br>Lago $\u00a02,00</td><td style="${MONTO}">$\u00a03,00<span style="${CHICO}">Saldo de una factura de $\u00a09,00</span></td></tr>`,
        `<tr><td style="${CELDA}">A 2</td><td style="${CELDA}">Sur</td><td style="${MONTO}">$\u00a04,00</td></tr>`,
        filaDelTotal("$\u00a07,00"),
        `${DATOS}Titular: &lt;T&gt;<br>Banco: B<br>${CBU}<br>Alias: a&lt;b</div>`,
        '<p style="margin:0 0 14px"><b>Nota:</b> &lt;ya&gt;</p>',
        '<p style="margin:0 0 8px">Faltan:<br>A 1<br>A 2</p>',
        FINAL,
      ].join(""),
    );
  });

  it("sin alias, sin nota y sin adjuntos no deja renglones vacíos", () => {
    expect(htmlDelPedido(MINIMO)).toBe(
      armado(`${DATOS}Titular: &lt;T&gt;<br>Banco: B<br>${CBU}</div>`),
    );
  });

  it("sin cuenta o sin CBU dice que está pendiente", () => {
    expect(htmlDelPedido({ ...MINIMO, cuenta: null, cbu: null })).toBe(armado(PENDIENTE));
    expect(htmlDelPedido({ ...MINIMO, cuenta: null })).toBe(armado(PENDIENTE));
    expect(htmlDelPedido({ ...MINIMO, cbu: null })).toBe(armado(PENDIENTE));
  });
});
