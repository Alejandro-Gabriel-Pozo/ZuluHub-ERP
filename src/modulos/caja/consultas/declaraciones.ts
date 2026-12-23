import type { DeclaracionDeCaso } from "../../../capacidades/permisos/declaracion";

/** Las consultas por pantalla de caja (ADR-005; e3 §3.10) y la acción que cada una exige al guard (cruce X1 de ADR-003): todas, `cajas.ver`, salvo la de la caja fuerte (`caja_fuerte.ver`). */
export const DECLARACIONES_DE_CONSULTAS = {
  listarCajas: { accion: "cajas.ver" },
  listarMediosDePago: { accion: "cajas.ver" },
  listarCuentasDeCobro: { accion: "cajas.ver" },
  opcionesDeApertura: { accion: "cajas.ver" },
  resumenDeSesion: { accion: "cajas.ver" },
  movimientosDeSesion: { accion: "cajas.ver" },
  ingresosDeLaSesion: { accion: "cajas.ver" },
  prepararCierre: { accion: "cajas.ver" },
  listarSesiones: { accion: "cajas.ver" },
  fichaDeSesion: { accion: "cajas.ver" },
  estadoDeLaCaja: { accion: "cajas.ver" },
  ultimaSesionDeLaCaja: { accion: "cajas.ver" },
  // El cierre del día de caja (e3b §4.5).
  sesionesDeLaJornada: { accion: "cajas.ver" },
  cobrosDeLaJornada: { accion: "cajas.ver" },
  movimientosManualesDeLaJornada: { accion: "cajas.ver" },
  conciliacionDeLaJornada: { accion: "cajas.ver" },
  cobradoPorOrigenDeLaJornada: { accion: "cajas.ver" },
  informeDeCajaDelDia: { accion: "cajas.ver" },
  // La devolución con medio (DM-2): lo cobrado de un ticket por medio y lo que queda por devolver.
  cobrosDevolublesDeUnOrigen: { accion: "cajas.ver" },
  // La caja fuerte (E1a) tiene su propio permiso de lectura.
  listarCajasFuertes: { accion: "caja_fuerte.ver" },
  historialDeCajaFuerte: { accion: "caja_fuerte.ver" },
} as const satisfies Record<string, DeclaracionDeCaso>;
