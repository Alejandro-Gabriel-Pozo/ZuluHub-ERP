import {
  DEL_GASTO,
  NUEVO_GASTO,
  FORMA_DEL_REPARTO,
  REGISTRAR_UN_GASTO,
} from "./del-gasto-de-compras";
import { DE_LA_CUENTA, PAGAR_A_CUENTA, PANEL_DE_CUENTA } from "./del-pago-a-cuenta-de-compras";
import type { DefinicionDeDato, Proposito } from "./tipos-de-datos";

/**
 * Los datos de la factura que se carga con «Nueva compra» y del pago de una factura del registro de datos (ver `registro.ts`), en su propio archivo para que el de compras no pase del tamaño (Compras PR 7 y PR 8). Cada campo
 * lleva su primitiva (una regla, un lugar): la validez de cada uno la decide el servidor al correr el caso de uso.
 */

const REQUIERE_COMPRAS = { modulo: "compras", estadoDeEmpresa: ["ACTIVE"] } as const;

const FORMULARIO_DE_PAGO =
  "apps/web/ui/plantillas/compras/pago/FormularioDeDeclararPago.cliente.tsx";
const PAGAR_FACTURA = ["comprobantes_de_proveedor.pagar"] as const;
const DE_PAGAR_UNA_FACTURA = (para: string): Proposito => ({
  para,
  fuente:
    "Pedernal-docs, brief `PR-8-pago-de-una-factura.md` de Compras (rama de planificación de la Ola 1) y maqueta `compra-pago.html` (aceptada por delegación, DDD:187 y 188); quién: gerente y administrador (comprobantes_de_proveedor.pagar y anular_pago); el efectivo siempre sale de una caja abierta (dueño, 16/11/2026, 3A)",
});

const SELECTOR_DE_PUNTO_DE_VENTA =
  "apps/web/ui/plantillas/compras/SelectorDePuntoDeVenta.cliente.tsx";
const BLOQUE_DE_FACTURA = "apps/web/ui/plantillas/compras/nueva/BloqueDeFactura.cliente.tsx";
const REGISTRAR_COMPRA_CON_FACTURA = [
  "recepciones.registrar",
  "comprobantes_de_proveedor.registrar",
] as const;
const DE_LA_FACTURA = (para: string): Proposito => ({
  para,
  fuente:
    "Pedernal-docs, brief `PR-7-factura-en-la-compra.md` de Compras (rama de planificación de la Ola 1) y maqueta `compra.html` (estados `factura` y `factura-total`); el bloque va dentro de «Nueva compra» (respuesta del orquestador, 24/11/2026); quién: los tres roles (recepciones.registrar y comprobantes_de_proveedor.registrar)",
});

const CAMPOS_DE_PERCEPCIONES = "apps/web/ui/plantillas/compras/CamposDePercepciones.cliente.tsx";
const DE_LAS_PERCEPCIONES = (para: string): Proposito => ({
  para,
  fuente:
    "Decisión del dueño del 05/12/2026 (DEC-COM-090): un campo de importe por tipo de percepción en la factura de mercadería, «Cargar factura» y «Nuevo gasto»; brief `PR-PERCEP-1-percepciones-por-tipo.md` de Compras; quién: los mismos permisos de cada carga",
});

const FORMULARIO_DE_NOTA =
  "apps/web/ui/plantillas/compras/notas/FormularioDeCargarNota.cliente.tsx";
const REGISTRAR_UNA_NOTA = [
  "notas_de_credito_de_proveedor.registrar",
  "notas_de_debito_de_proveedor.registrar",
] as const;
const DE_LA_NOTA = (para: string): Proposito => ({
  para,
  fuente:
    "Pedernal-docs, brief `PR-NOTAS-1-notas-de-credito-y-debito-con-pagos.md` (pantalla 10) y maqueta `briefs/maquetas/servicios-y-bienes-de-uso.html` («Cargar una nota del proveedor»); ficha aprobada por el orquestador el 26/11/2026 (NOTAS-2c-1); quién: gerente y administrador (notas_de_credito_de_proveedor.registrar y notas_de_debito_de_proveedor.registrar)",
});

const DEL_PERIODO = (para: string): Proposito => ({
  para,
  fuente:
    "Decisión del dueño del 04/12/2026 (DEC-COM-055): una factura que llega tarde entra en el mes en que se carga y no modifica un mes ya presentado; brief `PR-PERIODO-1-periodo-de-la-compra-y-factura.md` de Compras; quién: los mismos permisos de cada carga (comprobantes_de_proveedor.registrar y las notas)",
});

export const DATOS_DE_COMPRAS_FACTURA_Y_PAGO = {
  "fecha-de-pago-de-compra": {
    // Que la fecha sea real y no futura (el «hoy» de Argentina) lo decide el servidor (`leerPago`); la pantalla solo ofrece la de hoy y tope en hoy como ayuda.
    ficha: "src/primitivas/tiempo/fecha-civil.ts",
    propositos: [
      DE_PAGAR_UNA_FACTURA("Fecha en que se pagó la factura (por defecto, hoy)."),
      DE_LA_CUENTA("Fecha en que se pagó a cuenta o se registró el anticipo (por defecto, hoy)."),
    ],
    consumidores: [FORMULARIO_DE_PAGO, PANEL_DE_CUENTA],
    ponerPor: [...PAGAR_FACTURA, ...PAGAR_A_CUENTA],
    requiere: REQUIERE_COMPRAS,
  },
  "medio-de-pago-de-compra": {
    // La lista cerrada vive UNA vez, en el dominio (`MEDIOS_DE_PAGO`, la misma de los tipos de medio de caja): la pantalla la importa.
    ficha: "src/modulos/compras/dominio/pago.ts",
    propositos: [
      DE_PAGAR_UNA_FACTURA("Con qué medio se pagó la factura (lista cerrada)."),
      DE_LA_CUENTA("Con qué medio se pagó a cuenta o se registró el anticipo (lista cerrada)."),
    ],
    consumidores: [FORMULARIO_DE_PAGO, PANEL_DE_CUENTA],
    ponerPor: [...PAGAR_FACTURA, ...PAGAR_A_CUENTA],
    requiere: REQUIERE_COMPRAS,
  },
  "importe-de-medio-de-pago-de-compra": {
    // Lo que paga un medio cuando el pago tiene varios; la suma contra el total de la factura la comprueba el servidor bajo el bloqueo (`resolverLosMedios`).
    ficha: "src/modulos/compras/dominio/pago.ts",
    propositos: [
      DE_PAGAR_UNA_FACTURA(
        "Cuánto paga cada medio cuando la factura se paga con varios (la suma es el total de la factura; con un solo medio no se escribe).",
      ),
      DE_LA_CUENTA("Cuánto se transfirió con cada medio en un pago a cuenta o un anticipo."),
    ],
    consumidores: [FORMULARIO_DE_PAGO, PANEL_DE_CUENTA],
    ponerPor: [...PAGAR_FACTURA, ...PAGAR_A_CUENTA],
    requiere: REQUIERE_COMPRAS,
  },
  "caja-de-pago-de-compra": {
    ficha: "src/modulos/compras/dominio/pago.ts",
    propositos: [
      DE_PAGAR_UNA_FACTURA(
        "Caja abierta de la sucursal de la que sale el efectivo (solo con el medio efectivo, y obligatoria).",
      ),
      DE_LA_CUENTA("Caja abierta de la que sale el efectivo de un pago a cuenta o un anticipo."),
    ],
    consumidores: [FORMULARIO_DE_PAGO, PANEL_DE_CUENTA],
    ponerPor: [...PAGAR_FACTURA, ...PAGAR_A_CUENTA],
    requiere: REQUIERE_COMPRAS,
  },
  "motivo-de-egreso-de-compra": {
    // La regla del motivo (1 a 500 caracteres, de una línea, con una letra) vive UNA vez en el dominio: el egreso de caja, corregir y anular usan la misma `motivoDeAnulacionDesdeTexto`.
    ficha: "src/modulos/compras/dominio/registrar-compra.ts",
    propositos: [
      DE_PAGAR_UNA_FACTURA("Motivo del egreso de caja de un pago en efectivo (obligatorio)."),
      DE_LA_CUENTA("Motivo del egreso de caja de un pago a cuenta o un anticipo en efectivo."),
    ],
    consumidores: [FORMULARIO_DE_PAGO, PANEL_DE_CUENTA],
    ponerPor: [...PAGAR_FACTURA, ...PAGAR_A_CUENTA],
    requiere: REQUIERE_COMPRAS,
  },
  "tipo-de-comprobante-de-compra": {
    ficha: "src/modulos/compras/dominio/comprobante.ts",
    propositos: [
      DE_LA_FACTURA(
        "Tipo de la factura del proveedor (A, B o C): de la lista cerrada de comprobantes; la nota de crédito y la de débito no se cargan acá.",
      ),
      DEL_GASTO("Tipo de la factura del gasto (A, B o C): de la lista cerrada de comprobantes."),
    ],
    consumidores: [BLOQUE_DE_FACTURA, NUEVO_GASTO],
    ponerPor: [...REGISTRAR_COMPRA_CON_FACTURA, ...REGISTRAR_UN_GASTO],
    requiere: REQUIERE_COMPRAS,
  },
  "punto-de-venta-de-factura": {
    ficha: "src/modulos/compras/dominio/comprobante.ts",
    propositos: [
      DE_LA_FACTURA(
        "Punto de venta impreso en la factura; tiene que estar declarado en la ficha del proveedor (lo valida el servidor).",
      ),
      DE_LA_NOTA(
        "Punto de venta impreso en la nota del proveedor; tiene que estar declarado en la ficha del proveedor (lo valida el servidor).",
      ),
      DEL_GASTO(
        "Punto de venta impreso en la factura del gasto; tiene que estar declarado en la ficha del proveedor (lo valida el servidor).",
      ),
    ],
    consumidores: [SELECTOR_DE_PUNTO_DE_VENTA],
    ponerPor: [...REGISTRAR_COMPRA_CON_FACTURA, ...REGISTRAR_UNA_NOTA, ...REGISTRAR_UN_GASTO],
    requiere: REQUIERE_COMPRAS,
  },
  "numero-de-factura": {
    ficha: "src/modulos/compras/dominio/comprobante.ts",
    propositos: [
      DE_LA_FACTURA(
        "Número impreso en la factura; la misma factura (proveedor, tipo, punto de venta y número) no se carga dos veces.",
      ),
      DE_LA_NOTA(
        "Número impreso en la nota del proveedor; la misma nota (proveedor, tipo, punto de venta y número) no se carga dos veces.",
      ),
      DEL_GASTO(
        "Número impreso en la factura del gasto; la misma factura (proveedor, tipo, punto de venta y número) no se carga dos veces.",
      ),
    ],
    consumidores: [BLOQUE_DE_FACTURA, FORMULARIO_DE_NOTA, NUEVO_GASTO],
    ponerPor: [...REGISTRAR_COMPRA_CON_FACTURA, ...REGISTRAR_UNA_NOTA, ...REGISTRAR_UN_GASTO],
    requiere: REQUIERE_COMPRAS,
  },
  "fecha-de-factura": {
    ficha: "src/primitivas/tiempo/fecha-civil.ts",
    propositos: [
      DE_LA_FACTURA("Fecha impresa en la factura."),
      DE_LA_NOTA("Fecha impresa en la nota del proveedor."),
      DEL_GASTO("Fecha impresa en la factura del gasto."),
    ],
    consumidores: [BLOQUE_DE_FACTURA, FORMULARIO_DE_NOTA, NUEVO_GASTO],
    ponerPor: [...REGISTRAR_COMPRA_CON_FACTURA, ...REGISTRAR_UNA_NOTA, ...REGISTRAR_UN_GASTO],
    requiere: REQUIERE_COMPRAS,
  },
  "vencimiento-de-pago": {
    ficha: "src/primitivas/tiempo/fecha-civil.ts",
    propositos: [
      DE_LA_FACTURA("Fecha de vencimiento de pago de la factura (opcional)."),
      DEL_GASTO("Fecha en que vence el pago de la factura del gasto (opcional)."),
    ],
    consumidores: [BLOQUE_DE_FACTURA, NUEVO_GASTO],
    ponerPor: [...REGISTRAR_COMPRA_CON_FACTURA, ...REGISTRAR_UN_GASTO],
    requiere: REQUIERE_COMPRAS,
  },
  "periodo-del-comprobante": {
    // Que el mes sea `AAAA-MM`, no anterior al mes de la fecha ni posterior al mes actual de Argentina lo decide el servidor (`validarElPeriodoDelComprobante`); la pantalla solo lo precarga con el mes actual si la fecha es de un mes anterior.
    ficha: "src/modulos/compras/dominio/periodo.ts",
    propositos: [
      DEL_PERIODO(
        "Mes de IVA en el que entra la factura (opcional: sin él es el mes de la fecha de la factura); se precarga con el mes actual si la fecha es de un mes anterior; el día que se elige no se usa, solo el mes.",
      ),
      DEL_PERIODO(
        "Mes de IVA en el que entra la nota del proveedor (opcional: sin él es el mes de la fecha de la nota); se precarga con el mes actual si la fecha es de un mes anterior; el día que se elige no se usa, solo el mes.",
      ),
    ],
    consumidores: [BLOQUE_DE_FACTURA, FORMULARIO_DE_NOTA],
    ponerPor: [...REGISTRAR_COMPRA_CON_FACTURA, ...REGISTRAR_UNA_NOTA],
    requiere: REQUIERE_COMPRAS,
  },
  "cantidad-facturada-de-linea": {
    ficha: "src/modulos/compras/dominio/decimal.ts",
    propositos: [
      DE_LA_FACTURA(
        "Cantidad facturada de cada línea, en la unidad base del producto (se precarga con la del renglón).",
      ),
    ],
    consumidores: [BLOQUE_DE_FACTURA],
    ponerPor: REGISTRAR_COMPRA_CON_FACTURA,
    requiere: REQUIERE_COMPRAS,
  },
  "precio-neto-de-linea": {
    ficha: "src/modulos/compras/dominio/decimal.ts",
    propositos: [
      DE_LA_FACTURA(
        "Precio neto de cada línea, por la unidad base del producto, sin IVA (se precarga con el del renglón si se paga por la unidad base).",
      ),
    ],
    consumidores: [BLOQUE_DE_FACTURA],
    ponerPor: REGISTRAR_COMPRA_CON_FACTURA,
    requiere: REQUIERE_COMPRAS,
  },
  "alicuota-de-linea": {
    ficha: "src/modulos/compras/dominio/comprobante.ts",
    propositos: [
      DE_LA_FACTURA("Alícuota de IVA de cada línea de una factura A (lista cerrada del dominio)."),
      DE_LA_NOTA(
        "Alícuota de IVA del importe de la nota del proveedor (lista cerrada del dominio).",
      ),
      DEL_GASTO(
        "Alícuota de IVA de cada renglón de un gasto con factura A (la elige quien carga; el sistema no la deduce del rubro).",
      ),
    ],
    consumidores: [BLOQUE_DE_FACTURA, FORMULARIO_DE_NOTA, NUEVO_GASTO, FORMA_DEL_REPARTO],
    ponerPor: [...REGISTRAR_COMPRA_CON_FACTURA, ...REGISTRAR_UNA_NOTA, ...REGISTRAR_UN_GASTO],
    requiere: REQUIERE_COMPRAS,
  },
  "percepcion-de-iva": {
    // Un campo por tipo (`PERCEPCION_IVA`): si la factura trae varias del mismo tipo se escribe la suma. Que el importe sea un decimal en pesos y que no se repita el tipo lo decide el servidor (`leerPercepciones`).
    ficha: "src/modulos/compras/dominio/factura.ts",
    propositos: [
      DE_LAS_PERCEPCIONES(
        "Importe de la percepción de IVA de la factura (opcional; se guarda como un tributo de ese tipo y suma al total).",
      ),
    ],
    consumidores: [CAMPOS_DE_PERCEPCIONES],
    ponerPor: [...REGISTRAR_COMPRA_CON_FACTURA, ...REGISTRAR_UN_GASTO],
    requiere: REQUIERE_COMPRAS,
  },
  "percepcion-de-otros-impuestos-nacionales": {
    // Un campo por tipo (`PERCEPCION_OTROS_NACIONALES`): si la factura trae varias del mismo tipo se escribe la suma. Que el importe sea un decimal en pesos y que no se repita el tipo lo decide el servidor (`leerPercepciones`).
    ficha: "src/modulos/compras/dominio/factura.ts",
    propositos: [
      DE_LAS_PERCEPCIONES(
        "Importe de la percepción de otros impuestos nacionales de la factura (opcional; se guarda como un tributo de ese tipo y suma al total).",
      ),
    ],
    consumidores: [CAMPOS_DE_PERCEPCIONES],
    ponerPor: [...REGISTRAR_COMPRA_CON_FACTURA, ...REGISTRAR_UN_GASTO],
    requiere: REQUIERE_COMPRAS,
  },
  "percepcion-de-ingresos-brutos": {
    // Un campo por tipo (`PERCEPCION_INGRESOS_BRUTOS`): si la factura trae varias del mismo tipo se escribe la suma. Que el importe sea un decimal en pesos y que no se repita el tipo lo decide el servidor (`leerPercepciones`).
    ficha: "src/modulos/compras/dominio/factura.ts",
    propositos: [
      DE_LAS_PERCEPCIONES(
        "Importe de la percepción de Ingresos Brutos de la factura (opcional; se guarda como un tributo de ese tipo y suma al total).",
      ),
    ],
    consumidores: [CAMPOS_DE_PERCEPCIONES],
    ponerPor: [...REGISTRAR_COMPRA_CON_FACTURA, ...REGISTRAR_UN_GASTO],
    requiere: REQUIERE_COMPRAS,
  },
  "percepcion-municipal": {
    // Un campo por tipo (`PERCEPCION_MUNICIPAL`): si la factura trae varias del mismo tipo se escribe la suma. Que el importe sea un decimal en pesos y que no se repita el tipo lo decide el servidor (`leerPercepciones`).
    ficha: "src/modulos/compras/dominio/factura.ts",
    propositos: [
      DE_LAS_PERCEPCIONES(
        "Importe de la percepción municipal de la factura (opcional; se guarda como un tributo de ese tipo y suma al total).",
      ),
    ],
    consumidores: [CAMPOS_DE_PERCEPCIONES],
    ponerPor: [...REGISTRAR_COMPRA_CON_FACTURA, ...REGISTRAR_UN_GASTO],
    requiere: REQUIERE_COMPRAS,
  },
  "impuesto-interno": {
    // Un campo por tipo (`IMPUESTO_INTERNO`): si la factura trae varias del mismo tipo se escribe la suma. Que el importe sea un decimal en pesos y que no se repita el tipo lo decide el servidor (`leerPercepciones`).
    ficha: "src/modulos/compras/dominio/factura.ts",
    propositos: [
      DE_LAS_PERCEPCIONES(
        "Importe de el impuesto interno de la factura (opcional; se guarda como un tributo de ese tipo y suma al total).",
      ),
    ],
    consumidores: [CAMPOS_DE_PERCEPCIONES],
    ponerPor: [...REGISTRAR_COMPRA_CON_FACTURA, ...REGISTRAR_UN_GASTO],
    requiere: REQUIERE_COMPRAS,
  },
  "otro-tributo": {
    // Un campo por tipo (`OTRO_TRIBUTO`): si la factura trae varias del mismo tipo se escribe la suma. Que el importe sea un decimal en pesos y que no se repita el tipo lo decide el servidor (`leerPercepciones`).
    ficha: "src/modulos/compras/dominio/factura.ts",
    propositos: [
      DE_LAS_PERCEPCIONES(
        "Importe de otro tributo de la factura (opcional; se guarda como un tributo de ese tipo y suma al total).",
      ),
    ],
    consumidores: [CAMPOS_DE_PERCEPCIONES],
    ponerPor: [...REGISTRAR_COMPRA_CON_FACTURA, ...REGISTRAR_UN_GASTO],
    requiere: REQUIERE_COMPRAS,
  },
  "descripcion-del-otro-tributo": {
    // El largo y la forma de la descripción (una línea de hasta 80 caracteres) los lleva `primitivas/texto/descripcion-de-tributo.ts`; el servidor la exige solo con «otro tributo».
    ficha: "src/modulos/compras/dominio/comprobante.ts",
    propositos: [
      DE_LAS_PERCEPCIONES(
        "Descripción del «otro tributo» de la factura (obligatoria si hay importe en «otro tributo»; hasta 80 caracteres).",
      ),
    ],
    consumidores: [CAMPOS_DE_PERCEPCIONES],
    ponerPor: [...REGISTRAR_COMPRA_CON_FACTURA, ...REGISTRAR_UN_GASTO],
    requiere: REQUIERE_COMPRAS,
  },
  "total-segun-la-factura": {
    ficha: "src/modulos/compras/dominio/comprobante.ts",
    propositos: [
      DE_LA_FACTURA(
        "Total que dice el papel de la factura; si no coincide con la suma del servidor avisa y se carga igual.",
      ),
      DE_LA_NOTA(
        "Total que dice el papel de la nota del proveedor; el servidor lo compara con la suma de sus importes.",
      ),
      DEL_GASTO(
        "Total que dice el papel de la factura del gasto; si no coincide con la suma del servidor avisa y se carga igual.",
      ),
    ],
    consumidores: [BLOQUE_DE_FACTURA, FORMULARIO_DE_NOTA, NUEVO_GASTO],
    ponerPor: [...REGISTRAR_COMPRA_CON_FACTURA, ...REGISTRAR_UNA_NOTA, ...REGISTRAR_UN_GASTO],
    requiere: REQUIERE_COMPRAS,
  },
  "tipo-de-nota-del-proveedor": {
    ficha: "src/modulos/compras/dominio/comprobante.ts",
    propositos: [
      DE_LA_NOTA(
        "Tipo de la nota del proveedor (A, B o C) de la clase que pide la pantalla (crédito o débito): de la lista cerrada de comprobantes; el servidor rechaza un tipo de otra clase.",
      ),
    ],
    consumidores: [FORMULARIO_DE_NOTA],
    ponerPor: REGISTRAR_UNA_NOTA,
    requiere: REQUIERE_COMPRAS,
  },
  "importe-neto-de-nota-por-alicuota": {
    ficha: "src/modulos/compras/dominio/decimal.ts",
    propositos: [
      DE_LA_NOTA(
        "Neto de la nota del proveedor para su alícuota, como dice el papel (la nota no tiene líneas); el IVA, el total y el tope de lo acreditable los calcula y valida el servidor.",
      ),
    ],
    consumidores: [FORMULARIO_DE_NOTA],
    ponerPor: REGISTRAR_UNA_NOTA,
    requiere: REQUIERE_COMPRAS,
  },
  "cuit-de-proveedor-nuevo": {
    ficha: "src/primitivas/identificacion-fiscal/cuit.ts",
    propositos: [
      DE_LA_FACTURA(
        "CUIT del proveedor, solo en su primera factura (sin CUIT en su ficha): queda guardado en la ficha del proveedor.",
      ),
      DEL_GASTO(
        "CUIT del proveedor, solo en su primera factura (sin CUIT en su ficha): un gasto lleva siempre el CUIT del proveedor.",
      ),
    ],
    consumidores: [BLOQUE_DE_FACTURA, NUEVO_GASTO],
    ponerPor: [...REGISTRAR_COMPRA_CON_FACTURA, ...REGISTRAR_UN_GASTO],
    requiere: REQUIERE_COMPRAS,
  },
} as const satisfies Readonly<Record<string, DefinicionDeDato>>;
