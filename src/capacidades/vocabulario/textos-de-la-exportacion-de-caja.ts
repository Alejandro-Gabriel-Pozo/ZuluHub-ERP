/** Los encabezados propios de la planilla de la caja del día (SUPUESTO, pendientes del OK del dueño: DEC-CAJ-193). */
const DONDE = [
  {
    como: "FUNCION",
    archivo: "src/composicion/caja-del-dia-exportacion-textos.ts",
    nombre: "encabezadosDeLosCobros",
  },
] as const;
const PENDIENTE = { decision: "DEC-CAJ-193" } as const;

export const TEXTOS_DE_LA_EXPORTACION_DE_CAJA = {
  "caja.exportacion.estado_del_ticket": {
    porDefecto: "Estado del ticket",
    usos: DONDE,
    fuente: PENDIENTE,
  },
  "caja.exportacion.total_del_ticket": {
    porDefecto: "Total del ticket",
    usos: DONDE,
    fuente: PENDIENTE,
  },
};
