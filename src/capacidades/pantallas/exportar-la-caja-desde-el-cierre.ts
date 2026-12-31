/**
 * Lo que la ficha del Cierre del día suma por «Exportar» (DEC-CAJ-188): su botón y los textos que reutiliza. Va aparte por el largo de la
 * ficha, que los incluye.
 */
const DESCARGA_A_EXCEL = {
  decidio: "el orquestador, 31/12/2026; textos ya aprobados que se reutilizan (DEC-CAJ-188)",
  donde: "arquitectura/decisiones/registro/DEC-CAJ-188.json",
} as const;

export const BOTON_DE_EXPORTAR_LA_CAJA = {
  id: "exportar-la-caja",
  texto: "compras.exportacion.exportar",
  hace: "baja-un-archivo",
  sinPermiso: "AUSENTE",
} as const;

export const TEXTOS_DE_EXPORTAR_LA_CAJA = {
  "compras.exportacion.exportar": {
    usos: ["plegable y botón que bajan la caja del día a Excel (solo con `cajas.exportar`)"],
    fuente: DESCARGA_A_EXCEL,
  },
  "fiscal.pantalla.rotulo_fecha": {
    usos: ["fecha de la jornada que se baja"],
    fuente: DESCARGA_A_EXCEL,
  },
};
