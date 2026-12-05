import { DE_LA_CUENTA } from "./del-pago-a-cuenta-de-compras";
import type { DefinicionDeDato } from "./tipos-de-datos";

/**
 * Los datos de «Ajustar saldo» de la cuenta del proveedor (Compras CP-5b) del registro de datos (ver `registro.ts`), en su propio archivo (una línea en el registro por módulo): la dirección («Debemos más» o «Debemos menos»), el
 * importe, el motivo, y la sucursal y el porcentaje de cada parte del reparto. Los largos y la forma de cada dato viven UNA vez en el dominio (`ajuste-de-saldo.ts`, `reparto-del-gasto.ts`, `registrar-compra.ts`): la pantalla manda lo
 * escrito y el servidor decide. Los consumidores son la hoja de ajustar y la de anular un ajuste (que reutiliza el motivo de anulación de la cuenta).
 */

const REQUIERE_COMPRAS = { modulo: "compras", estadoDeEmpresa: ["ACTIVE"] } as const;
/** Ajustar y anular un ajuste piden el mismo permiso (gerente y administrador). */
const AJUSTAR = ["cuenta_de_proveedor.ajustar"] as const;
const AJUSTE = "src/modulos/compras/dominio/ajuste-de-saldo.ts";
const REPARTO = "src/modulos/compras/dominio/reparto-del-gasto.ts";
const HOJA_DE_AJUSTAR = "apps/web/ui/plantillas/compras/cuenta/HojaDeAjustarSaldo.cliente.tsx";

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
} as const satisfies Readonly<Record<string, DefinicionDeDato>>;
