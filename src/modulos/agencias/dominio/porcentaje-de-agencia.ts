const PERMITIDO = /^(?<entero>100(?=(\.0{1,2})?$)|\d{1,2})(\.(?<decimales>\d{1,2}))?$/;

/** El porcentaje de comisión de una agencia: de 0 a 100 con hasta dos decimales (0510 lo repite). Devuelve la forma guardada (`10.50`) o `null` si no es eso. */
export function porcentajeDeAgenciaDesdeTexto(texto: unknown): string | null {
  if (typeof texto !== "string") return null;
  const grupos = PERMITIDO.exec(texto)?.groups;
  if (grupos === undefined) return null;
  return `${Number(grupos["entero"])}.${(grupos["decimales"] ?? "").padEnd(2, "0")}`;
}
