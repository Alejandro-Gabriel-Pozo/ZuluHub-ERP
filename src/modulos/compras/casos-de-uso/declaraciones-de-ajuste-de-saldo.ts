import type { DeclaracionDeCasoDeUso } from "../../../capacidades/permisos/declaracion";

const ARCHIVO_DE_AJUSTES = "test/integracion/compras-ajuste-de-saldo.test.ts";

/** Los casos de uso del ajuste manual del saldo de un proveedor (CP-5) con su acción y cómo se repiten (parte de `DECLARACIONES`, separada para no pasar del tope de líneas por archivo). */
export const DECLARACIONES_DE_AJUSTE_DE_SALDO = {
  ajustarSaldoDeProveedor: {
    accion: "cuenta_de_proveedor.ajustar",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: ARCHIVO_DE_AJUSTES,
        it: "I1: el mismo ajuste dos veces (misma clave) deja un asiento y una auditoría y devuelve yaExistia; con otro contenido, CLAVE_REUTILIZADA",
      },
    },
  },
  anularAjusteDeSaldo: {
    accion: "cuenta_de_proveedor.ajustar",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: ARCHIVO_DE_AJUSTES,
        it: "I2: anular dos veces el mismo ajuste (misma clave) deja un solo espejo y devuelve yaExistia; con otra clave, AJUSTE_YA_ANULADO; con la misma clave y otro motivo, CLAVE_REUTILIZADA",
      },
    },
  },
} as const satisfies Record<string, DeclaracionDeCasoDeUso>;
