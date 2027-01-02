import type { DeclaracionDeCasoDeUso } from "../../../capacidades/permisos/declaracion";

/** Cobrar una cuota: la acción propia de abonos Y las cuatro de la venta (quien no puede vender, no cobra una cuota). SUPUESTO (DEC-RES-196). */
export const DECLARACIONES_DE_COBRO = {
  cobrarCuota: {
    accion: "abonos.cobrar",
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
