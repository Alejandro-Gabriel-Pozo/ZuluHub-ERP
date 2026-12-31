import type { FichaDePantalla } from "./ficha-de-mesas";

/**
 * LA FICHA DEL LISTADO DE COMPROBANTES CON SUS PENDIENTES DE FACTURAR (anular y «por cliente» tienen la suya) (DDD:174). Declara lo que las pantallas YA ofrecen (no crea botones, textos, acciones ni permisos) y la comprueba
 * `ficha-de-comprobantes.test.ts`. La fuente de cada texto es la que dice el catálogo, citada tal cual. Sin permiso, «Emitir» no se ofrece y «Anular» sale apagado con su motivo: decide el servidor.
 * Previene: una pantalla sin declarar, un texto sin fuente o un botón con una acción que no existe.
 */

const t = <F>(fuente: F, ...usos: readonly string[]) => ({ usos, fuente }) as const;
const FUENTE_1 = {
  decidio:
    "según el catálogo: «Interfaz base (W2): lo que dicen los patrones de conexión, de envío y de sesión. La interfaz recibe estos textos ya resueltos; nacen acá para que cada pantalla no invente los suyos.»",
  donde: "src/capacidades/vocabulario/catalogo-nucleo.ts (comentario de la clave)",
} as const;
const FUENTE_2 = {
  decidio:
    "según el catálogo: «La etiqueta junto al estado ‹Autorizada›. CONTRATO D-29: ‹Anulación parcial› o ‹Anulación total›.»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-pantallas.ts (comentario de la clave)",
} as const;
const FUENTE_3 = {
  decidio:
    'según el catálogo: «Qué es el comprobante: ‹Factura B 0001-00001234› (CONTRATO: ‹Título "Factura B 0001-00001234"›; GUIA: ‹Corresponde a Factura B 0001-00000042 del 14/10/2026›; ‹nota de crédito› y ‹nota de débito› en GUIA, en minúscula dentro de una frase).»',
  donde: "src/capacidades/vocabulario/catalogo-fiscal-pantallas.ts (comentario de la clave)",
} as const;
const FUENTE_4 = {
  decidio:
    "según el catálogo: «El cliente: el consumidor final (PROTO) y el tipo de documento (GUIA: ‹CUIT o DNI›; CUIL, CDI y Pasaporte: aprobados por el backend en su mensaje del 2026-10-28)…»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-pantallas.ts (comentario de la clave)",
} as const;
const FUENTE_5 = {
  decidio:
    "según el catálogo: «E1 §10 (`Pedernal-docs/11-especificaciones/e1-facturador-especificacion.md`): textos de facturar un ticket. POR APROBAR por el dueño (S5 §3). ‹Venta› de `venta-rapida.html:352`; ‹N.º› de `ticket.html:24`…»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-emitir.ts (comentario de la clave)",
} as const;
const FUENTE_6 = {
  decidio:
    "según el catálogo: «Los siete estados de un comprobante (D-25). CONTRATO D-25: ‹Pendiente = Pendiente de enviar; En validación = Validando; Autorizado = Autorizada; Rechazado = Rechazada; Incierto = Confirmando; Conflicto = Requiere revisión; Descartado = Descartada›.»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-pantallas.ts (comentario de la clave)",
} as const;
const FUENTE_7 = {
  decidio:
    "según el catálogo: «RESPUESTA-DUEÑO-2026-10-29: el botón que aplica los filtros se llama ‹Aplicar filtros› (y ‹Ver comprobantes› queda solo para la elección de sucursal), y la fecha que no existe en el calendario (por ejemplo 31 de febrero) se dice por campo.»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-pantallas.ts (comentario de la clave)",
} as const;
const FUENTE_8 = {
  decidio:
    "según el catálogo: «Aprobado por el dueño el 2026-10-29 (respuesta en la sesión web del carril web): el rótulo del selector de sucursal, la invitación a elegir cuando todavía no eligió (D-36), el botón de esa elección ‹Ver comprobantes› (el del prototipo, ‹Ver {{cantidad}}…»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-pantallas.ts (comentario de la clave)",
} as const;
const FUENTE_9 = {
  decidio:
    "según el catálogo: «CONTRATO, pantalla 1, ‹Acciones›: ‹+ Emitir› abre Emitir (`comprobantes.emitir_manual`). D-93 / D-95 (Pedernal-docs, `11-especificaciones/facturador-contratos-de-pantalla.md`, 2026-11-03), punto 7: NO se muestra cuando la persona no puede emitir.»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-emitir.ts (comentario de la clave)",
} as const;
const FUENTE_10 = {
  decidio:
    "según el catálogo: «CONTRATO-LISTADO, ‹Estados›: vacío ‹No hay comprobantes con esos filtros. Probá con otro período o tocá ‹Limpiar›.›; error ‹No pudimos cargar la lista. Probá de nuevo.› más la referencia PD-… (la referencia es `error.referencia`).»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-pantallas.ts (comentario de la clave)",
} as const;
const FUENTE_11 = {
  decidio:
    "según el catálogo: «Filtro inválido en el listado. Fuente: guía `06-facturador-pantallas-y-mensajes.md` §4.6 (Consultas): `FECHAS_INVERTIDAS` ‹La fecha ‹desde› es posterior a ‹hasta›.› y `TEXTO_DEMASIADO_LARGO` ‹Buscá con menos letras.›.»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-pantallas.ts (comentario de la clave)",
} as const;
const FUENTE_12 = {
  decidio: 'según el catálogo: «CONTRATO-LISTADO, ‹Acciones›: ‹"Filtros (n)" y "Limpiar"›.»',
  donde: "src/capacidades/vocabulario/catalogo-fiscal-pantallas.ts (comentario de la clave)",
} as const;
const FUENTE_13 = {
  decidio: "según el catálogo: «CONTRATO: paginación ‹Página siguiente›.»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-pantallas.ts (comentario de la clave)",
} as const;
const FUENTE_14 = {
  decidio:
    "según el catálogo: «Las opciones del período. CONTRATO-LISTADO: ‹Período (Hoy, Últimos 7 días, Este mes, Todo, Personalizado)›. ‹Últimos 7 días› incluye hoy (hoy y los 6 anteriores): D-54, confirmada por el dueño el 2026-10-29.»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-pantallas.ts (comentario de la clave)",
} as const;
const FUENTE_15 = {
  decidio:
    "según el catálogo: «Aprobado por el dueño el 2026-10-29 (respuesta a un cuestionario en la sesión web del carril web; D-58 y D-60): en el filtro ‹Punto de venta›, el que no está activo (dado de baja o nuevo sin uso) se ve ‹00003 · No activo›; el activo, solo ‹00003›.»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-pantallas.ts (comentario de la clave)",
} as const;
const FUENTE_16 = {
  decidio:
    'según el catálogo: «Rótulos de los filtros y de las columnas. CONTRATO-LISTADO, tabla de datos: ‹Período›, ‹Estado›, ‹Letra›, ‹Punto de venta› (ya está arriba: `rotulo_punto_de_venta`), ‹Búsqueda "Nombre o CUIT"› (el texto del campo de búsqueda), y la fila ‹Por fila: fecha,…»',
  donde: "src/capacidades/vocabulario/catalogo-fiscal-pantallas.ts (comentario de la clave)",
} as const;
const FUENTE_17 = {
  decidio:
    "según el catálogo: «Aprobado por el dueño el 2026-10-29 (respuesta en la sesión web del carril web): los rótulos de las dos fechas del período ‹Personalizado›. Fuente de la redacción: GUIA §4.6, `FECHAS_INVERTIDAS` (‹La fecha ‹desde› es posterior a ‹hasta›.›).»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-pantallas.ts (comentario de la clave)",
} as const;
const FUENTE_18 = {
  decidio:
    "según el catálogo: «Se le suma el uso del bloque de servicio del comprobante impreso (versión 5 del modelo): el dueño, 10/12/2026, ‹Sí, aprobados los rótulos› (DEC-FIS-018).»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-pantallas.ts (comentario de la clave)",
} as const;
const FUENTE_19 = {
  decidio:
    "según el catálogo: «Aprobado por el dueño el 2026-10-29 (respuesta en la sesión web del carril web): el documento de un consumidor final sin identificar se ve ‹—›.»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-pantallas.ts (comentario de la clave)",
} as const;
const FUENTE_20 = {
  decidio:
    "según el catálogo: «Aprobado por el dueño el 2026-10-29 (respuesta en la sesión web del carril web): el encabezado ‹Comprobantes› (celular y escritorio), que es también el rótulo de la barra inferior. (La guía §P3 la llama ‹Comprobantes emitidos›…»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-pantallas.ts (comentario de la clave)",
} as const;
const FUENTE_21 = {
  decidio:
    "según el catálogo: «‹Sin filtrar› de las listas. CONTRATO-LISTADO: Estado ‹Todos›, Punto de venta ‹Todos›, Letra ‹Todas›. El filtro de Estado ofrece ‹Todos› y los siete estados de D-25 (D-52, confirmada por el dueño el 2026-10-29).»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-pantallas.ts (comentario de la clave)",
} as const;
const FUENTE_22 = {
  decidio:
    "según el catálogo: «Encargo S5 (`orquestacion-ola-1.md`), decisión 57 (`catalogo-y-niveles-maqueta.md:1333`) y el prototipo `listado.html` (`index.html:11`): el título de la lista y el enlace que lleva a ella.»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-emitir.ts (comentario de la clave)",
} as const;
const FUENTE_23 = {
  decidio:
    "según el catálogo: «Decisión 175 (lo menos posible) y el patrón del aviso vacío de `listado.html`; el vacío de comprobantes (‹Todavía no emitiste comprobantes›) sería falso acá.»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-emitir.ts (comentario de la clave)",
} as const;
const FUENTE_24 = {
  decidio:
    "según el catálogo: «Rótulos de los datos. PROTO: ‹Fecha›, ‹CAE›, ‹Cliente›, ‹Renglones›, ‹Total› y ‹CAE … · vence 24/10/2026›. ‹Punto de venta›: CONTRATO (‹Punto de venta y origen› entre lo que se ve). No hay rótulo ‹Número›: ya está en el título.»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-pantallas.ts (comentario de la clave)",
} as const;
const FUENTE_25 = {
  decidio:
    "según el catálogo: «Fuente: Dueño, 2026-11-05: prototipo B de ‹Elegir sucursal al ingresar› (https://claude.ai/artifact/EjPJnzT6Ai6iZnXARXqqij), que trae el botón ‹Continuar› textual.»",
  donde: "src/capacidades/vocabulario/catalogo-sesion-y-empresa.ts (comentario de la clave)",
} as const;
const FUENTE_26 = {
  decidio:
    "según el catálogo: «Fuente: dueño, 13/11/2026, `decisiones-del-dueno-2026-11.md` línea 110: ‹Mostrador› es el grupo del área Ventas que contiene ‹Venta rápida›.»",
  donde: "src/capacidades/vocabulario/catalogo-sesion-y-empresa.ts (comentario de la clave)",
} as const;
const FUENTE_27 = {
  decidio:
    "el dueño, 29/12/2026, punto 13 c: columna «Motivo» de «Pendientes de facturar», «Lista para facturar» (DEC-FIS-074 y DEC-FIS-087)",
  donde: "arquitectura/decisiones/autorizaciones-del-dueno.md, acta A-94",
} as const;
const FUENTE_28 = {
  decidio: "el dueño, 29/12/2026: «Seña sin facturar», con la fecha del cobro (DEC-FIS-083)",
  donde: "arquitectura/decisiones/autorizaciones-del-dueno.md, acta A-103 punto 1",
} as const;
const FUENTE_DE_LA_PENALIDAD = {
  decidio:
    "el dueño, A-112 punto 12: lo retenido sin factura va a «Pendientes de facturar»; el rótulo es SUPUESTO (DEC-RES-158)",
  donde: "arquitectura/decisiones/registro/DEC-RES-158.json",
} as const;
const FUENTE_29 = {
  decidio: "el dueño, 28/12/2026: el aviso de las noches sin pasar a la cuenta (DEC-FIS-069)",
  donde: "arquitectura/decisiones/autorizaciones-del-dueno.md, acta A-84",
} as const;
const FUENTE_30 = {
  decidio: "según el catálogo: la habitación de «Cargar reserva», reusada",
  donde: "src/capacidades/vocabulario/textos-de-cargar-reserva.ts",
} as const;

export const FICHA_DE_LISTADO_DE_COMPROBANTES = {
  archivos: [
    "apps/web/app/s/app/(operacion)/facturacion/comprobantes/page.tsx",
    "apps/web/app/s/app/(operacion)/facturacion/comprobantes/pendientes/page.tsx",
    "apps/web/ui/plantillas/facturacion/PantallaDeListadoDeComprobantes.tsx",
    "apps/web/ui/plantillas/facturacion/PantallaDePendientesDeFacturar.tsx",
    "apps/web/ui/plantillas/facturacion/FormularioDeFiltros.cliente.tsx",
    "apps/web/ui/plantillas/facturacion/EleccionDeSucursal.cliente.tsx",
    "apps/web/ui/plantillas/facturacion/modelo-del-listado.ts",
    "apps/web/ui/plantillas/facturacion/modelo-de-pendientes.ts",
    "apps/web/ui/plantillas/facturacion/filtros-del-listado.ts",
  ],
  rutas: ["/facturacion/comprobantes", "/facturacion/comprobantes/pendientes"],
  titulo: "fiscal.pantalla.listado_titulo",
  acceso: "comprobantes.ver",
  botones: [
    {
      id: "emitir",
      texto: "fiscal.pantalla.listado_emitir",
      hace: { navega: "/facturacion/emitir" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "pendientes",
      texto: "fiscal.pantalla.pendientes_titulo",
      hace: { navega: "/facturacion/comprobantes/pendientes" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "aplicar",
      texto: "fiscal.pantalla.listado_aplicar",
      hace: { navega: "/facturacion/comprobantes" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "limpiar",
      texto: "fiscal.pantalla.listado_limpiar",
      hace: { navega: "/facturacion/comprobantes" },
      sinPermiso: "AUSENTE",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "conexion.enviando": t(FUENTE_1, "modelo-del-listado.ts"),
    "fiscal.pantalla.anulacion_parcial": t(
      FUENTE_2,
      "modelo-del-detalle.ts (se muestra en esta pantalla)",
    ),
    "fiscal.pantalla.anulacion_total": t(
      FUENTE_2,
      "modelo-del-detalle.ts (se muestra en esta pantalla)",
    ),
    "fiscal.pantalla.comprobante_con_numero": t(
      FUENTE_3,
      "modelo-del-detalle.ts (se muestra en esta pantalla)",
    ),
    "fiscal.pantalla.comprobante_sin_numero": t(FUENTE_3, "filtros-del-listado.ts"),
    "fiscal.pantalla.consumidor_final": t(FUENTE_4, "modelo-del-listado.ts"),
    "fiscal.pantalla.documento": t(FUENTE_4, "modelo-del-detalle.ts (se muestra en esta pantalla)"),
    "fiscal.pantalla.emitir_venta_numero": t(FUENTE_5, "modelo-de-pendientes.ts"),
    "fiscal.pantalla.estado_autorizado": t(FUENTE_6, "filtros-del-listado.ts"),
    "fiscal.pantalla.estado_conflicto": t(FUENTE_6, "filtros-del-listado.ts"),
    "fiscal.pantalla.estado_descartado": t(FUENTE_6, "filtros-del-listado.ts"),
    "fiscal.pantalla.estado_en_validacion": t(FUENTE_6, "filtros-del-listado.ts"),
    "fiscal.pantalla.estado_incierto": t(FUENTE_6, "filtros-del-listado.ts"),
    "fiscal.pantalla.estado_pendiente": t(FUENTE_6, "filtros-del-listado.ts"),
    "fiscal.pantalla.estado_rechazado": t(FUENTE_6, "filtros-del-listado.ts"),
    "fiscal.pantalla.listado_aplicar": t(FUENTE_7, "filtros-del-listado.ts"),
    "fiscal.pantalla.listado_elegir_sucursal": t(FUENTE_8, "modelo-del-listado.ts"),
    "fiscal.pantalla.listado_emitir": t(FUENTE_9, "modelo-del-listado.ts"),
    "fiscal.pantalla.listado_error": t(FUENTE_10, "modelo-del-listado.ts"),
    "fiscal.pantalla.listado_error_fecha_desde_no_existe": t(FUENTE_7, "modelo-del-listado.ts"),
    "fiscal.pantalla.listado_error_fecha_hasta_no_existe": t(FUENTE_7, "modelo-del-listado.ts"),
    "fiscal.pantalla.listado_error_fechas_invertidas": t(FUENTE_11, "modelo-del-listado.ts"),
    "fiscal.pantalla.listado_error_texto_demasiado_largo": t(FUENTE_11, "modelo-del-listado.ts"),
    "fiscal.pantalla.listado_filtros": t(FUENTE_12, "filtros-del-listado.ts"),
    "fiscal.pantalla.listado_limpiar": t(FUENTE_12, "filtros-del-listado.ts"),
    "fiscal.pantalla.listado_pagina_siguiente": t(
      FUENTE_13,
      "modelo-del-listado.ts",
      "modelo-de-pendientes.ts",
    ),
    "fiscal.pantalla.listado_periodo_este_mes": t(FUENTE_14, "filtros-del-listado.ts"),
    "fiscal.pantalla.listado_periodo_hoy": t(FUENTE_14, "filtros-del-listado.ts"),
    "fiscal.pantalla.listado_periodo_personalizado": t(FUENTE_14, "filtros-del-listado.ts"),
    "fiscal.pantalla.listado_periodo_todo": t(FUENTE_14, "filtros-del-listado.ts"),
    "fiscal.pantalla.listado_periodo_ultimos_7_dias": t(FUENTE_14, "filtros-del-listado.ts"),
    "fiscal.pantalla.listado_punto_de_venta_no_activo": t(FUENTE_15, "filtros-del-listado.ts"),
    "fiscal.pantalla.listado_rotulo_buscar": t(FUENTE_16, "filtros-del-listado.ts"),
    "fiscal.pantalla.listado_rotulo_comprobante": t(FUENTE_16, "modelo-del-listado.ts"),
    "fiscal.pantalla.listado_rotulo_desde": t(FUENTE_17, "filtros-del-listado.ts"),
    "fiscal.pantalla.listado_rotulo_documento": t(FUENTE_16, "modelo-del-listado.ts"),
    "fiscal.pantalla.listado_rotulo_estado": t(
      FUENTE_16,
      "modelo-del-listado.ts",
      "filtros-del-listado.ts",
    ),
    "fiscal.pantalla.listado_rotulo_hasta": t(FUENTE_18, "filtros-del-listado.ts"),
    "fiscal.pantalla.listado_rotulo_letra": t(FUENTE_16, "filtros-del-listado.ts"),
    "fiscal.pantalla.listado_rotulo_periodo": t(FUENTE_16, "filtros-del-listado.ts"),
    "fiscal.pantalla.listado_rotulo_sucursal": t(FUENTE_8, "modelo-del-listado.ts"),
    "fiscal.pantalla.listado_sin_documento": t(FUENTE_19, "modelo-del-listado.ts"),
    "fiscal.pantalla.listado_sucursal_cerrada": t(FUENTE_8, "modelo-del-listado.ts"),
    "fiscal.pantalla.listado_titulo": t(FUENTE_20, "comprobantes/page.tsx"),
    "fiscal.pantalla.listado_todas": t(FUENTE_21, "filtros-del-listado.ts"),
    "fiscal.pantalla.listado_todos": t(FUENTE_21, "filtros-del-listado.ts"),
    "fiscal.pantalla.listado_vacio": t(FUENTE_10, "modelo-del-listado.ts"),
    "fiscal.pantalla.listado_ver_comprobantes": t(FUENTE_8, "modelo-del-listado.ts"),
    "fiscal.pantalla.pendientes_titulo": t(
      FUENTE_22,
      "comprobantes/pendientes/page.tsx",
      "modelo-del-listado.ts",
    ),
    "fiscal.pantalla.pendientes_vacio": t(FUENTE_23, "modelo-de-pendientes.ts"),
    "fiscal.pantalla.pendientes_rotulo_motivo": t(FUENTE_27, "modelo-de-pendientes.ts"),
    "fiscal.pantalla.pendientes_lista_para_facturar": t(FUENTE_27, "modelo-de-pendientes.ts"),
    "fiscal.pantalla.pendientes_sena_sin_facturar": t(FUENTE_28, "modelo-de-pendientes.ts"),
    "fiscal.pantalla.pendientes_penalidad_sin_facturar": t(
      FUENTE_DE_LA_PENALIDAD,
      "modelo-de-pendientes.ts",
    ),
    "fiscal.pantalla.pendientes_falta_pasar": t(FUENTE_29, "modelo-de-pendientes.ts"),
    "reservas.cargar_reserva.habitacion_n": t(FUENTE_30, "modelo-de-pendientes.ts"),
    "fiscal.pantalla.rotulo_cliente": t(FUENTE_24, "modelo-del-listado.ts"),
    "fiscal.pantalla.rotulo_fecha": t(FUENTE_24, "modelo-del-listado.ts"),
    "fiscal.pantalla.rotulo_punto_de_venta": t(
      FUENTE_24,
      "modelo-del-listado.ts",
      "filtros-del-listado.ts",
    ),
    "fiscal.pantalla.rotulo_total": t(FUENTE_24, "modelo-del-listado.ts"),
    "fiscal.pantalla.tipo_factura": t(FUENTE_3, "filtros-del-listado.ts"),
    "fiscal.pantalla.tipo_nota_de_credito": t(
      FUENTE_3,
      "modelo-del-detalle.ts (se muestra en esta pantalla)",
    ),
    "fiscal.pantalla.tipo_nota_de_debito": t(
      FUENTE_3,
      "modelo-del-detalle.ts (se muestra en esta pantalla)",
    ),
    "sucursal.continuar": t(FUENTE_25, "modelo-del-listado.ts"),
    "sucursal.elegir": t(FUENTE_26, "modelo-del-listado.ts"),
  },
  estadoDeLaFicha: "TERMINADA",
} as const satisfies FichaDePantalla;
