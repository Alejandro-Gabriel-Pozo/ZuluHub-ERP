import type { DefinicionDeDato } from "./tipos-de-datos";

/**
 * El dato de «Elegir a quién se piden los pagos» (pedido de pago a Administración) del registro de datos (ver `registro.ts`), en su propio archivo (una línea en el registro por módulo, sin pisar a los demás).
 * Quién lo pone: gerente y administrador (`pedidos_de_pago.configurar`, DEC-COM-198). Qué dirección es válida lo decide el servidor (`destinatario-de-pedidos.ts`, el mismo conjunto que el CHECK de la base).
 */
export const DATOS_DE_COMPRAS_PEDIDOS_DE_PAGO = {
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
