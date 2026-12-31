import type { DeclaracionDeCasoDeUso } from "../../../capacidades/permisos/declaracion";

const ARCHIVO_DE_PEDIDOS = "test/integracion/compras-pedidos.test.ts";

/**
 * Los casos de uso del pedido de pago a Administración por correo (0196, DEC-COM-196) con su acción y cómo se repiten (parte de `DECLARACIONES`). Las cuatro acciones las traen el gerente y el administrador (DEC-COM-198, confirmado por el dueño) y las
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
  // DEC-COM-282: reemplaza un pedido frenado por un pago; exige además el permiso de anular.
  actualizarPedidoDePago: {
    accion: "pedidos_de_pago.enviar",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: ARCHIVO_DE_PEDIDOS,
        it: "C2: actualizar el importe dos veces (también a la vez) anula el viejo una vez y crea un solo pedido; si el nuevo no entra, el viejo queda como estaba",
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
  // DEC-COM-276: quien pide pagos asienta que lo mandó por su cuenta.
  marcarPedidoPorOtroMedio: {
    accion: "pedidos_de_pago.enviar",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: ARCHIVO_DE_PEDIDOS,
        it: "0336: marcar enviado por otro medio dos veces (también a la vez) deja una marca y una auditoría; solo lo que el sistema no manda, sin anular y de la empresa",
      },
    },
  },
  // Bajar el pedido lleva el CBU: es de quien pide pagos.
  leerPedidoParaDescargar: {
    accion: "pedidos_de_pago.enviar",
    repeticion: {
      regla: "NO_APLICA",
      motivo: "solo lee: no escribe nada, repetir devuelve el mismo texto",
      prueba: {
        archivo: ARCHIVO_DE_PEDIDOS,
        it: "0336: el texto para descargar lo lee solo quien pide pagos de esa empresa, sin escribir, y no sale de un pedido anulado",
      },
    },
  },
  // DEC-COM-205: cerrar un pedido usa el permiso de anular (gerente y administrador).
  cerrarPedidoDePago: {
    accion: "pedidos_de_pago.anular",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: ARCHIVO_DE_PEDIDOS,
        it: "I4: cerrar dos veces el mismo pedido (también a la vez, también otra persona) deja una sola fila y una sola auditoría y devuelve yaExistia",
      },
    },
  },
} as const satisfies Record<string, DeclaracionDeCasoDeUso>;
