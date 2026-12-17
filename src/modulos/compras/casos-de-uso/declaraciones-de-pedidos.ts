import type { DeclaracionDeCasoDeUso } from "../../../capacidades/permisos/declaracion";

const ARCHIVO_DE_PEDIDOS = "test/integracion/compras-pedidos.test.ts";

/**
 * Los casos de uso del pedido de pago a Administración por correo (0196, DEC-COM-196) con su acción y cómo se repiten (parte de `DECLARACIONES`). Las cuatro acciones las traen el gerente y el administrador (PROVISIONAL, a confirmar por el dueño) y las
 * dos escrituras exigen además alcance sobre TODAS las sucursales (SUPUESTO (DEC-COM-196): la deuda es de la empresa; falla cerrado).
 */
export const DECLARACIONES_DE_PEDIDOS = {
  configurarDestinatarioDePedidos: {
    accion: "pedidos_de_pago.configurar",
    repeticion: {
      regla: "SIN_CAMBIOS",
      prueba: {
        archivo: ARCHIVO_DE_PEDIDOS,
        it: "I1: configurar dos veces la misma dirección (también a la vez) deja una sola versión y devuelve yaExistia; con otra dirección agrega la versión siguiente",
      },
    },
  },
  enviarPedidoDePago: {
    accion: "pedidos_de_pago.enviar",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: ARCHIVO_DE_PEDIDOS,
        it: "I2: enviar el mismo pedido dos veces (misma clave, también a la vez) deja un pedido, un trabajo y una auditoría y devuelve yaExistia; con otro contenido, PEDIDO_DE_PAGO_CLAVE_REUTILIZADA",
      },
    },
  },
  anularPedidoDePago: {
    accion: "pedidos_de_pago.anular",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: ARCHIVO_DE_PEDIDOS,
        it: "I3: anular dos veces el mismo pedido (misma persona y motivo, también a la vez) deja un solo espejo y devuelve yaExistia; con otro motivo, PEDIDO_DE_PAGO_YA_ANULADO",
      },
    },
  },
} as const satisfies Record<string, DeclaracionDeCasoDeUso>;
