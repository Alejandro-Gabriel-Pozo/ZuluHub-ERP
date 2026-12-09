import type { DefinicionDeDato } from "./tipos-de-datos";

/**
 * Los datos de las pantallas de «Comprobantes de venta cargados» (CVC-3a-2: Puntos de venta externos y Conceptos) del registro de datos (ver `registro.ts`), en su propio archivo (una línea en el registro por
 * módulo, sin pisar a los demás). Los pone quien administra los puntos de venta externos o los conceptos (`ventas_cargadas.administrar_puntos_de_venta` y `ventas_cargadas.administrar_conceptos`: gerente y
 * administrador; el operador solo mira). Las reglas viven UNA vez, en sus primitivas: la pantalla no copia ninguna, manda lo escrito y el servidor decide.
 * Fuente de todos: ficha de pantalla CVC-3a-2 (Pedernal-docs, `11-especificaciones/briefs/ventas/FICHA-CVC-3a-2-administrar-puntos-de-venta-y-conceptos.md`, §2 y §3), aceptada por delegación de pantallas
 * (fila 174, DEC-CVC-034) sobre los textos y campos de la maqueta v14 (DEC-CVC-012).
 */

const FORMULARIO_DE_ALTA_DE_PUNTO =
  "apps/web/ui/plantillas/ventas-cargadas/FormularioDeAltaDePunto.cliente.tsx";
const FORMULARIO_DE_NUEVO_CONCEPTO =
  "apps/web/ui/plantillas/ventas-cargadas/FormularioDeNuevoConcepto.cliente.tsx";
const FICHA_DE_COMPROBANTE = "src/primitivas/comprobante-fiscal/tipos-de-comprobante.ts";
const REQUIERE = { modulo: "venta_sin_emision", estadoDeEmpresa: ["ACTIVE"] } as const;
const FUENTE =
  "Pedernal-docs, `11-especificaciones/briefs/ventas/FICHA-CVC-3a-2-administrar-puntos-de-venta-y-conceptos.md` (DEC-CVC-034; maqueta v14, DEC-CVC-012); aceptada por delegación de pantallas (fila 174)";

export const DATOS_DE_VENTA_SIN_EMISION = {
  "numero-del-punto-de-venta-externo": {
    ficha: FICHA_DE_COMPROBANTE,
    propositos: [
      {
        para: "Número del punto de venta externo (de 1 a 99998): el que la empresa usa afuera para emitir las facturas y las notas que después carga; no puede ser el de un punto del sistema activo.",
        fuente: FUENTE,
      },
    ],
    consumidores: [FORMULARIO_DE_ALTA_DE_PUNTO],
    ponerPor: ["ventas_cargadas.administrar_puntos_de_venta"],
    requiere: REQUIERE,
  },
  "sucursal-del-punto-de-venta-externo": {
    ficha: "src/primitivas/identificadores/marca.ts",
    propositos: [
      {
        para: "Sucursal a la que pertenece un punto de venta externo (cada punto pertenece a una sola); se eligen solo las que están dentro del alcance de quien lo da de alta.",
        fuente: FUENTE,
      },
    ],
    consumidores: [FORMULARIO_DE_ALTA_DE_PUNTO],
    ponerPor: ["ventas_cargadas.administrar_puntos_de_venta"],
    requiere: REQUIERE,
  },
  "numero-inicial-del-punto-de-venta-externo": {
    ficha: FICHA_DE_COMPROBANTE,
    propositos: [
      {
        para: "Número inicial de cada tipo de comprobante (Factura A, Factura B, Nota de crédito A, Nota de débito A) de un punto de venta externo: desde dónde sigue la numeración que ya se usó afuera.",
        fuente: FUENTE,
      },
    ],
    consumidores: [FORMULARIO_DE_ALTA_DE_PUNTO],
    ponerPor: ["ventas_cargadas.administrar_puntos_de_venta"],
    requiere: REQUIERE,
  },
  "nombre-del-concepto-de-venta-cargada": {
    ficha: "src/primitivas/texto/nombre-de-rubro-de-gasto.ts",
    propositos: [
      {
        para: "Nombre de un concepto nuevo de venta cargada («Alquiler de salón», «Desayuno»): único por empresa sin distinguir mayúsculas ni tildes, también entre los desactivados; sirve para armar el desglose de lo que se carga.",
        fuente: FUENTE,
      },
    ],
    consumidores: [FORMULARIO_DE_NUEVO_CONCEPTO],
    ponerPor: ["ventas_cargadas.administrar_conceptos"],
    requiere: REQUIERE,
  },
  "alicuota-por-defecto-del-concepto-de-venta-cargada": {
    ficha: FICHA_DE_COMPROBANTE,
    propositos: [
      {
        para: "Alícuota con la que se propone el concepto al cargar un comprobante (21 %, 10,5 %, 27 %, 5 %, 2,5 % o 0 %); quien carga puede cambiarla en cada línea.",
        fuente: FUENTE,
      },
    ],
    consumidores: [FORMULARIO_DE_NUEVO_CONCEPTO],
    ponerPor: ["ventas_cargadas.administrar_conceptos"],
    requiere: REQUIERE,
  },
} as const satisfies Readonly<Record<string, DefinicionDeDato>>;
