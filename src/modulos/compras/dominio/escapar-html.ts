/** Escapa un texto para ponerlo ENTRE etiquetas del HTML de un correo (no sirve dentro de un atributo). Todo dato que no escribe el sistema pasa por acá. */
export const escaparHtml = (t: string): string =>
  t.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
