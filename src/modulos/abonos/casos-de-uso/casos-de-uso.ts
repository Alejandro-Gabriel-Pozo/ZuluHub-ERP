import { armarDarDeAltaAbono } from "./alta";
import { armarDarDeBajaAbono } from "./baja";
import type { DependenciasDeAbonos } from "./contrato";
import { armarGenerarCuotasDelMes } from "./generar";
import type { DECLARACIONES } from "./declaraciones";

export function crearCasosDeUsoDeAbonos(dependencias: DependenciasDeAbonos) {
  const casos = {
    darDeAltaAbono: armarDarDeAltaAbono(dependencias),
    darDeBajaAbono: armarDarDeBajaAbono(dependencias),
    generarCuotasDelMes: armarGenerarCuotasDelMes(dependencias),
  };
  return casos satisfies Record<keyof typeof DECLARACIONES, unknown>;
}

export type CasosDeUsoDeAbonos = ReturnType<typeof crearCasosDeUsoDeAbonos>;
