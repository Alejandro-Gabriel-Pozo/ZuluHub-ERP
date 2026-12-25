export const RUTA_DE_PRESUPUESTOS = "/presupuestos";
export const RUTA_DE_PRESUPUESTO_NUEVO = "/presupuestos/nuevo";
export const RUTA_DE_LA_PLANTILLA = "/presupuestos/plantilla";

export const rutaDelPresupuesto = (id: string) => `${RUTA_DE_PRESUPUESTOS}/${id}`;
export const rutaDeEditarPresupuesto = (id: string) => `${rutaDelPresupuesto(id)}/editar`;
export const rutaDeReemplazarPresupuesto = (id: string) => `${rutaDelPresupuesto(id)}/reemplazar`;
export const rutaDeLaReferencia = (id: string, clase: "ORDEN_DE_COMPRA" | "EXPEDIENTE") =>
  `${rutaDelPresupuesto(id)}/referencia/${clase}`;
export const rutaDelPdfDePresupuesto = (id: string) => `${rutaDelPresupuesto(id)}/pdf`;
