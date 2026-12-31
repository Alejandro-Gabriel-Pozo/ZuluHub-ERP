"use server";

import { anularElPagoACuentaDelProveedor } from "../../../servidor/anular-pago-a-cuenta";
import {
  anularLaRetencionDelPago,
  aplicarElAnticipoDelProveedor,
  completarLosDatosDeLaRetencion,
  deshacerLaAplicacionDelAnticipo,
  pagarACuentaDelProveedor,
  registrarElAnticipoDelProveedor,
} from "../../../servidor/cuenta-del-proveedor";
import type { ResultadoDeCuenta } from "../../../ui/plantillas/compras/cuenta/resultado-de-cuenta";

// Las acciones de servidor de la cuenta del proveedor (Compras CP-2c-1), expuestas a Next. Finas a propósito (ADR-015, punto 2): la directiva `"use server"` tiene que ser lo primero de este archivo, así que lo que hacen vive en
// `servidor/cuenta-del-proveedor.ts`. Reciben el estado anterior que pasa `useActionState`. El proveedor, el pago o la retención y la CLAVE del intento (un UUID que fija la página al abrirse) se ligan con `.bind` al armar la página
// (Next los cifra): no viajan en un campo del formulario. La empresa y la persona no viajan: las decide el servidor. Ninguna redirige: la pantalla recarga la ficha.

export async function pagarACuentaAccion(
  proveedorId: string,
  clave: string,
  ruta: string,
  previo: ResultadoDeCuenta,
  datos: FormData,
): Promise<ResultadoDeCuenta> {
  void previo;
  return pagarACuentaDelProveedor(proveedorId, clave, ruta, datos);
}

export async function registrarElAnticipoAccion(
  proveedorId: string,
  clave: string,
  ruta: string,
  previo: ResultadoDeCuenta,
  datos: FormData,
): Promise<ResultadoDeCuenta> {
  void previo;
  return registrarElAnticipoDelProveedor(proveedorId, clave, ruta, datos);
}

export async function anularElPagoACuentaAccion(
  pagoId: string,
  clave: string,
  ruta: string,
  previo: ResultadoDeCuenta,
  datos: FormData,
): Promise<ResultadoDeCuenta> {
  void previo;
  return anularElPagoACuentaDelProveedor(pagoId, clave, ruta, datos);
}

export async function anularLaRetencionAccion(
  retencionId: string,
  clave: string,
  ruta: string,
  previo: ResultadoDeCuenta,
  datos: FormData,
): Promise<ResultadoDeCuenta> {
  void previo;
  return anularLaRetencionDelPago(retencionId, clave, ruta, datos);
}

/** «Completar datos»: la retención, la versión de los datos que vio quien completa, la clave del intento y la ruta se ligan con `.bind`; el formulario solo manda lo que se escribió. */
export async function completarLosDatosAccion(
  retencionId: string,
  versionVista: number,
  clave: string,
  ruta: string,
  previo: ResultadoDeCuenta,
  datos: FormData,
): Promise<ResultadoDeCuenta> {
  void previo;
  return completarLosDatosDeLaRetencion(retencionId, versionVista, clave, ruta, datos);
}

/** «Aplicar anticipo» desde el detalle de una factura o un gasto: el comprobante y la clave se ligan con `.bind`; el anticipo y el importe los escribe la persona. */
export async function aplicarDesdeElComprobanteAccion(
  comprobanteId: string,
  clave: string,
  ruta: string,
  previo: ResultadoDeCuenta,
  datos: FormData,
): Promise<ResultadoDeCuenta> {
  void previo;
  return aplicarElAnticipoDelProveedor({ comprobanteId }, clave, ruta, datos);
}

/** «Aplicar anticipo» desde un anticipo de la ficha del proveedor: el pago y la clave se ligan con `.bind`; la factura y el importe los escribe la persona. */
export async function aplicarDesdeElAnticipoAccion(
  pagoId: string,
  clave: string,
  ruta: string,
  previo: ResultadoDeCuenta,
  datos: FormData,
): Promise<ResultadoDeCuenta> {
  void previo;
  return aplicarElAnticipoDelProveedor({ pagoId }, clave, ruta, datos);
}

/** «Deshacer aplicación»: el pago, el comprobante y la clave se ligan con `.bind`; el formulario solo manda el motivo. */
export async function deshacerLaAplicacionAccion(
  pagoId: string,
  comprobanteId: string,
  clave: string,
  ruta: string,
  previo: ResultadoDeCuenta,
  datos: FormData,
): Promise<ResultadoDeCuenta> {
  void previo;
  return deshacerLaAplicacionDelAnticipo(pagoId, comprobanteId, clave, ruta, datos);
}
