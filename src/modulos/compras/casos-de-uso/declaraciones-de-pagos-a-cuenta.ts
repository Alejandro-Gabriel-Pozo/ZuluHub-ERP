import type { DeclaracionDeCasoDeUso } from "../../../capacidades/permisos/declaracion";

const ARCHIVO_DE_PAGOS_A_CUENTA = "test/integracion/compras-pago-a-cuenta.test.ts";
const ARCHIVO_DE_ANTICIPOS = "test/integracion/compras-anticipo.test.ts";
const ARCHIVO_DE_ANULAR_PAGOS_A_CUENTA = "test/integracion/compras-pago-a-cuenta-anular.test.ts";
const ARCHIVO_DE_APLICAR = "test/integracion/compras-anticipo-aplicar.test.ts";
const ARCHIVO_DE_RETENCIONES = "test/integracion/compras-retenciones.test.ts";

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
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: ARCHIVO_DE_ANULAR_PAGOS_A_CUENTA,
        it: "I3: anular dos veces el mismo pago a cuenta (misma clave) deja un solo espejo y devuelve yaExistia; con otra clave, PAGO_YA_ANULADO; con la misma clave y otro motivo, CLAVE_REUTILIZADA",
      },
    },
  },
  aplicarAnticipoAFactura: {
    accion: "comprobantes_de_proveedor.pagar",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: ARCHIVO_DE_APLICAR,
        it: "I4: aplicar el mismo anticipo dos veces (misma clave) deja una sola aplicación y una sola auditoría y devuelve yaExistia; con otro contenido, CLAVE_REUTILIZADA",
      },
    },
  },
  deshacerAplicacionDeAnticipo: {
    accion: "comprobantes_de_proveedor.anular_pago",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: ARCHIVO_DE_APLICAR,
        it: "I5: deshacer la misma aplicación dos veces (misma clave) deshace una sola vez y devuelve yaExistia; con otro contenido, CLAVE_REUTILIZADA",
      },
    },
  },
  anularRetencionDePago: {
    accion: "comprobantes_de_proveedor.anular_pago",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: ARCHIVO_DE_RETENCIONES,
        it: "I6: anular dos veces la misma retención (misma clave) deja un solo espejo y devuelve yaExistia; con otra clave, RETENCION_YA_ANULADA; la misma clave sobre otra retención, CLAVE_REUTILIZADA",
      },
    },
  },
  completarDatosDeRetencion: {
    accion: "comprobantes_de_proveedor.pagar",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: ARCHIVO_DE_RETENCIONES,
        it: "I7: completar los datos dos veces (misma clave) deja una sola versión y una sola auditoría y devuelve yaExistia; con otro contenido, CLAVE_REUTILIZADA",
      },
    },
  },
} as const satisfies Record<string, DeclaracionDeCasoDeUso>;
