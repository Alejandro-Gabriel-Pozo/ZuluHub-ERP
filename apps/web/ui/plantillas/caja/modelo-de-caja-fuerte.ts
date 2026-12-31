import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";

export const RUTA_DE_LA_CAJA_FUERTE = "/caja/caja-fuerte";

/** Una acción de servidor de la pantalla: recibe el pedido tal cual se armó y devuelve la respuesta ya traducida. */
export type AccionDeCajaFuerte = (pedido: unknown) => Promise<Respuesta<unknown>>;

export type AccionesDeCajaFuerte = Readonly<{
  crear: AccionDeCajaFuerte;
  saldoInicial: AccionDeCajaFuerte;
  traspasar: AccionDeCajaFuerte;
  contar: AccionDeCajaFuerte;
}>;

export const rutaDelHistorial = (cajaFuerteId: string) =>
  `${RUTA_DE_LA_CAJA_FUERTE}/${cajaFuerteId}`;

/** Una caja con su sesión abierta: la única con la que se puede traspasar. */
export type CajaAbiertaParaTraspasar = Readonly<{
  cajaId: string;
  nombre: string;
  /** El efectivo esperado de la sesión, tal como lo calculó el servidor; `null` con el conteo ciego (no se muestra; el tope lo controla el servidor). */
  efectivo: Readonly<{ monto: string; moneda: string }> | null;
}>;
