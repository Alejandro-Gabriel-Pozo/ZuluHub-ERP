import type { DeclaracionDeCasoDeUso } from "../../../capacidades/permisos/declaracion";

const ARCHIVO_DE_ADJUNTOS = "test/integracion/compras-adjuntos.test.ts";

/**
 * Los casos de uso de los adjuntos de Compras (0195) con su acción y cómo se repiten (parte de `DECLARACIONES`). La acción declarada es la MÍNIMA (cargar una factura); `guarda-de-adjuntos.ts` suma las del objetivo
 * (gasto, pago): un pago exige además `comprobantes_de_proveedor.pagar` y un gasto `gastos.registrar`. Dueño, 16/12/2026: adjunta quien tiene el permiso de cargar esa factura o de declarar ese pago (DEC-COM-192).
 */
export const DECLARACIONES_DE_ADJUNTOS = {
  pedirSubidaDeAdjunto: {
    accion: "comprobantes_de_proveedor.registrar",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: ARCHIVO_DE_ADJUNTOS,
        it: "I1: pedir la misma subida dos veces (mismo subidaId) deja una sola subida y devuelve yaExistia; con otro contenido, CLAVE_REUTILIZADA",
      },
    },
  },
  confirmarSubidaDeAdjunto: {
    accion: "comprobantes_de_proveedor.registrar",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: ARCHIVO_DE_ADJUNTOS,
        it: "I2: confirmar la misma subida dos veces (también a la vez) deja un solo adjunto y una sola auditoría y devuelve yaExistia",
      },
    },
  },
  anularAdjunto: {
    accion: "comprobantes_de_proveedor.registrar",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: ARCHIVO_DE_ADJUNTOS,
        it: "I3: anular dos veces el mismo adjunto (misma persona y motivo) deja un solo espejo y devuelve yaExistia; con otro motivo, ADJUNTO_YA_ANULADO; el anulado se sigue listando y bajando",
      },
    },
  },
  descargarAdjuntoRecibido: {
    accion: "pedidos_de_pago.ver",
    tambien: ["comprobantes_de_proveedor.pagar"],
    repeticion: {
      regla: "NO_APLICA",
      motivo:
        "Bajar un archivo no cambia ningún dato: cada pedido es un hecho y queda registrado quién y cuándo (`descargar-adjunto-recibido.ts`).",
      prueba: {
        archivo: "test/integracion/compras-adjuntos-de-respuestas.test.ts",
        it: "cada descarga queda registrada con quién la pidió; una rechazada no registra nada",
      },
    },
  },
} as const satisfies Record<string, DeclaracionDeCasoDeUso>;
