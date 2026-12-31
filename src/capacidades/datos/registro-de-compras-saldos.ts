import { DE_LA_CUENTA } from "./del-pago-a-cuenta-de-compras";
import type { DefinicionDeDato } from "./tipos-de-datos";

/**
 * Los datos de «Ajustar saldo» de la cuenta del proveedor (Compras CP-5b) y de «Recuperar saldo a favor» (CP-4a) del registro de datos (ver `registro.ts`), en su propio archivo (una línea en el registro por módulo): la dirección («Debemos más»
 * o «Debemos menos»), el importe, el motivo, y la sucursal y el porcentaje de cada parte del reparto; y, del reintegro, el saldo elegido, el medio, el importe, la fecha y el motivo. Los largos y la forma de cada dato viven UNA vez en el dominio (`ajuste-de-saldo.ts`, `reparto-del-gasto.ts`, `registrar-compra.ts`): la pantalla manda lo
 * escrito y el servidor decide. Los consumidores son la hoja de ajustar, la de recuperar un saldo y la de anular (que reutiliza el motivo de anulación de la cuenta).
 */

const REQUIERE_COMPRAS = { modulo: "compras", estadoDeEmpresa: ["ACTIVE"] } as const;
/** Ajustar y anular un ajuste piden el mismo permiso (gerente y administrador). */
const AJUSTAR = ["cuenta_de_proveedor.ajustar"] as const;
const AJUSTE = "src/modulos/compras/dominio/ajuste-de-saldo.ts";
const REPARTO = "src/modulos/compras/dominio/reparto-del-gasto.ts";
const HOJA_DE_AJUSTAR = "apps/web/ui/plantillas/compras/cuenta/HojaDeAjustarSaldo.cliente.tsx";
/** Recuperar un saldo a favor pide el permiso de pagar (gerente y administrador). */
const RECUPERAR = ["comprobantes_de_proveedor.pagar"] as const;
const REINTEGRO = "src/modulos/compras/dominio/reintegro-de-proveedor.ts";
const HOJA_DE_RECUPERAR = "apps/web/ui/plantillas/compras/cuenta/HojaDeRecuperarSaldo.cliente.tsx";

const DEVOLUCION = "src/modulos/compras/casos-de-uso/devolver-el-efectivo.ts";
const ELECCION_DE_DEVOLUCION =
  "apps/web/ui/plantillas/compras/pago/useDevolucionEnCaja.cliente.tsx";
const ANULAR_PAGO = ["comprobantes_de_proveedor.anular_pago"] as const;

export const DATOS_DE_COMPRAS_SALDOS = {
  "direccion-del-ajuste-de-saldo": {
    // Dos opciones cerradas: «Debemos más» (suma a lo que se debe) o «Debemos menos»; la lista vive en el dominio y el servidor rechaza cualquier otra.
    ficha: AJUSTE,
    propositos: [
      DE_LA_CUENTA(
        "Si el ajuste manual del saldo de un proveedor suma a lo que se le debe o lo reduce.",
      ),
    ],
    consumidores: [HOJA_DE_AJUSTAR],
    ponerPor: AJUSTAR,
    requiere: REQUIERE_COMPRAS,
  },
  "importe-del-ajuste-de-saldo": {
    ficha: AJUSTE,
    propositos: [
      DE_LA_CUENTA(
        "De cuánto es el ajuste manual del saldo de un proveedor: mayor que cero y dentro del tope de un asiento; el sentido lo da la dirección. Lo valida el servidor.",
      ),
    ],
    consumidores: [HOJA_DE_AJUSTAR],
    ponerPor: AJUSTAR,
    requiere: REQUIERE_COMPRAS,
  },
  "motivo-del-ajuste-de-saldo": {
    // La regla del motivo (1 a 500 caracteres, de una línea, con una letra) vive UNA vez en el dominio: la misma `motivoDeAnulacionDesdeTexto` que toda anulación de compras.
    ficha: "src/modulos/compras/dominio/registrar-compra.ts",
    propositos: [
      DE_LA_CUENTA(
        "Por qué se ajusta a mano el saldo de un proveedor: obligatorio siempre; queda en el estado de cuenta con quién y cuándo.",
      ),
    ],
    consumidores: [HOJA_DE_AJUSTAR],
    ponerPor: AJUSTAR,
    requiere: REQUIERE_COMPRAS,
  },
  "sucursal-del-reparto-del-ajuste-de-saldo": {
    // Sin primitiva propia: es la elección de UNA sucursal (o «sin sucursal», administración central); el servidor valida que exista, sea de la empresa y esté activa.
    ficha: REPARTO,
    propositos: [
      DE_LA_CUENTA(
        "Sucursal a la que se imputa una parte de un ajuste manual del saldo (o «sin sucursal»: administración central).",
      ),
    ],
    consumidores: [HOJA_DE_AJUSTAR],
    ponerPor: AJUSTAR,
    requiere: REQUIERE_COMPRAS,
  },
  "porcentaje-del-reparto-del-ajuste-de-saldo": {
    ficha: REPARTO,
    propositos: [
      DE_LA_CUENTA(
        "Porcentaje del ajuste que carga cada sucursal: hasta dos decimales y la suma tiene que ser 100; lo valida el servidor y la base.",
      ),
    ],
    consumidores: [HOJA_DE_AJUSTAR],
    ponerPor: AJUSTAR,
    requiere: REQUIERE_COMPRAS,
  },
  "credito-del-reintegro-de-proveedor": {
    // Un saldo a favor de los que ofrece la lectura del servidor (anticipo, excedente de un pago o nota de crédito sin aplicar): viaja como `tipo:id:orden`; el servidor vuelve a comprobar que sea del proveedor y reintegrable.
    ficha: REINTEGRO,
    propositos: [
      DE_LA_CUENTA(
        "De qué saldo a favor del proveedor es lo que devolvió (anticipo, excedente de un pago o nota de crédito sin aplicar); el más antiguo viene elegido.",
      ),
    ],
    consumidores: [HOJA_DE_RECUPERAR],
    ponerPor: RECUPERAR,
    requiere: REQUIERE_COMPRAS,
  },
  "medio-del-reintegro-de-proveedor": {
    // La lista cerrada vive UNA vez, en el dominio de pagos (`MEDIOS_DE_PAGO`); el efectivo entra a una caja abierta (CP-4b) y el servidor lo exige con su caja.
    ficha: "src/modulos/compras/dominio/pago.ts",
    propositos: [
      DE_LA_CUENTA(
        "Con qué medio devolvió la plata el proveedor (lista cerrada; el efectivo, solo si hay una caja abierta adonde entre y con la caja elegida).",
      ),
    ],
    consumidores: [HOJA_DE_RECUPERAR],
    ponerPor: RECUPERAR,
    requiere: REQUIERE_COMPRAS,
  },
  "caja-donde-entra-la-anulacion": {
    // Que la caja exista, esté abierta, sea de la sucursal del efectivo que salió y esté en el alcance de quien anula lo decide el servidor (el ingreso de Caja).
    ficha: DEVOLUCION,
    propositos: [
      DE_LA_CUENTA(
        "Caja abierta donde entra el efectivo al anular un pago cuya caja ya cerró (solo en ese caso, y obligatoria).",
      ),
    ],
    consumidores: [ELECCION_DE_DEVOLUCION],
    ponerPor: ANULAR_PAGO,
    requiere: REQUIERE_COMPRAS,
  },
  "caja-del-reintegro-de-proveedor": {
    // Que la caja exista, esté abierta, sea de una sucursal dentro del alcance de quien registra y tenga la sesión abierta lo decide el servidor (el ingreso de Caja); la pantalla ofrece las abiertas que ya lee el pago a cuenta.
    ficha: REINTEGRO,
    propositos: [
      DE_LA_CUENTA(
        "Caja abierta a la que entra el efectivo que devolvió el proveedor (solo con el medio efectivo, y obligatoria).",
      ),
    ],
    consumidores: [HOJA_DE_RECUPERAR],
    ponerPor: RECUPERAR,
    requiere: REQUIERE_COMPRAS,
  },
  "importe-del-reintegro-de-proveedor": {
    ficha: REINTEGRO,
    propositos: [
      DE_LA_CUENTA(
        "Cuánto devolvió el proveedor del saldo a favor: mayor que cero y hasta lo que ese saldo tiene abierto. Lo valida el servidor.",
      ),
    ],
    consumidores: [HOJA_DE_RECUPERAR],
    ponerPor: RECUPERAR,
    requiere: REQUIERE_COMPRAS,
  },
  "fecha-del-reintegro-de-proveedor": {
    // Que la fecha sea real y no futura (el «hoy» de Argentina) lo decide el servidor; la pantalla solo ofrece la de hoy y tope en hoy como ayuda.
    ficha: "src/primitivas/tiempo/fecha-civil.ts",
    propositos: [
      DE_LA_CUENTA(
        "Fecha en que el proveedor devolvió la plata (por defecto, hoy; no puede ser futura).",
      ),
    ],
    consumidores: [HOJA_DE_RECUPERAR],
    ponerPor: RECUPERAR,
    requiere: REQUIERE_COMPRAS,
  },
  "motivo-del-reintegro-de-proveedor": {
    // La regla del motivo (1 a 500 caracteres, de una línea, con una letra) vive UNA vez en el dominio: la misma `motivoDeAnulacionDesdeTexto` que toda anulación de compras.
    ficha: "src/modulos/compras/dominio/registrar-compra.ts",
    propositos: [
      DE_LA_CUENTA(
        "Por qué devolvió la plata el proveedor: obligatorio siempre; queda en el reintegro con quién y cuándo.",
      ),
    ],
    consumidores: [HOJA_DE_RECUPERAR],
    ponerPor: RECUPERAR,
    requiere: REQUIERE_COMPRAS,
  },
} as const satisfies Readonly<Record<string, DefinicionDeDato>>;
