import type { DeclaracionDeCasoDeUso } from "../../../capacidades/permisos/declaracion";

/** Cobrar una cuota es una venta: ver los abonos (la acción del módulo que pide X1) Y las cuatro de la venta. No es una acción de cobro aparte (CC-013 del dueño). SUPUESTO (DEC-RES-196). */
export const DECLARACIONES_DE_COBRO = {
  cobrarCuota: {
    accion: "abonos.ver",
    tambien: ["cuentas.abrir", "cuentas.agregar_linea", "cuentas.cerrar", "tickets.cobrar"],
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: "test/integracion/abonos-cobro.test.ts",
        it: "cobrar dos veces la misma cuota (doble toque) deja una sola venta, un solo cobro y un solo movimiento de caja",
      },
    },
  },
} as const satisfies Record<string, DeclaracionDeCasoDeUso>;
