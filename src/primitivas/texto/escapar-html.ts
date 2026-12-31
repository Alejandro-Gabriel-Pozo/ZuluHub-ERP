/** Escapa un texto para ponerlo ENTRE etiquetas de un HTML armado a mano (un correo, la página de rechazo de una descarga); no sirve dentro de un atributo. Todo dato que no escribe el sistema pasa por acá. */
export const escaparHtml = (t: string): string =>
  t.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
