import type { DeclaracionDeCasoDeUso } from "../../../capacidades/permisos/declaracion";

const ARCHIVO_DE_PAGOS_A_CUENTA = "test/integracion/compras-pago-a-cuenta.test.ts";
const ARCHIVO_DE_ANTICIPOS = "test/integracion/compras-anticipo.test.ts";
const ARCHIVO_DE_ANULAR_PAGOS_A_CUENTA = "test/integracion/compras-pago-a-cuenta-anular.test.ts";

/** Los casos de uso del pago a cuenta y el anticipo (CP-2a) con su acción y cómo se repiten (parte de `DECLARACIONES`, separada para no pasar del tope de líneas por archivo). */
export const DECLARACIONES_DE_PAGOS_A_CUENTA = {
  declararPagoACuenta: {
    accion: "comprobantes_de_proveedor.pagar",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: ARCHIVO_DE_PAGOS_A_CUENTA,
        it: "I1: el mismo pago a cuenta dos veces (misma clave) deja un pago, un asiento por clase, un egreso y una auditoría y devuelve yaExistia; con otro contenido, CLAVE_REUTILIZADA",
      },
    },
  },
  registrarAnticipoAProveedor: {
    accion: "comprobantes_de_proveedor.pagar",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: ARCHIVO_DE_ANTICIPOS,
        it: "I2: el doble clic en registrar el anticipo (misma clave) deja un solo anticipo, un solo crédito y una sola auditoría y devuelve yaExistia; con otro contenido, CLAVE_REUTILIZADA",
      },
    },
  },
  anularPagoACuenta: {
    accion: "comprobantes_de_proveedor.anular_pago",
    repeticion: {
      regla: "RECHAZA_LA_REPETICION",
      prueba: {
        archivo: ARCHIVO_DE_ANULAR_PAGOS_A_CUENTA,
        it: "I3: anular dos veces el mismo pago a cuenta deja un solo espejo y la segunda da PAGO_YA_ANULADO",
      },
    },
  },
} as const satisfies Record<string, DeclaracionDeCasoDeUso>;
