import type { DefinicionDeDato } from "./tipos-de-datos";

/** El dato de la descarga de la caja del día a Excel del registro de datos (ver `registro.ts`): la fecha de la jornada. */
export const DATOS_DE_CAJA_EXPORTACION = {
  "fecha-de-la-caja-a-exportar": {
    ficha: "src/primitivas/tiempo/fecha-civil.ts",
    propositos: [
      {
        para: "Fecha de la jornada cuya caja se baja a Excel (por defecto, la que se está viendo).",
        fuente:
          "Pedernal-docs/11-especificaciones/informes-de-caja-y-ventas-exportables.md §3 (rama diseno/informes-de-caja-y-ventas: informe de una jornada) y DEC-CAJ-191; quién: cajas.exportar (gerente y administrador)",
      },
    ],
    consumidores: ["apps/web/ui/plantillas/cierre/FormularioDeExportarLaCaja.cliente.tsx"],
    ponerPor: ["cajas.exportar", "cajas.ver"],
    requiere: { modulo: "caja", estadoDeEmpresa: ["ACTIVE"] },
  },
} as const satisfies Readonly<Record<string, DefinicionDeDato>>;
