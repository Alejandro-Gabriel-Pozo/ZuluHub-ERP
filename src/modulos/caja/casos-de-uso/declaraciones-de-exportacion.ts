import type { DeclaracionDeCasoDeUso } from "../../../capacidades/permisos/declaracion";

/** Las descargas a Excel de caja; `declaraciones.ts` las suma a las demás (van aparte por el largo del archivo). */
export const DECLARACIONES_DE_EXPORTACION = {
  // Exportar es leer y auditar: además de la acción propia exige mirar la caja.
  exportarCajaDelDia: {
    accion: "cajas.exportar",
    tambien: ["cajas.ver"],
    repeticion: {
      regla: "NO_APLICA",
      motivo:
        "Es una lectura: repetirla devuelve lo mismo y no mueve plata; cada exportación deja su propio registro de auditoría.",
      prueba: {
        archivo: "test/integracion/caja-exportacion.test.ts",
        it: "I6: exportar dos veces el mismo día da lo mismo, deja dos registros de auditoría sin los datos y no cambia la caja",
      },
    },
  },
} as const satisfies Record<string, DeclaracionDeCasoDeUso>;
