import type { DeclaracionDeCasoDeUso } from "../../../capacidades/permisos/declaracion";

const ARCHIVO_DE_GASTOS = "test/integracion/compras-gastos.test.ts";
const ARCHIVO_DE_ANULAR_GASTOS = "test/integracion/compras-gastos-anular.test.ts";

/** Los casos de uso de los gastos (GS-2) con su acción y cómo se repiten (parte de `DECLARACIONES`, separada para no pasar del tope de líneas por archivo). */
export const DECLARACIONES_DE_GASTOS = {
  registrarGasto: {
    accion: "gastos.registrar",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: ARCHIVO_DE_GASTOS,
        it: "I1: el mismo gasto dos veces (misma clave) deja un solo comprobante, un solo cargo y una sola auditoría y devuelve yaExistia; con otro contenido, CLAVE_REUTILIZADA; el mismo comprobante con otra clave, COMPROBANTE_YA_REGISTRADO",
      },
    },
  },
  anularGasto: {
    accion: "gastos.anular",
    repeticion: {
      regla: "RECHAZA_LA_REPETICION",
      prueba: {
        archivo: ARCHIVO_DE_ANULAR_GASTOS,
        it: "I5: anular dos veces un gasto es COMPROBANTE_ANULADO y no escribe; con un pago vigente no se anula; la anulación espeja el cargo y deja la auditoría una sola vez",
      },
    },
  },
} as const satisfies Record<string, DeclaracionDeCasoDeUso>;
