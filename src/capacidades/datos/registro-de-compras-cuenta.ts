import {
  ANULAR_EN_LA_CUENTA,
  DE_LA_CUENTA,
  FILA_DE_RETENCION,
  FILTROS_DE_RETENCIONES,
  HOJA_DE_COMPLETAR_DATOS,
  HOJA_DE_ANULAR_EN_LA_CUENTA,
  HOJA_DE_APLICAR_ANTICIPO,
  PAGAR_A_CUENTA,
  FACTURAS_A_ELEGIR,
  PANEL_DE_CUENTA,
} from "./del-pago-a-cuenta-de-compras";
import type { DefinicionDeDato } from "./tipos-de-datos";

/**
 * Los datos de la cuenta del proveedor (Compras CP-2c-1: «Pagar a cuenta» y «Registrar anticipo») del registro de datos (ver `registro.ts`), en su propio archivo (una línea en el registro por módulo): cómo se aplica el pago, las facturas
 * elegidas, las retenciones con los datos del certificado y el reparto del anticipo por sucursal. Los datos que ya existen (fecha, medio, importe del medio, caja, motivo del egreso y motivo del egreso) suman su consumidor
 * y su propósito en su archivo. Los largos y la forma de cada dato viven UNA vez en el dominio (`retencion.ts`, `reparto-del-gasto.ts`): la pantalla manda lo escrito y el servidor decide.
 */

const REQUIERE_COMPRAS = { modulo: "compras", estadoDeEmpresa: ["ACTIVE"] } as const;
const RETENCION = "src/modulos/compras/dominio/retencion.ts";
const PAGO_A_CUENTA = "src/modulos/compras/dominio/pago-a-cuenta.ts";
const REPARTO = "src/modulos/compras/dominio/reparto-del-gasto.ts";

export const DATOS_DE_COMPRAS_CUENTA = {
  "motivo-de-anulacion-de-pago-a-cuenta": {
    // La regla del motivo (1 a 500 caracteres, de una línea, con una letra) vive UNA vez en el dominio: toda anulación de compras usa la misma `motivoDeAnulacionDesdeTexto`.
    ficha: "src/modulos/compras/dominio/registrar-compra.ts",
    propositos: [
      DE_LA_CUENTA(
        "Motivo obligatorio de anular un pago a cuenta, un anticipo o una retención, o de deshacer la aplicación de un anticipo.",
      ),
      DE_LA_CUENTA("Motivo obligatorio de anular un ajuste manual del saldo de un proveedor."),
      DE_LA_CUENTA("Motivo obligatorio de anular un reintegro del proveedor."),
    ],
    consumidores: [HOJA_DE_ANULAR_EN_LA_CUENTA],
    ponerPor: [...ANULAR_EN_LA_CUENTA, "cuenta_de_proveedor.ajustar"],
    requiere: REQUIERE_COMPRAS,
  },
  "modo-de-aplicacion-del-pago-a-cuenta": {
    // Dos opciones cerradas: «La más antigua primero» (el servidor reparte por vencimiento) o «Elegir facturas»; la pantalla ofrece las dos y el servidor valida lo que llega.
    ficha: PAGO_A_CUENTA,
    propositos: [
      DE_LA_CUENTA(
        "Cómo se aplica un pago a cuenta a las facturas abiertas del proveedor: la más antigua primero, o las que se eligen.",
      ),
    ],
    consumidores: [PANEL_DE_CUENTA],
    ponerPor: PAGAR_A_CUENTA,
    requiere: REQUIERE_COMPRAS,
  },
  "factura-elegida-del-pago-a-cuenta": {
    ficha: PAGO_A_CUENTA,
    propositos: [
      DE_LA_CUENTA(
        "Qué facturas abiertas del proveedor cancela un pago a cuenta (modo «Elegir facturas»).",
      ),
    ],
    consumidores: [FACTURAS_A_ELEGIR],
    ponerPor: PAGAR_A_CUENTA,
    requiere: REQUIERE_COMPRAS,
  },
  "importe-de-factura-del-pago-a-cuenta": {
    ficha: PAGO_A_CUENTA,
    propositos: [
      DE_LA_CUENTA(
        "Cuánto de un pago a cuenta se aplica a cada factura elegida; que no pase de lo pendiente ni de lo pagado lo comprueba el servidor.",
      ),
    ],
    consumidores: [FACTURAS_A_ELEGIR],
    ponerPor: PAGAR_A_CUENTA,
    requiere: REQUIERE_COMPRAS,
  },
  "tipo-de-retencion-del-pago-a-cuenta": {
    ficha: RETENCION,
    propositos: [
      DE_LA_CUENTA(
        "Tipo de una retención practicada al pagar (lista cerrada: Ganancias, IVA, Ingresos Brutos, SUSS u Otra).",
      ),
    ],
    consumidores: [FILA_DE_RETENCION],
    ponerPor: PAGAR_A_CUENTA,
    requiere: REQUIERE_COMPRAS,
  },
  "descripcion-de-retencion-del-pago-a-cuenta": {
    ficha: RETENCION,
    propositos: [
      DE_LA_CUENTA("Descripción de una retención de tipo «Otra» (obligatoria solo con ese tipo)."),
    ],
    consumidores: [FILA_DE_RETENCION],
    ponerPor: PAGAR_A_CUENTA,
    requiere: REQUIERE_COMPRAS,
  },
  "importe-de-retencion-del-pago-a-cuenta": {
    ficha: RETENCION,
    propositos: [
      DE_LA_CUENTA(
        "Importe retenido, en pesos y mayor que cero: cancela deuda igual que lo transferido y no mueve caja ni banco.",
      ),
    ],
    consumidores: [FILA_DE_RETENCION],
    ponerPor: PAGAR_A_CUENTA,
    requiere: REQUIERE_COMPRAS,
  },
  "numero-de-certificado-de-retencion": {
    ficha: RETENCION,
    propositos: [
      DE_LA_CUENTA(
        "Número del certificado de una retención (opcional: solo se guarda, no se valida contra ARCA).",
      ),
    ],
    consumidores: [FILA_DE_RETENCION, HOJA_DE_COMPLETAR_DATOS],
    ponerPor: PAGAR_A_CUENTA,
    requiere: REQUIERE_COMPRAS,
  },
  "fecha-de-certificado-de-retencion": {
    ficha: RETENCION,
    propositos: [
      DE_LA_CUENTA("Fecha del certificado de una retención (opcional; no puede ser futura)."),
    ],
    consumidores: [FILA_DE_RETENCION, HOJA_DE_COMPLETAR_DATOS],
    ponerPor: PAGAR_A_CUENTA,
    requiere: REQUIERE_COMPRAS,
  },
  "regimen-de-retencion-del-pago-a-cuenta": {
    ficha: RETENCION,
    propositos: [DE_LA_CUENTA("Régimen o código de una retención (opcional; solo se guarda).")],
    consumidores: [FILA_DE_RETENCION, HOJA_DE_COMPLETAR_DATOS],
    ponerPor: PAGAR_A_CUENTA,
    requiere: REQUIERE_COMPRAS,
  },
  "base-de-retencion-del-pago-a-cuenta": {
    ficha: RETENCION,
    propositos: [
      DE_LA_CUENTA(
        "Base sobre la que se retuvo, en pesos (opcional; solo se guarda, no se calcula).",
      ),
    ],
    consumidores: [FILA_DE_RETENCION, HOJA_DE_COMPLETAR_DATOS],
    ponerPor: PAGAR_A_CUENTA,
    requiere: REQUIERE_COMPRAS,
  },
  "alicuota-de-retencion-del-pago-a-cuenta": {
    ficha: RETENCION,
    propositos: [
      DE_LA_CUENTA(
        "Alícuota de una retención, de 0 a 100 con hasta dos decimales (opcional; solo se guarda).",
      ),
    ],
    consumidores: [FILA_DE_RETENCION, HOJA_DE_COMPLETAR_DATOS],
    ponerPor: PAGAR_A_CUENTA,
    requiere: REQUIERE_COMPRAS,
  },
  "referencia-de-retencion-del-pago-a-cuenta": {
    ficha: RETENCION,
    propositos: [
      DE_LA_CUENTA(
        "Referencia libre de una retención (opcional; no cuenta para el aviso de datos faltantes).",
      ),
    ],
    consumidores: [FILA_DE_RETENCION, HOJA_DE_COMPLETAR_DATOS],
    ponerPor: PAGAR_A_CUENTA,
    requiere: REQUIERE_COMPRAS,
  },
  "sucursal-del-reparto-del-anticipo": {
    // Sin primitiva propia: es la elección de UNA sucursal del alcance (o «sin sucursal», administración central); el servidor valida que exista, sea de la empresa y esté en el alcance.
    ficha: REPARTO,
    propositos: [
      DE_LA_CUENTA(
        "Sucursal a la que se imputa una parte de un anticipo (o «sin sucursal»: administración central).",
      ),
    ],
    consumidores: [PANEL_DE_CUENTA],
    ponerPor: PAGAR_A_CUENTA,
    requiere: REQUIERE_COMPRAS,
  },
  "porcentaje-del-reparto-del-anticipo": {
    ficha: REPARTO,
    propositos: [
      DE_LA_CUENTA(
        "Porcentaje del anticipo que carga cada sucursal: hasta dos decimales y la suma tiene que ser 100; lo valida el servidor y la base.",
      ),
    ],
    consumidores: [PANEL_DE_CUENTA],
    ponerPor: PAGAR_A_CUENTA,
    requiere: REQUIERE_COMPRAS,
  },
  "motivo-de-completar-datos-de-retencion": {
    // La regla del motivo (1 a 500 caracteres, de una línea, con una letra) vive UNA vez en el dominio: toda anulación o corrección de compras usa la misma `motivoDeAnulacionDesdeTexto`.
    ficha: "src/modulos/compras/dominio/registrar-compra.ts",
    propositos: [
      DE_LA_CUENTA(
        "Motivo de completar los datos de una retención: obligatorio solo si pisa un dato ya informado.",
      ),
    ],
    consumidores: [HOJA_DE_COMPLETAR_DATOS],
    ponerPor: PAGAR_A_CUENTA,
    requiere: REQUIERE_COMPRAS,
  },
  "fecha-desde-de-retenciones-incompletas": {
    ficha: "src/modulos/compras/dominio/periodo-de-retenciones.ts",
    propositos: [
      DE_LA_CUENTA(
        "Primer día del período (por fecha del pago) del listado de retenciones con datos incompletos; sin fechas, el mes en curso.",
      ),
    ],
    consumidores: [FILTROS_DE_RETENCIONES],
    ponerPor: PAGAR_A_CUENTA,
    requiere: REQUIERE_COMPRAS,
  },
  "fecha-hasta-de-retenciones-incompletas": {
    ficha: "src/modulos/compras/dominio/periodo-de-retenciones.ts",
    propositos: [
      DE_LA_CUENTA(
        "Último día del período (por fecha del pago) del listado de retenciones con datos incompletos; el rango no pasa de 366 días.",
      ),
    ],
    consumidores: [FILTROS_DE_RETENCIONES],
    ponerPor: PAGAR_A_CUENTA,
    requiere: REQUIERE_COMPRAS,
  },
  "anticipo-a-aplicar": {
    // La elección de UN anticipo con algo pendiente entre los del proveedor del comprobante; el servidor vuelve a validar que sea de la empresa, del proveedor y que alcance.
    ficha: PAGO_A_CUENTA,
    propositos: [
      DE_LA_CUENTA(
        "Qué anticipo (saldo a favor del proveedor) se aplica contra una factura o un gasto; lo elige una persona.",
      ),
    ],
    consumidores: [HOJA_DE_APLICAR_ANTICIPO],
    ponerPor: PAGAR_A_CUENTA,
    requiere: REQUIERE_COMPRAS,
  },
  "factura-donde-aplicar-el-anticipo": {
    // La elección de UNA factura o gasto abierto del proveedor del anticipo; el servidor vuelve a validar proveedor, estado y alcance.
    ficha: PAGO_A_CUENTA,
    propositos: [
      DE_LA_CUENTA("En qué factura o gasto abierto se aplica un anticipo; lo elige una persona."),
    ],
    consumidores: [HOJA_DE_APLICAR_ANTICIPO],
    ponerPor: PAGAR_A_CUENTA,
    requiere: REQUIERE_COMPRAS,
  },
  "importe-de-aplicacion-de-anticipo": {
    ficha: "src/modulos/compras/dominio/aplicacion-de-anticipo.ts",
    propositos: [
      DE_LA_CUENTA(
        "Cuánto de un anticipo se aplica contra una factura o un gasto, en pesos y mayor que cero; no pasa de lo abierto del anticipo ni de lo pendiente (lo comprueba el servidor y la base).",
      ),
    ],
    consumidores: [HOJA_DE_APLICAR_ANTICIPO],
    ponerPor: PAGAR_A_CUENTA,
    requiere: REQUIERE_COMPRAS,
  },
} as const satisfies Readonly<Record<string, DefinicionDeDato>>;
