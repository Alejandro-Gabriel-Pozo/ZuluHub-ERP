export const RUTA_DE_PRESUPUESTOS = "/presupuestos";
export const RUTA_DE_PRESUPUESTO_NUEVO = "/presupuestos/nuevo";

export const rutaDelPresupuesto = (id: string) => `${RUTA_DE_PRESUPUESTOS}/${id}`;
export const rutaDeEditarPresupuesto = (id: string) => `${rutaDelPresupuesto(id)}/editar`;
export const rutaDeReemplazarPresupuesto = (id: string) => `${rutaDelPresupuesto(id)}/reemplazar`;
