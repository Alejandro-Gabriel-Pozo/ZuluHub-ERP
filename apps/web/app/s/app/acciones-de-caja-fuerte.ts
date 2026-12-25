"use server";

import {
  anularElTraspasoDeCajaFuerte,
  contarLaCajaFuerteConElConteo,
  crearLaCajaFuerteDeLaSucursal,
  ponerElSaldoInicialDeLaCajaFuerte,
  traspasarLaCajaFuerte,
} from "../../../servidor/caja-fuerte";

// Las acciones de servidor de la pantalla «Caja fuerte». Finas: reciben el pedido sin tipo (se lee y valida en el servidor) y devuelven la respuesta ya traducida.

export async function crearCajaFuerteAccion(entrada: unknown) {
  return crearLaCajaFuerteDeLaSucursal(entrada);
}

export async function ponerSaldoInicialAccion(entrada: unknown) {
  return ponerElSaldoInicialDeLaCajaFuerte(entrada);
}

export async function traspasarCajaFuerteAccion(entrada: unknown) {
  return traspasarLaCajaFuerte(entrada);
}

export async function contarCajaFuerteAccion(entrada: unknown) {
  return contarLaCajaFuerteConElConteo(entrada);
}

export async function anularTraspasoDeCajaFuerteAccion(entrada: unknown) {
  return anularElTraspasoDeCajaFuerte(entrada);
}
