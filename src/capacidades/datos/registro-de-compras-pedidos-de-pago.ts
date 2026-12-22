import type { DefinicionDeDato } from "./tipos-de-datos";

/**
 * El dato de «Elegir a quién se piden los pagos» (pedido de pago a Administración) del registro de datos (ver `registro.ts`), en su propio archivo (una línea en el registro por módulo, sin pisar a los demás).
 * Quién lo pone: gerente y administrador (`pedidos_de_pago.configurar`, DEC-COM-198). Qué dirección es válida lo decide el servidor (`destinatario-de-pedidos.ts`, el mismo conjunto que el CHECK de la base).
 */
const FORMULARIO_DE_PEDIR_PAGO =
  "apps/web/ui/plantillas/compras/pedidos-de-pago/FormularioDePedirPago.cliente.tsx";
const DE_PEDIR_EL_PAGO = (para: string) => ({
  para,
  fuente:
    "Pedernal-docs, `11-especificaciones/decisiones-del-dueno-2026-11.md` filas 173 y 174 (delegación de textos y pantallas, textos ya aprobados reutilizados); quién: gerente y administrador (`pedidos_de_pago.enviar`, DEC-COM-198); DEC-COM-196",
});
const DEL_PEDIDO = {
  consumidores: [FORMULARIO_DE_PEDIR_PAGO],
  ponerPor: ["pedidos_de_pago.enviar"],
  requiere: { modulo: "compras", estadoDeEmpresa: ["ACTIVE"] },
} as const;

export const DATOS_DE_COMPRAS_PEDIDOS_DE_PAGO = {
  "factura-elegida-del-pedido-de-pago": {
    ficha: "src/modulos/compras/casos-de-uso/pedibilidad.ts",
    propositos: [DE_PEDIR_EL_PAGO("Qué facturas del proveedor entran en el pedido de pago.")],
    ...DEL_PEDIDO,
  },
  "importe-a-pedir-de-una-factura": {
    // El tope (lo que se debe) lo decide el servidor bajo el bloqueo de la factura.
    ficha: "src/modulos/compras/casos-de-uso/enviar-pedido-de-pago.ts",
    propositos: [
      DE_PEDIR_EL_PAGO("Cuánto se pide pagar de cada factura elegida, hasta lo pendiente."),
    ],
    ...DEL_PEDIDO,
  },
  "nota-del-pedido-de-pago": {
    ficha: "src/modulos/compras/dominio/destinatario-de-pedidos.ts",
    propositos: [DE_PEDIR_EL_PAGO("Nota opcional que viaja en el correo del pedido de pago.")],
    ...DEL_PEDIDO,
  },
  "destinatario-de-pedidos-de-pago": {
    ficha: "src/modulos/compras/dominio/destinatario-de-pedidos.ts",
    propositos: [
      {
        para: "Dirección de correo de Administración a la que se envían los pedidos de pago; una sola vigente por empresa, las anteriores quedan guardadas.",
        fuente:
          "Pedernal-docs, `11-especificaciones/decisiones-del-dueno-2026-11.md` filas 173 y 174 (delegación de textos y pantallas); quién elige el destinatario: gerente y administrador (DEC-COM-198, dueño 17/12/2026); textos ya aprobados reutilizados",
      },
    ],
    consumidores: [
      "apps/web/ui/plantillas/compras/pedidos-de-pago/FormularioDelDestinatario.cliente.tsx",
    ],
    ponerPor: ["pedidos_de_pago.configurar"],
    requiere: { modulo: "compras", estadoDeEmpresa: ["ACTIVE"] },
  },
} as const satisfies Readonly<Record<string, DefinicionDeDato>>;
