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
const FILTROS_DE_LA_LISTA = "apps/web/ui/plantillas/ventas-cargadas/FiltrosDeLaLista.cliente.tsx";
const FUENTE_DE_LA_LISTA =
  "Pedernal-docs, `11-especificaciones/briefs/ventas/FICHA-CVC-3b-lista-y-detalle-de-comprobantes-de-venta-cargados.md` §2 (filtros de la lista: campos de lectura que actúan al cambiar); DEC-CVC-038; aceptada por delegación de pantallas (fila 174)";
const FORMULARIO_DE_CARGA =
  "apps/web/ui/plantillas/ventas-cargadas/FormularioDeCargaDeComprobante.cliente.tsx";
const FUENTE_DE_LA_CARGA =
  "Pedernal-docs, `11-especificaciones/briefs/ventas/FICHA-CVC-3c-cargar-comprobante-a-mano.md` §2 (maqueta v14, DEC-CVC-012; DEC-CVC-046); aceptada por delegación de pantallas (fila 174); quién: los tres roles (ventas_cargadas.cargar), el operador en su sucursal";
const BUSCADOR_DE_FACTURA =
  "apps/web/ui/plantillas/ventas-cargadas/BuscadorDeFacturaDeLaNota.cliente.tsx";
const CARGAR = ["ventas_cargadas.cargar"] as const;
const FORMULARIO_DEL_IMPORTADOR =
  "apps/web/ui/plantillas/ventas-cargadas/FormularioDelImportador.cliente.tsx";
const FORMULARIO_DE_ANULAR =
  "apps/web/ui/plantillas/ventas-cargadas/FormularioDeAnularComprobante.cliente.tsx";
const FICHA_DE_COMPROBANTE = "src/primitivas/comprobante-fiscal/tipos-de-comprobante.ts";
const SELECTOR_DE_COBROS = "apps/web/ui/plantillas/ventas-cargadas/SelectorDeCobros.cliente.tsx";
const COBROS_DEL_DETALLE = "apps/web/ui/plantillas/ventas-cargadas/CobrosDelDetalle.cliente.tsx";
const FUENTE_DEL_SELECTOR =
  "Pedernal-docs, `11-especificaciones/briefs/ventas/FICHA-CVC-4a-UI-elegir-y-vincular-cobros.md` §1 (maqueta v14, DEC-CVC-012); quién: los tres roles (ventas_cargadas.vincular_cobros), cada uno en su sucursal";
const VINCULAR = ["ventas_cargadas.vincular_cobros"] as const;
const filtroDelSelector = (para: string) => ({
  ficha: "src/primitivas/tiempo/fecha-civil.ts",
  propositos: [{ para, fuente: FUENTE_DEL_SELECTOR }] as const,
  consumidores: [SELECTOR_DE_COBROS] as const,
  ponerPor: VINCULAR,
  requiere: REQUIERE_DEL_SELECTOR,
});
const REQUIERE_DEL_SELECTOR = { modulo: "venta_sin_emision", estadoDeEmpresa: ["ACTIVE"] } as const;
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
  "sucursal-de-la-lista-de-comprobantes-cargados": {
    ficha: "src/primitivas/identificadores/marca.ts",
    propositos: [
      {
        para: "Sucursal con la que se mira la lista de comprobantes cargados (solo si la persona tiene más de una en su alcance; nunca «todas»): es un filtro de lectura, el servidor la valida contra el alcance.",
        fuente: FUENTE_DE_LA_LISTA,
      },
    ],
    consumidores: [FILTROS_DE_LA_LISTA],
    ponerPor: ["ventas_cargadas.ver"],
    requiere: REQUIERE,
  },
  "punto-de-venta-externo-de-la-lista-de-comprobantes-cargados": {
    ficha: "src/primitivas/identificadores/marca.ts",
    propositos: [
      {
        para: "Punto de venta externo por el que se filtra la lista de comprobantes cargados («Todos» o uno de los de la empresa).",
        fuente: FUENTE_DE_LA_LISTA,
      },
    ],
    consumidores: [FILTROS_DE_LA_LISTA],
    ponerPor: ["ventas_cargadas.ver"],
    requiere: REQUIERE,
  },
  "desde-de-la-lista-de-comprobantes-cargados": {
    ficha: "src/primitivas/tiempo/fecha-civil.ts",
    propositos: [
      {
        para: "Fecha del comprobante desde la cual se filtra la lista de comprobantes cargados (inclusive).",
        fuente: FUENTE_DE_LA_LISTA,
      },
    ],
    consumidores: [FILTROS_DE_LA_LISTA],
    ponerPor: ["ventas_cargadas.ver"],
    requiere: REQUIERE,
  },
  "hasta-de-la-lista-de-comprobantes-cargados": {
    ficha: "src/primitivas/tiempo/fecha-civil.ts",
    propositos: [
      {
        para: "Fecha del comprobante hasta la cual se filtra la lista de comprobantes cargados (inclusive).",
        fuente: FUENTE_DE_LA_LISTA,
      },
    ],
    consumidores: [FILTROS_DE_LA_LISTA],
    ponerPor: ["ventas_cargadas.ver"],
    requiere: REQUIERE,
  },
  "estado-de-la-lista-de-comprobantes-cargados": {
    ficha: "src/modulos/venta_sin_emision/persistencia/fila-de-comprobante.ts",
    propositos: [
      {
        para: "Estado por el que se filtra la lista de comprobantes cargados («Todos», «Cargado» o «Anulado»).",
        fuente: FUENTE_DE_LA_LISTA,
      },
    ],
    consumidores: [FILTROS_DE_LA_LISTA],
    ponerPor: ["ventas_cargadas.ver"],
    requiere: REQUIERE,
  },
  "punto-de-venta-externo-de-la-carga-de-comprobante": {
    ficha: "src/primitivas/identificadores/marca.ts",
    propositos: [
      {
        para: "Punto de venta externo con el que se cargó la factura o la nota; solo los activos de la sucursal en la que trabaja la persona.",
        fuente: FUENTE_DE_LA_CARGA,
      },
    ],
    consumidores: [FORMULARIO_DE_CARGA],
    ponerPor: CARGAR,
    requiere: REQUIERE,
  },
  "letra-de-la-carga-de-comprobante": {
    ficha: FICHA_DE_COMPROBANTE,
    propositos: [
      {
        para: "Letra (A, B o C) de la factura que se carga; solo las que la condición del emisor permite en la fecha del comprobante.",
        fuente: FUENTE_DE_LA_CARGA,
      },
    ],
    consumidores: [FORMULARIO_DE_CARGA],
    ponerPor: CARGAR,
    requiere: REQUIERE,
  },
  "fecha-de-la-carga-de-comprobante": {
    ficha: "src/primitivas/tiempo/fecha-civil.ts",
    propositos: [
      {
        para: "Fecha del comprobante que se carga (la del papel; no puede ser posterior a hoy en Argentina).",
        fuente: FUENTE_DE_LA_CARGA,
      },
    ],
    consumidores: [FORMULARIO_DE_CARGA],
    ponerPor: CARGAR,
    requiere: REQUIERE,
  },
  "numero-de-la-carga-de-comprobante": {
    ficha: FICHA_DE_COMPROBANTE,
    propositos: [
      {
        para: "Número del comprobante que se carga (el del papel; se sugiere el siguiente al último cargado en ese punto y tipo y no se repite).",
        fuente: FUENTE_DE_LA_CARGA,
      },
    ],
    consumidores: [FORMULARIO_DE_CARGA],
    ponerPor: CARGAR,
    requiere: REQUIERE,
  },
  "concepto-de-la-carga-de-comprobante": {
    ficha: "src/primitivas/identificadores/marca.ts",
    propositos: [
      {
        para: "Concepto de cada renglón del comprobante que se carga: uno de los conceptos activos de la empresa.",
        fuente: FUENTE_DE_LA_CARGA,
      },
    ],
    consumidores: [FORMULARIO_DE_CARGA],
    ponerPor: CARGAR,
    requiere: REQUIERE,
  },
  "alicuota-de-la-carga-de-comprobante": {
    ficha: FICHA_DE_COMPROBANTE,
    propositos: [
      {
        para: "Alícuota de IVA de cada renglón del comprobante que se carga; arranca con la del concepto y se puede cambiar por renglón.",
        fuente: FUENTE_DE_LA_CARGA,
      },
    ],
    consumidores: [FORMULARIO_DE_CARGA],
    ponerPor: CARGAR,
    requiere: REQUIERE,
  },
  "importe-de-la-carga-de-comprobante": {
    ficha: "src/primitivas/dinero/importe.ts",
    propositos: [
      {
        para: "Importe de cada renglón del comprobante que se carga, en pesos y con dos decimales (neto en las letras A y C; con IVA incluido en la B).",
        fuente: FUENTE_DE_LA_CARGA,
      },
    ],
    consumidores: [FORMULARIO_DE_CARGA],
    ponerPor: CARGAR,
    requiere: REQUIERE,
  },
  "cobro-de-la-carga-de-comprobante": {
    ficha: "src/primitivas/identificadores/marca.ts",
    propositos: [
      {
        para: "Medio de pago del comprobante que se carga, o «Pendiente de cobro» (a cuenta); no crea ni mueve ningún cobro de caja.",
        fuente: FUENTE_DE_LA_CARGA,
      },
    ],
    consumidores: [FORMULARIO_DE_CARGA],
    ponerPor: CARGAR,
    requiere: REQUIERE,
  },
  "documento-del-receptor-de-la-carga-de-comprobante": {
    ficha: "src/primitivas/identificacion-fiscal/documento.ts",
    propositos: [
      {
        para: "Documento de quien compra, tal como figura en el papel (CUIT obligatorio en la letra A; sin documento es consumidor final).",
        fuente: FUENTE_DE_LA_CARGA,
      },
    ],
    consumidores: [FORMULARIO_DE_CARGA],
    ponerPor: CARGAR,
    requiere: REQUIERE,
  },
  "nombre-del-receptor-de-la-carga-de-comprobante": {
    ficha: "src/primitivas/texto/nombre-o-razon-social.ts",
    propositos: [
      {
        para: "Nombre o razón social de quien compra, tal como figura en el papel (opcional).",
        fuente: FUENTE_DE_LA_CARGA,
      },
    ],
    consumidores: [FORMULARIO_DE_CARGA],
    ponerPor: CARGAR,
    requiere: REQUIERE,
  },
  "cae-de-la-carga-de-comprobante": {
    ficha: "src/modulos/venta_sin_emision/casos-de-uso/pedido-de-comprobante.ts",
    propositos: [
      {
        para: "CAE del comprobante que se carga, que escribe la persona (opcional; son 14 dígitos y no se valida contra ARCA).",
        fuente: FUENTE_DE_LA_CARGA,
      },
    ],
    consumidores: [FORMULARIO_DE_CARGA],
    ponerPor: CARGAR,
    requiere: REQUIERE,
  },
  "clase-de-la-carga-de-comprobante": {
    ficha: FICHA_DE_COMPROBANTE,
    propositos: [
      {
        para: "Qué se carga: una factura, una nota de crédito o una nota de débito; la letra de una nota es la de la factura que corrige.",
        fuente: FUENTE_DE_LA_CARGA,
      },
    ],
    consumidores: [FORMULARIO_DE_CARGA],
    ponerPor: CARGAR,
    requiere: REQUIERE,
  },
  "busqueda-de-factura-de-la-carga-de-comprobante": {
    ficha: "src/modulos/venta_sin_emision/consultas/datos-para-cargar.ts",
    propositos: [
      {
        para: "Número o nombre con el que se busca la factura que corrige una nota (solo las vigentes de la sucursal; el servidor limita los resultados).",
        fuente: FUENTE_DE_LA_CARGA,
      },
    ],
    consumidores: [BUSCADOR_DE_FACTURA],
    ponerPor: CARGAR,
    requiere: REQUIERE,
  },
  "factura-que-corrige-de-la-carga-de-comprobante": {
    ficha: "src/primitivas/identificadores/marca.ts",
    propositos: [
      {
        para: "Factura que corrige la nota que se carga, elegida entre las que encontró la búsqueda; la nota de crédito la exige y no puede acreditar más que el saldo.",
        fuente: FUENTE_DE_LA_CARGA,
      },
    ],
    consumidores: [BUSCADOR_DE_FACTURA],
    ponerPor: CARGAR,
    requiere: REQUIERE,
  },
  "archivo-del-reporte-de-arca": {
    ficha: "src/modulos/venta_sin_emision/dominio/importacion/limites.ts",
    propositos: [
      {
        para: "El reporte «Mis Comprobantes Emitidos» descargado de ARCA (Excel o CSV) que se sube para importar: se lee por su CONTENIDO, no por su nombre; no se guarda (solo su sha256, las cantidades, quién y cuándo) y su tamaño tiene un tope.",
        fuente:
          "Pedernal-docs, `11-especificaciones/briefs/ventas/FICHA-CVC-7c-importador-desde-arca.md` §1 (maqueta v14, DEC-CVC-012; PR-CVC-7 §8); aceptada por delegación de pantallas (fila 174); quién: gerente y administrador (ventas_cargadas.importar)",
      },
    ],
    consumidores: [FORMULARIO_DEL_IMPORTADOR, "apps/web/ui/componentes/CampoDeArchivo.test.tsx"],
    ponerPor: ["ventas_cargadas.importar"],
    requiere: REQUIERE,
  },
  "motivo-de-la-anulacion-de-un-comprobante-cargado": {
    ficha: "src/primitivas/texto/texto-de-una-linea.ts",
    propositos: [
      {
        para: "Por qué se anula un comprobante cargado (de 1 a 500 caracteres, una línea, con al menos una letra): queda en el comprobante y en la auditoría junto con quién y cuándo.",
        fuente:
          "Pedernal-docs, `11-especificaciones/briefs/ventas/FICHA-CVC-3d-corregir-y-anular-un-comprobante-cargado.md` §2 (maqueta v14, DEC-CVC-012); aceptada por delegación de pantallas (fila 174); quién: gerente y administrador (ventas_cargadas.anular)",
      },
    ],
    consumidores: [FORMULARIO_DE_ANULAR],
    ponerPor: ["ventas_cargadas.anular"],
    requiere: REQUIERE,
  },
  "motivo-de-la-correccion-de-un-comprobante-cargado": {
    ficha: "src/primitivas/texto/texto-de-una-linea.ts",
    propositos: [
      {
        para: "Por qué se corrige una factura cargada (de 1 a 500 caracteres, una línea, con al menos una letra): queda en la factura anulada y en la auditoría junto con quién y cuándo.",
        fuente:
          "Pedernal-docs, `11-especificaciones/briefs/ventas/FICHA-CVC-3d-corregir-y-anular-un-comprobante-cargado.md` §3 (maqueta v14, DEC-CVC-012); aceptada por delegación de pantallas (fila 174); quién: gerente y administrador (ventas_cargadas.corregir)",
      },
    ],
    consumidores: [FORMULARIO_DE_CARGA],
    ponerPor: ["ventas_cargadas.corregir"],
    requiere: REQUIERE,
  },
  "tipo-de-cobro-del-selector": filtroDelSelector(
    "Ver solo los cobros de tickets o solo los ingresos de dinero al elegir qué vincular (filtro de lectura).",
  ),
  "desde-del-selector-de-cobros": filtroDelSelector(
    "Primer día de caja de los cobros que se ofrecen (filtro de lectura).",
  ),
  "hasta-del-selector-de-cobros": filtroDelSelector(
    "Último día de caja de los cobros que se ofrecen (filtro de lectura).",
  ),
  "busqueda-del-selector-de-cobros": filtroDelSelector(
    "Número de ticket o importe del cobro que se busca (filtro de lectura).",
  ),
  "cobro-para-vincular": filtroDelSelector(
    "Marcar el cobro de caja que corresponde a la factura: dice de qué plata es la factura, no crea ni mueve ningún cobro.",
  ),
  "motivo-de-la-desvinculacion-de-un-cobro": {
    ficha: "src/primitivas/texto/texto-de-una-linea.ts",
    propositos: [
      {
        para: "Por qué se desvincula un cobro de una factura (de 1 a 500 caracteres, una línea, con al menos una letra): queda en el vínculo y en la auditoría junto con quién y cuándo.",
        fuente:
          "Pedernal-docs, `11-especificaciones/briefs/ventas/FICHA-CVC-4a-UI-elegir-y-vincular-cobros.md` §3; DEC-CVC-019; quién: gerente y administrador (ventas_cargadas.corregir)",
      },
    ],
    consumidores: [COBROS_DEL_DETALLE],
    ponerPor: ["ventas_cargadas.corregir"],
    requiere: REQUIERE,
  },
} as const satisfies Readonly<Record<string, DefinicionDeDato>>;
