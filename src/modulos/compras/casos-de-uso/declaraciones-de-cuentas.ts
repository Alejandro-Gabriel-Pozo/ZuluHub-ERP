import type { DeclaracionDeCasoDeUso } from "../../../capacidades/permisos/declaracion";

const ARCHIVO = "test/integracion/compras-cuentas-bancarias.test.ts";

/** Las escrituras de la cuenta del proveedor (0281): una sola acción, delegable, y cómo se repite cada una sin duplicar. */
export const DECLARACIONES_DE_CUENTAS_BANCARIAS = {
  cargarCuentaBancaria: {
    accion: "cuentas_bancarias.gestionar",
    repeticion: {
      regla: "SIN_CAMBIOS",
      prueba: {
        archivo: ARCHIVO,
        it: "C1: cargar dos veces la misma cuenta (también a la vez) deja una sola versión; dos cuentas distintas a la vez, entra una",
      },
    },
  },
  confirmarCuentaBancaria: {
    accion: "cuentas_bancarias.gestionar",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: ARCHIVO,
        it: "C2: confirmar dos veces (también a la vez) deja una confirmación y una auditoría",
      },
    },
  },
  marcarCuentaConProblema: {
    accion: "cuentas_bancarias.gestionar",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: ARCHIVO,
        it: "C3: marcar dos veces (también a la vez) deja un aviso; con problema el pedido sale con «CBU pendiente»",
      },
    },
  },
  enviarDatosDeTransferencia: {
    accion: "cuentas_bancarias.gestionar",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: ARCHIVO,
        it: "C6: enviar los datos de transferencia dos veces (también a la vez) encola un solo mail, con el mismo asunto; no si ya salieron con el pedido",
      },
    },
  },
  reintentarAvisoDeCambio: {
    accion: "pedidos_de_pago.enviar",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: ARCHIVO,
        it: "C7: cada cambio de una factura pedida se avisa una vez, con el mismo asunto; reintentar un aviso fallido no lo duplica; con respuesta con archivo sale igual y queda la alerta",
      },
    },
  },
  reenviarPedidoDePago: {
    accion: "pedidos_de_pago.enviar",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: ARCHIVO,
        it: "C5: reenviar un pedido rebotado dos veces (también a la vez) encola un solo mail; sin rebote, no se reenvía",
      },
    },
  },
} as const satisfies Record<string, DeclaracionDeCasoDeUso>;
