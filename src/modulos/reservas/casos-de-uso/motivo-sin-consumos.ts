/**
 * A quién se le puede cargar un consumo a la habitación (DEC-RES-101, DEC-RES-114). Pura y sin importaciones a propósito: la usan la carga (escritura) y las consultas, y una consulta que la
 * tomara del caso de uso arrastraría toda la cadena de escritura.
 */

/** Por qué no se le puede cargar a una habitación. */
export type MotivoSinConsumos =
  /** Recepción apagó el «sí o no». */
  | "APAGADO"
  /** La habitación no tiene cliente vinculado. */
  | "SIN_CLIENTE"
  /** El cliente no tiene documento hoy (DEC-RES-114). */
  | "SIN_DOCUMENTO"
  /** Agencia o empresa, ficha que no está activa, o la cuenta tiene otro responsable. */
  | "NO_ES_DEL_HUESPED";

/**
 * La regla de a quién se le puede cargar (dueño, 25/12/2026): solo a la cuenta del huésped, una persona (no una agencia o empresa) que HOY tenga documento, de cualquier tipo (DEC-RES-114), y sin
 * otro responsable. Una persona que paga por otra y figura como cliente de la estadía se toma como huésped (SUPUESTO, DEC-RES-111). Es la ÚNICA fuente: la usan la carga, la lista del cobro y la ficha de
 * la reserva.
 */
export function motivoSinConsumos(
  permite: boolean,
  huesped: Readonly<{
    id: string;
    naturaleza: string;
    estado: string;
    documento: object | null;
  }> | null,
  cuenta: Readonly<{ responsableParteId: string }> | null,
): MotivoSinConsumos | null {
  if (!permite) return "APAGADO";
  if (huesped === null) return "SIN_CLIENTE";
  if (huesped.naturaleza !== "HUMANA" || huesped.estado !== "ACTIVA") return "NO_ES_DEL_HUESPED";
  if (huesped.documento === null) return "SIN_DOCUMENTO";
  return cuenta === null || cuenta.responsableParteId === huesped.id ? null : "NO_ES_DEL_HUESPED";
}
