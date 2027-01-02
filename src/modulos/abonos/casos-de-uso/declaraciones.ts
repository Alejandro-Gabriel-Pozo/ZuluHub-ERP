import type { DeclaracionDeCasoDeUso } from "../../../capacidades/permisos/declaracion";

const PRUEBA = "test/integracion/abonos-casos.test.ts";

/** Los casos de uso de Abonos, la acción que cada uno exige al guard (cruce X1 de ADR-003), cómo se repite sin duplicar (ADR-015 §4) y la prueba que lo fija. */
export const DECLARACIONES = {
  darDeAltaAbono: {
    accion: "abonos.gestionar",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: PRUEBA,
        it: "cargar dos veces el mismo abono deja uno solo y una auditoría; el mismo id con otros datos es CLAVE_REUTILIZADA",
      },
    },
  },
  darDeBajaAbono: {
    accion: "abonos.gestionar",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: PRUEBA,
        it: "dar de baja dos veces: la segunda devuelve yaEstaba sin escribir ni auditar",
      },
    },
  },
  generarCuotasDelMes: {
    accion: "abonos.gestionar",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: PRUEBA,
        it: "generar dos veces el mismo mes no duplica cuotas ni auditorías, y conserva el importe aunque el precio cambie",
      },
    },
  },
} as const satisfies Record<string, DeclaracionDeCasoDeUso>;
