"use server";

import {
  ajustarElSaldoDelProveedor,
  anularElAjusteDelProveedor,
  anularElReintegroDelProveedor,
  recuperarElSaldoDelProveedor,
} from "../../../servidor/saldos-de-proveedores";
import type { ResultadoDeCuenta } from "../../../ui/plantillas/compras/cuenta/resultado-de-cuenta";

// Las acciones de servidor de los saldos de proveedores (Compras CP-5b y CP-4a), expuestas a Next. Finas a propósito (ADR-015, punto 2): la directiva `"use server"` tiene que ser lo primero de este archivo, así que lo que hacen vive en
// `servidor/saldos-de-proveedores.ts`. Reciben el estado anterior que pasa `useActionState`. El proveedor o el ajuste, la CLAVE del intento (un UUID que fija la página al abrirse) y la ruta se ligan con `.bind` al armar la página
// (Next los cifra): no viajan en un campo del formulario. La empresa y la persona no viajan: las decide el servidor. Ninguna redirige: la pantalla recarga la ficha.

export async function ajustarElSaldoAccion(
  proveedorId: string,
  clave: string,
  ruta: string,
  previo: ResultadoDeCuenta,
  datos: FormData,
): Promise<ResultadoDeCuenta> {
  void previo;
  return ajustarElSaldoDelProveedor(proveedorId, clave, ruta, datos);
}

export async function anularElAjusteAccion(
  ajusteId: string,
  clave: string,
  ruta: string,
  previo: ResultadoDeCuenta,
  datos: FormData,
): Promise<ResultadoDeCuenta> {
  void previo;
  return anularElAjusteDelProveedor(ajusteId, clave, ruta, datos);
}

export async function recuperarSaldoAccion(
  proveedorId: string,
  clave: string,
  ruta: string,
  previo: ResultadoDeCuenta,
  datos: FormData,
): Promise<ResultadoDeCuenta> {
  void previo;
  return recuperarElSaldoDelProveedor(proveedorId, clave, ruta, datos);
}

export async function anularElReintegroAccion(
  reintegroId: string,
  clave: string,
  ruta: string,
  previo: ResultadoDeCuenta,
  datos: FormData,
): Promise<ResultadoDeCuenta> {
  void previo;
  return anularElReintegroDelProveedor(reintegroId, clave, ruta, datos);
}
