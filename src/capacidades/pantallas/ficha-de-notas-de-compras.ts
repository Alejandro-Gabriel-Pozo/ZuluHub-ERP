import type { ClaveAccion } from "../modulos/catalogo";
import type { ClaveDeTexto } from "../vocabulario/catalogo";

/**
 * LA FICHA DE LAS PANTALLAS DE NOTAS DEL PROVEEDOR (DDD:174: toda pantalla nueva nace con ficha; NOTAS-2c-1). Dos rutas nuevas: «Notas de la factura» (`/compras/facturas/[id]/notas`, pantalla 9 de la maqueta de Diseño 2) y
 * «Cargar una nota del proveedor» (`/compras/facturas/[id]/notas/nueva?clase=credito|debito`, pantalla 10) y la LISTA de notas de crédito de la empresa (`/compras/notas`, entrada «Notas de crédito» del menú; maqueta `compra.html`, COM-4: proveedor, tipo y número,
 * fecha, factura que corrige, importe y «Anulada» con su motivo; solo lectura, cada fila lleva a «Notas de la factura» de la factura que corrige y de ahí se carga y se anula; sin textos nuevos), más lo que cambia en la ficha de la compra y en el detalle de la factura (el enlace «Notas de crédito», «Saldada por
 * notas» y el enlace «Pagar» oculto con neto cero). La comprueba `test/web/ficha-de-notas-de-compras.test.ts` contra el catálogo de textos y el de permisos. No crea acciones ni permisos. Previene: un botón o un texto que nadie
 * aprobó, y una ruta que se mueve sin que la ficha lo note.
 *
 * DIFERENCIAS CON LA MAQUETA (`servicios-y-bienes-de-uso.html`, borrador: la maqueta manda y cada desvío lleva su fundamento; aceptadas por el orquestador el 26/11/2026):
 *  1. «Importe a pagar» es el neto del servidor (total menos notas de crédito): la nota de débito se paga aparte y NO entra (decisión del dueño Q-3, 25/11/2026; DEC-COM-010). La maqueta lo sumaba.
 *  2. Se omiten «Qué cambia al guardar» y «Bienes ya dados de alta» (sin texto aprobado; el segundo es de ACT-2) y los botones «Cargar nota de crédito/débito» van en la lista, no en el pie.
 *  3. La factura que la nota corrige viene fija de la ruta (sin selector) y una sola alícuota por nota; sumar filas pide un texto («Agregar») que nadie aprobó.
 *  5. SUPUESTO (DEC-COM-017, a confirmar por el dueño): la lista de la empresa muestra SOLO notas de crédito (la maqueta COM-4 no dibuja la de débito) y no ofrece «Cargar nota» (sin selector de factura: la carga parte de la factura, ver 3). Revertir: bajo (solo pantalla).
 *  4. El «Pagar» del dueño (26/11/2026, fila 13): con el neto en cero el enlace no se ofrece (el servidor sigue rechazando con el genérico); solo en la ficha de la compra (N1 y N2), el único lugar donde hoy hay «Pagar».
 */

type FuenteDeTexto = Readonly<{ decidio: string; donde: string }>;
type TextoDeFicha = Readonly<{ usos: readonly string[]; fuente: FuenteDeTexto }>;
type BotonDeFicha = Readonly<{
  id: string;
  texto: ClaveDeTexto;
  hace: Readonly<{ navega: string }> | Readonly<{ envia: ClaveAccion }>;
  /** Sin permiso el botón no se ofrece (denegar por defecto); el servidor vuelve a decidir al actuar. */
  sinPermiso: "APAGADO" | "AUSENTE";
}>;

export type FichaDeNotasDeCompras = Readonly<{
  archivos: readonly string[];
  rutas: readonly string[];
  /** La acción que exige la lectura de cada ruta. */
  accesos: Readonly<Record<string, readonly ClaveAccion[]>>;
  botones: readonly BotonDeFicha[];
  /** El error y la falta de permiso salen con el mensaje genérico aprobado; el que tiene texto propio es el de la nota ya descontada por un pago. */
  estados: Readonly<
    Record<
      "VIGENTE" | "ANULADA" | "SALDADA_POR_NOTAS" | "SALDO_A_FAVOR" | "SIN_PERMISO" | "ERROR",
      ClaveDeTexto
    >
  >;
  textos: Readonly<Partial<Record<ClaveDeTexto, TextoDeFicha>>>;
  estadoDeLaFicha: "EN_CONSTRUCCION" | "TERMINADA";
}>;

const DE_LA_MAQUETA: FuenteDeTexto = {
  decidio:
    "el dueño: confirmó el 26/11/2026 «Saldada por notas», «Saldo a favor» y el texto de la nota ya descontada (filas 12, 14 y 15, DEC-COM-014); las etiquetas simples las aceptó el orquestador por delegación (DEC-COM-012) y los dos rótulos de dinero los aprobó el dueño el 26/11/2026 (DEC-COM-013)",
  donde:
    "Pedernal-docs 11-especificaciones/briefs/maquetas/servicios-y-bienes-de-uso.html (pantallas 9 y 10) y briefs/notas-servicios-activos/PR-NOTAS-1-notas-de-credito-y-debito-con-pagos.md; decisiones-del-dueno-2026-11.md filas 173 y 174",
};
const DEL_PERIODO: FuenteDeTexto = {
  decidio:
    "el dueño aprobó el 04/12/2026 «Período» y el aviso de la fecha de un mes anterior (el aviso con la redacción corregida por él); lo asentó el orquestador en DEC-COM-055",
  donde:
    "Pedernal-docs brief PR-PERIODO-1-periodo-de-la-compra-y-factura.md §6 (inventario de textos); arquitectura/decisiones/registro/DEC-COM-055.json",
};
const DE_LA_NOTA_PENDIENTE: FuenteDeTexto = {
  decidio:
    "el dueño, 22/12/2026, hoja 5, pregunta 10 (texto «Nota de crédito pendiente»); «Devoluciones que cubre» aceptado por delegación de textos (DEC-COM-222)",
  donde: "Pedernal-docs decisiones-del-dueno-2026-11.md filas 173 y 174; DEC-COM-222",
};

const DE_LA_LISTA: FuenteDeTexto = {
  decidio:
    "el dueño aprobó «Notas de crédito» y «Factura que corrige» en la maqueta de compras del 09/11/2026 y la lista de notas (proveedor, tipo y número, fecha, factura que corrige, importe, «Anulada» con motivo) con su ajuste COM-4 (DDD:285); «Sin notas» y «Página siguiente» ya existían y se reusan, sin texto nuevo",
  donde:
    "Pedernal-docs 11-especificaciones/conceptos/compras-n3-n4-maquetas-ajuste.md (líneas 14 y 67) y 11-especificaciones/decisiones-del-dueno-2026-11.md filas 173, 174 y 285",
};
const USO = "apps/web/ui/plantillas/compras/notas/";

const DE_LA_DIFERENCIA: FuenteDeTexto = {
  decidio:
    "el dueño, 07/12/2026 (DEC-COM-175): la etiqueta «Motivo de la diferencia», obligatoria solo si la diferencia supera $ 1 por alícuota; maqueta `compras-motivo-de-la-diferencia.html` aprobada el 07/12/2026",
  donde:
    "Pedernal-docs, brief `PR-COM-02b-motivo-de-la-diferencia-en-pantalla.md` de Compras y maqueta `compras-motivo-de-la-diferencia.html` (10-ux-ui) (commit c430ba2); DEC-COM-175",
};

export const FICHA_DE_NOTAS_DE_COMPRAS = {
  archivos: [
    "apps/web/ui/plantillas/compras/CampoDelMotivoDeLaDiferencia.cliente.tsx",
    "apps/web/ui/plantillas/compras/modelo-del-motivo-de-la-diferencia.ts",
    "apps/web/app/s/app/(operacion)/compras/facturas/[id]/notas/page.tsx",
    "apps/web/app/s/app/(operacion)/compras/facturas/[id]/notas/nueva/page.tsx",
    "apps/web/app/s/app/(operacion)/compras/notas/page.tsx",
    "apps/web/app/s/app/acciones-de-notas.ts",
    "apps/web/servidor/notas.ts",
    "apps/web/ui/plantillas/compras/rutas-de-compras.ts",
    "apps/web/ui/plantillas/compras/notas/FormularioDeCargarNota.cliente.tsx",
    "apps/web/ui/plantillas/compras/notas/PantallaDeListaDeNotas.tsx",
    "apps/web/ui/plantillas/compras/notas/PantallaDeNotas.tsx",
    "apps/web/ui/plantillas/compras/notas/modelo-de-lista-de-notas.ts",
    "apps/web/ui/plantillas/compras/notas/modelo-de-notas.ts",
    "apps/web/ui/plantillas/compras/notas/modelo-de-pedido-de-nota.ts",
    "apps/web/ui/plantillas/compras/notas/textos-de-notas.ts",
    "src/composicion/entradas-de-notas.ts",
    "src/composicion/notas-web.ts",
  ],
  rutas: ["/compras/notas", "/compras/facturas/[id]/notas", "/compras/facturas/[id]/notas/nueva"],
  accesos: {
    "/compras/notas": ["notas_de_credito_de_proveedor.ver"],
    "/compras/facturas/[id]/notas": [
      "notas_de_credito_de_proveedor.ver",
      "notas_de_debito_de_proveedor.ver",
    ],
    "/compras/facturas/[id]/notas/nueva": [
      "notas_de_credito_de_proveedor.registrar",
      "notas_de_debito_de_proveedor.registrar",
    ],
  },
  botones: [
    {
      id: "cargar-nota-de-credito",
      texto: "compras.factura.cargar_nota_de_credito",
      hace: { navega: "/compras/facturas/[id]/notas/nueva" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "cargar-nota-de-debito",
      texto: "compras.notas.cargar_nota_de_debito",
      hace: { navega: "/compras/facturas/[id]/notas/nueva" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "guardar-nota-de-credito",
      texto: "catalogo.accion.guardar",
      hace: { envia: "notas_de_credito_de_proveedor.registrar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "guardar-nota-de-debito",
      texto: "catalogo.accion.guardar",
      hace: { envia: "notas_de_debito_de_proveedor.registrar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "anular-nota-de-credito",
      texto: "ventas.ticket.anular",
      hace: { envia: "notas_de_credito_de_proveedor.anular" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "anular-nota-de-debito",
      texto: "ventas.ticket.anular",
      hace: { envia: "notas_de_debito_de_proveedor.anular" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "enlace-a-las-notas",
      texto: "compras.factura.notas_de_credito",
      hace: { navega: "/compras/facturas/[id]/notas" },
      sinPermiso: "AUSENTE",
    },
  ],
  estados: {
    VIGENTE: "compras.notas.vigente",
    ANULADA: "compras.orden.anulada",
    SALDADA_POR_NOTAS: "compras.notas.saldada_por_notas",
    SALDO_A_FAVOR: "compras.notas.saldo_a_favor",
    SIN_PERMISO: "compras.error.sin_permiso",
    ERROR: "compras.error.sin_permiso",
  },
  textos: {
    "compras.factura.motivo_de_la_diferencia": {
      usos: [
        "el campo del motivo de «Cargar nota», que aparece cuando el servidor rechaza al guardar por la diferencia con el total de la nota",
      ],
      fuente: DE_LA_DIFERENCIA,
    },
    "compras.factura.factura_que_corrige": {
      usos: ["rótulo de la factura que corrige cada nota en la lista de notas de crédito"],
      fuente: DE_LA_LISTA,
    },
    "fiscal.pantalla.sin_notas": {
      usos: ["la lista de notas de crédito vacía"],
      fuente: DE_LA_LISTA,
    },
    "fiscal.pantalla.listado_pagina_siguiente": {
      usos: ["«Página siguiente» de la lista de notas de crédito"],
      fuente: DE_LA_LISTA,
    },
    "compras.notas.devoluciones_que_cubre": {
      usos: [
        `${USO}textos-de-notas.ts`,
        "encabezado de los tildes de «Cargar nota» (solo crédito, con devoluciones pendientes)",
      ],
      fuente: DE_LA_NOTA_PENDIENTE,
    },
    "compras.notas.titulo": {
      usos: [`${USO}textos-de-notas.ts`, "título de «Notas de la factura»"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.notas.cargar_titulo": {
      usos: [`${USO}textos-de-notas.ts`, "título de «Cargar una nota del proveedor»"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.factura.periodo": {
      usos: [`${USO}textos-de-notas.ts`, "rótulo del período (mes de IVA) de la nota; opcional"],
      fuente: DEL_PERIODO,
    },
    "compras.factura.aviso_periodo_tardio": {
      usos: [
        `${USO}textos-de-notas.ts`,
        "aviso debajo del período cuando la fecha de la nota es de un mes anterior; no bloquea",
      ],
      fuente: DEL_PERIODO,
    },
    "compras.notas.total_de_la_factura": {
      usos: ["rótulo del total de la factura en «Notas de la factura»"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.notas.creditos_vigentes": {
      usos: ["rótulo de lo que acreditan las notas de crédito vigentes"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.notas.debitos_vinculados": {
      usos: ["rótulo de lo que suman las notas de débito vinculadas"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.notas.importe_a_pagar": {
      usos: ["rótulo del neto de la factura que calcula el servidor"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.notas.todavia_se_puede_acreditar": {
      usos: ["rótulo del tope de lo acreditable en «Cargar nota de crédito»"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.notas.saldada_por_notas": {
      usos: [
        "estado de la factura con neto cero, en «Notas de la factura» y en la ficha de la compra",
      ],
      fuente: DE_LA_MAQUETA,
    },
    "compras.notas.saldo_a_favor": {
      usos: ["estado de la factura con un pago mayor que el neto de hoy (informativo)"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.notas.cargar_nota_de_debito": {
      usos: ["botón de «Notas de la factura» hacia la carga de una nota de débito"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.notas.vigente": {
      usos: ["estado de una nota vigente"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.notas.total_de_la_nota": {
      usos: ["rótulo del total que dice el papel de la nota"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.error.nota_con_pago": {
      usos: ["error al anular una nota de crédito que un pago ya descontó"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.factura.cargar_nota_de_credito": {
      usos: ["botón de «Notas de la factura» hacia la carga de una nota de crédito"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.factura.notas_de_credito": {
      usos: [
        "enlace de la ficha de la compra y del detalle de la factura hacia «Notas de la factura»",
        "título de «Notas de crédito» (lista de la empresa) y su entrada del menú",
      ],
      fuente: DE_LA_MAQUETA,
    },
    "ventas.ticket.anular": {
      usos: ["botón de la hoja de anular una nota"],
      fuente: DE_LA_MAQUETA,
    },
    "catalogo.accion.guardar": { usos: ["botón que guarda la nota"], fuente: DE_LA_MAQUETA },
    "compras.orden.anulada": { usos: ["estado de una nota anulada"], fuente: DE_LA_MAQUETA },
    "compras.error.sin_permiso": {
      usos: ["cualquier error de las pantallas (el genérico, interfaz sobria)"],
      fuente: DE_LA_MAQUETA,
    },
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDeNotasDeCompras;
