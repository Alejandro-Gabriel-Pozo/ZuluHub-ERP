import type { DeclaracionDeCasoDeUso } from "../../../capacidades/permisos/declaracion";

const ARCHIVO = "test/integracion/compras-cuentas-del-proveedor.test.ts";

/** Las escrituras de la cuenta del proveedor (0281): una sola acción, delegable, y cómo se repite cada una sin duplicar. */
export const DECLARACIONES_DE_CUENTAS = {
  cargarCuentaDelProveedor: {
    accion: "cuentas_de_proveedor.gestionar",
    repeticion: {
      regla: "SIN_CAMBIOS",
      prueba: {
        archivo: ARCHIVO,
        it: "C1: cargar dos veces la misma cuenta (también a la vez) deja una sola versión; dos cuentas distintas a la vez, entra una",
      },
    },
  },
  confirmarCuentaDelProveedor: {
    accion: "cuentas_de_proveedor.gestionar",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: ARCHIVO,
        it: "C2: confirmar dos veces (también a la vez) deja una confirmación y una auditoría",
      },
    },
  },
  marcarCuentaConProblema: {
    accion: "cuentas_de_proveedor.gestionar",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: ARCHIVO,
        it: "C3: marcar dos veces (también a la vez) deja un aviso; con problema no sale un pedido nuevo",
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
