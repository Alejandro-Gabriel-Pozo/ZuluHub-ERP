import {
  AJUSTAR_UNA_IMPUTACION,
  ANULAR_EL_GASTO,
  ANULAR_UN_GASTO,
  ANULAR_UNA_MARCA,
  DE_LA_MARCA_DE_UNA_SALIDA,
  DEL_AJUSTE_O_LA_ANULACION_DEL_GASTO,
  DEL_GASTO,
  FORMA_DEL_REPARTO,
  MARCAR_UNA_SALIDA,
  NUEVO_GASTO,
  PANTALLA_DE_AJUSTAR_IMPUTACION,
  REGISTRAR_UN_GASTO,
  SALIDAS_DEL_GASTO,
} from "./del-gasto-de-compras";
import type { DefinicionDeDato } from "./tipos-de-datos";

/**
 * Los datos de «Nuevo gasto» (Compras GS-2) del registro de datos (ver `registro.ts`), en su propio archivo (una línea en el registro por módulo): el rubro, el neto, el período y el porcentaje de la imputación
 * por sucursal. Los datos de la factura que ya existen (tipo, punto de venta, número, fecha, vencimiento, percepciones, total según la factura, CUIT y alícuota) los pide también el bloque del gasto: cada uno suma
 * su propósito y sus consumidores en su archivo (`registro-de-compras-factura-y-pago.ts`) con las constantes de `del-gasto-de-compras.ts`. Lo pone gerente o administrador (`gastos.registrar`). Cada regla vive UNA vez en su primitiva o
 * en el dominio; la pantalla manda lo escrito y el servidor decide.
 */

const REQUIERE_COMPRAS = { modulo: "compras", estadoDeEmpresa: ["ACTIVE"] } as const;

export const DATOS_DE_COMPRAS_GASTOS = {
  "rubro-del-renglon-de-gasto": {
    // Sin primitiva propia: es la elección de UN rubro activo entre los de la empresa; el servidor vuelve a validar que exista, sea de la empresa y esté activo.
    ficha: "src/primitivas/texto/nombre-de-rubro-de-gasto.ts",
    propositos: [
      DEL_GASTO(
        "Rubro con el que se imputa cada renglón de un gasto, elegido entre los rubros activos de la empresa.",
      ),
    ],
    consumidores: [NUEVO_GASTO],
    ponerPor: REGISTRAR_UN_GASTO,
    requiere: REQUIERE_COMPRAS,
  },
  "neto-del-renglon-de-gasto": {
    ficha: "src/modulos/compras/dominio/decimal.ts",
    propositos: [
      DEL_GASTO(
        "Neto de cada renglón de un gasto, sin IVA, en pesos; el IVA y los totales los calcula el servidor con la alícuota elegida.",
      ),
    ],
    consumidores: [NUEVO_GASTO],
    ponerPor: REGISTRAR_UN_GASTO,
    requiere: REQUIERE_COMPRAS,
  },
  "forma-de-reparto-del-gasto": {
    ficha: "src/modulos/compras/dominio/gasto.ts",
    propositos: [
      DEL_GASTO(
        "Cómo se reparte el gasto entre rubros: el neto de cada uno o un neto y el porcentaje de cada uno (dueño, 29/12, DEC-COM-277).",
      ),
    ],
    consumidores: [FORMA_DEL_REPARTO],
    ponerPor: REGISTRAR_UN_GASTO,
    requiere: REQUIERE_COMPRAS,
  },
  "neto-a-repartir-del-gasto": {
    ficha: "src/modulos/compras/dominio/decimal.ts",
    propositos: [
      DEL_GASTO(
        "Neto total del gasto, sin IVA, que el servidor reparte entre los rubros por porcentaje (DEC-COM-277).",
      ),
    ],
    consumidores: [FORMA_DEL_REPARTO],
    ponerPor: REGISTRAR_UN_GASTO,
    requiere: REQUIERE_COMPRAS,
  },
  "porcentaje-del-rubro": {
    ficha: "src/modulos/compras/dominio/reparto-del-gasto.ts",
    propositos: [
      DEL_GASTO(
        "Porcentaje del neto a repartir que va a cada rubro: hasta dos decimales y la suma tiene que ser 100; lo valida el servidor (DEC-COM-277).",
      ),
    ],
    consumidores: [NUEVO_GASTO],
    ponerPor: REGISTRAR_UN_GASTO,
    requiere: REQUIERE_COMPRAS,
  },
  "periodo-del-gasto": {
    ficha: "src/modulos/compras/dominio/gasto.ts",
    propositos: [
      DEL_GASTO(
        "Mes de IVA al que pertenece el gasto (opcional: sin él es el mes de la fecha de la factura); el día que se elige no se usa, solo el mes.",
      ),
    ],
    consumidores: [NUEVO_GASTO],
    ponerPor: REGISTRAR_UN_GASTO,
    requiere: REQUIERE_COMPRAS,
  },
  "porcentaje-de-la-imputacion": {
    ficha: "src/modulos/compras/dominio/reparto-del-gasto.ts",
    propositos: [
      DEL_GASTO(
        "Porcentaje del gasto que carga cada sucursal (o «sin sucursal», administración central): hasta dos decimales y la suma tiene que ser 100; lo valida el servidor y la base.",
      ),
    ],
    consumidores: [NUEVO_GASTO, PANTALLA_DE_AJUSTAR_IMPUTACION],
    ponerPor: [...REGISTRAR_UN_GASTO, ...AJUSTAR_UNA_IMPUTACION],
    requiere: REQUIERE_COMPRAS,
  },
  "motivo-del-ajuste-de-imputacion": {
    // La regla del motivo (1 a 500 caracteres, de una línea, con una letra) vive UNA vez en el dominio: toda anulación y todo ajuste de compras usan la misma `motivoDeAnulacionDesdeTexto`.
    ficha: "src/modulos/compras/dominio/registrar-compra.ts",
    propositos: [
      DEL_AJUSTE_O_LA_ANULACION_DEL_GASTO(
        "Motivo obligatorio de corregir el reparto por sucursal de un gasto ya guardado; queda en el historial de imputación con quién y cuándo.",
      ),
    ],
    consumidores: [PANTALLA_DE_AJUSTAR_IMPUTACION],
    ponerPor: AJUSTAR_UNA_IMPUTACION,
    requiere: REQUIERE_COMPRAS,
  },
  "motivo-de-anulacion-del-gasto": {
    ficha: "src/modulos/compras/dominio/registrar-compra.ts",
    propositos: [
      DEL_AJUSTE_O_LA_ANULACION_DEL_GASTO(
        "Motivo obligatorio de anular un gasto; el gasto queda anulado con quién, cuándo y por qué, y el cargo se espeja en el libro del proveedor.",
      ),
    ],
    consumidores: [ANULAR_UN_GASTO],
    ponerPor: ANULAR_EL_GASTO,
    requiere: REQUIERE_COMPRAS,
  },
  "motivo-de-la-marca-de-una-salida": {
    // La misma regla del motivo que toda anulación de compras: una vez, en el dominio.
    ficha: "src/modulos/compras/dominio/registrar-compra.ts",
    propositos: [
      DE_LA_MARCA_DE_UNA_SALIDA(
        "Motivo obligatorio de marcar una salida de Caja como «ya tiene factura» contra un gasto; queda con quién y cuándo y la salida deja de contar en el informe.",
      ),
    ],
    consumidores: [SALIDAS_DEL_GASTO],
    ponerPor: MARCAR_UNA_SALIDA,
    requiere: REQUIERE_COMPRAS,
  },
  "motivo-de-anulacion-de-la-marca-de-una-salida": {
    ficha: "src/modulos/compras/dominio/registrar-compra.ts",
    propositos: [
      DE_LA_MARCA_DE_UNA_SALIDA(
        "Motivo obligatorio de anular la marca de una salida; la marca queda anulada (no se borra) y la salida vuelve a contar en el informe.",
      ),
    ],
    consumidores: [SALIDAS_DEL_GASTO],
    ponerPor: ANULAR_UNA_MARCA,
    requiere: REQUIERE_COMPRAS,
  },
} as const satisfies Readonly<Record<string, DefinicionDeDato>>;
