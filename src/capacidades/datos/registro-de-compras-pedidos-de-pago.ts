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

const DE_LA_CUENTA = (para: string) => ({
  para,
  fuente:
    "Pedernal-docs, `11-especificaciones/decisiones-del-dueno-2026-11.md` filas 173 y 174 (delegación de textos y pantallas); plan de etapa 1 de Pagos: DEC-COM-250, DEC-COM-251 y DEC-COM-252; quién: gerente y administrador (`cuentas_bancarias.gestionar`)",
});
const DE_LA_FICHA_DEL_PROVEEDOR = {
  consumidores: [
    "apps/web/ui/plantillas/compras/proveedor/FormulariosDeCuentaBancaria.cliente.tsx",
  ],
  ponerPor: ["cuentas_bancarias.gestionar"],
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
  "titular-de-la-cuenta-bancaria": {
    ficha: "src/modulos/compras/dominio/cuenta-bancaria.ts",
    propositos: [DE_LA_CUENTA("Titular de la cuenta a la que se le transfiere al proveedor.")],
    ...DE_LA_FICHA_DEL_PROVEEDOR,
  },
  "cuit-del-titular-de-la-cuenta": {
    ficha: "src/modulos/compras/dominio/cuenta-bancaria.ts",
    propositos: [
      DE_LA_CUENTA(
        "CUIT del titular de la cuenta; se compara con el del proveedor y avisa si difiere.",
      ),
    ],
    ...DE_LA_FICHA_DEL_PROVEEDOR,
  },
  "banco-de-la-cuenta-bancaria": {
    ficha: "src/modulos/compras/dominio/cuenta-bancaria.ts",
    propositos: [DE_LA_CUENTA("Banco de la cuenta del proveedor.")],
    ...DE_LA_FICHA_DEL_PROVEEDOR,
  },
  "cbu-del-proveedor": {
    ficha: "src/modulos/compras/dominio/cuenta-bancaria.ts",
    propositos: [
      DE_LA_CUENTA(
        "CBU al que se le transfiere al proveedor; viaja en el correo del pedido de pago.",
      ),
    ],
    ...DE_LA_FICHA_DEL_PROVEEDOR,
  },
  "alias-de-la-cuenta-bancaria": {
    ficha: "src/modulos/compras/dominio/cuenta-bancaria.ts",
    propositos: [DE_LA_CUENTA("Alias de la cuenta, referencia opcional.")],
    ...DE_LA_FICHA_DEL_PROVEEDOR,
  },
  "contacto-con-el-que-se-confirmo-el-cbu": {
    ficha: "src/modulos/compras/dominio/cuenta-bancaria.ts",
    propositos: [DE_LA_CUENTA("Con qué contacto de la ficha se confirmó el CBU.")],
    ...DE_LA_FICHA_DEL_PROVEEDOR,
  },
  "quien-aviso-del-problema-del-cbu": {
    ficha: "src/modulos/compras/dominio/cuenta-bancaria.ts",
    propositos: [DE_LA_CUENTA("Quién avisó que el CBU tiene un problema.")],
    ...DE_LA_FICHA_DEL_PROVEEDOR,
  },
  "que-dijo-sobre-el-cbu": {
    ficha: "src/modulos/compras/dominio/cuenta-bancaria.ts",
    propositos: [DE_LA_CUENTA("Qué dijo quien avisó del problema del CBU.")],
    ...DE_LA_FICHA_DEL_PROVEEDOR,
  },
  "como-se-hablo-para-confirmar-el-cbu": {
    ficha: "src/modulos/compras/dominio/cuenta-bancaria.ts",
    propositos: [DE_LA_CUENTA("Cómo se habló con el proveedor al confirmar su CBU.")],
    ...DE_LA_FICHA_DEL_PROVEEDOR,
  },
  "quien-atendio-al-confirmar-el-cbu": {
    ficha: "src/modulos/compras/dominio/cuenta-bancaria.ts",
    propositos: [DE_LA_CUENTA("Nombre de quien atendió al confirmar el CBU.")],
    ...DE_LA_FICHA_DEL_PROVEEDOR,
  },
  "fecha-en-que-se-hablo-del-cbu": {
    ficha: "src/modulos/compras/dominio/cuenta-bancaria.ts",
    propositos: [DE_LA_CUENTA("Día en que se habló para confirmar el CBU.")],
    ...DE_LA_FICHA_DEL_PROVEEDOR,
  },
  "de-donde-salio-el-contacto-del-proveedor": {
    ficha: "src/modulos/compras/dominio/cuenta-bancaria.ts",
    propositos: [
      DE_LA_CUENTA("De dónde salió el contacto, en la primera confirmación del proveedor."),
    ],
    ...DE_LA_FICHA_DEL_PROVEEDOR,
  },
  "detalle-de-donde-salio-el-contacto": {
    ficha: "src/modulos/compras/dominio/cuenta-bancaria.ts",
    propositos: [DE_LA_CUENTA("Detalle de dónde salió el contacto cuando se elige «Otro».")],
    ...DE_LA_FICHA_DEL_PROVEEDOR,
  },
  "si-el-pago-es-el-del-pedido": {
    ficha: "src/modulos/compras/casos-de-uso/pagos.ts",
    propositos: [
      DE_LA_CUENTA("Si el pago que se registra es el del pedido en el que está la factura."),
    ],
    consumidores: [
      "apps/web/ui/plantillas/compras/pago/FormularioDeDeclararPago.cliente.tsx",
      "apps/web/ui/plantillas/compras/cuenta/PreguntasDelPedido.cliente.tsx",
    ],
    ponerPor: ["comprobantes_de_proveedor.pagar"],
    requiere: { modulo: "compras", estadoDeEmpresa: ["ACTIVE"] },
  },
} as const satisfies Readonly<Record<string, DefinicionDeDato>>;
