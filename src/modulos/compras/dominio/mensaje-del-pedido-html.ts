import { escaparHtml } from "./escapar-html";
import { PALABRAS_DEL_CORREO, type ContenidoDelPedido } from "./mensaje-del-pedido-contenido";

/**
 * El HTML del correo del pedido (maqueta v3): estilos en línea (los programas de correo descartan las hojas de estilo), ancho fluido y encabezado claro con letra oscura y borde grueso (se lee igual impreso en blanco y negro).
 * Ningún estilo lleva datos: todo lo variable va entre etiquetas y escapado.
 */
const BORDE = "border:1px solid #9aa5af;padding:8px 6px";
const CELDA = `${BORDE};vertical-align:top;text-align:left`;
const MONTO = `${BORDE};vertical-align:top;text-align:right;white-space:nowrap`;
const CHICO = "display:block;font-size:11px;color:#4a5560;font-weight:normal;white-space:normal";

const lineas = (textos: readonly string[]): string => textos.map(escaparHtml).join("<br>");
/** En el celular la columna es angosta: el signo no se separa de su importe, ni el número de factura se corta en el guion. */
const juntos = (textos: readonly string[]): string =>
  lineas(textos).replaceAll("$ ", () => "$\u00a0");
const numeroEntero = (rotulo: string): string => {
  const corte = rotulo.lastIndexOf(" ") + 1;
  return `${escaparHtml(rotulo.slice(0, corte))}<span style="white-space:nowrap">${escaparHtml(rotulo.slice(corte))}</span>`;
};

export function htmlDelPedido(c: ContenidoDelPedido): string {
  const p = PALABRAS_DEL_CORREO;
  const e = escaparHtml;
  const filas = c.filas
    .map((f) => {
      const saldo = f.saldo === null ? "" : `<span style="${CHICO}">${e(f.saldo)}</span>`;
      return `<tr><td style="${CELDA}">${numeroEntero(f.corto)}</td><td style="${CELDA}">${juntos(f.sucursales)}</td><td style="${MONTO}">${e(f.importe)}${saldo}</td></tr>`;
    })
    .join("");
  const transferencia =
    c.cuenta === null || c.cbu === null
      ? `<p style="margin:8px 0 14px;font-weight:bold">${e(p.pendiente)}</p>`
      : `<p style="margin:0 0 4px;font-weight:bold">${e(p.datos)}</p><div style="background:#f7f9fa;border:1px solid #9aa5af;border-radius:6px;padding:10px 12px;margin:8px 0 14px;font-size:14px">${lineas(c.cuenta)}<br><span style="font-size:16px;font-weight:bold;word-break:break-all">${e(c.cbu)}</span>${c.alias === null ? "" : `<br>${e(c.alias)}`}</div>`;
  const nota =
    c.nota === null ? "" : `<p style="margin:0 0 14px"><b>${e(p.nota)}</b> ${e(c.nota)}</p>`;
  const adjuntos =
    c.adjuntos === null
      ? ""
      : `<p style="margin:0 0 8px">${lineas([c.adjuntos.frase, ...c.adjuntos.faltan])}</p>`;
  return [
    '<!DOCTYPE html><html lang="es-AR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>',
    '<body style="margin:0;padding:0;background:#ffffff;color:#1d2530;font-family:Arial,Helvetica,sans-serif">',
    '<div style="max-width:600px;margin:0 auto">',
    '<div style="background:#dbe7f5;border-left:8px solid #1f4e8c;border-bottom:2px solid #1f4e8c;padding:12px 14px;color:#102a4c">',
    `<div style="font-size:18px;font-weight:bold">${e(p.titulo)}</div>`,
    `<div style="font-size:16px;font-weight:bold;margin-top:2px">${e(c.proveedor)}</div>`,
    `<div style="font-size:11px;margin-top:2px">${e(c.pedido)}</div></div>`,
    '<div style="padding:14px;font-size:15px;line-height:1.45">',
    `<p style="margin:0 0 6px">${e(p.saludo)}</p>`,
    '<table style="width:100%;border-collapse:collapse;margin:10px 0 14px;font-size:14px">',
    `<tr style="background:#eef1f4"><th style="${CELDA}">${e(p.factura)}</th><th style="${CELDA}">${e(p.sucursal)}</th><th style="${MONTO}">${e(p.monto)}</th></tr>`,
    filas,
    `<tr style="background:#f0f3f5;font-weight:bold"><td style="${CELDA}" colspan="2">${e(p.total)}</td><td style="${MONTO}">${e(c.total)}</td></tr></table>`,
    transferencia,
    nota,
    adjuntos,
    `<p style="margin:0">${e(p.cierre)}</p>`,
    "</div></div></body></html>",
  ].join("");
}
