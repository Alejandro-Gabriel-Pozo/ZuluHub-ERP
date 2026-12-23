import type { FichaDePantalla } from "./ficha-de-mesas";

/**
 * LA FICHA DE LA IMPRESIÓN DE UN COMPROBANTE (DDD:174). Declara lo que las pantallas YA ofrecen (no crea botones, textos, acciones ni permisos) y la comprueba
 * `ficha-de-comprobantes.test.ts`. La fuente de cada texto es la que dice el catálogo, citada tal cual. Sin permiso, «Emitir» no se ofrece y «Anular» sale apagado con su motivo: decide el servidor.
 * Previene: una pantalla sin declarar, un texto sin fuente o un botón con una acción que no existe.
 */

const t = <F>(fuente: F, ...usos: readonly string[]) => ({ usos, fuente }) as const;
const FUENTE_1 = {
  decidio:
    "según el catálogo: «Aprobados por el dueño el 2026-10-29 (cuestionario en la sesión web del carril web): el nombre de la fila de una alícuota sin IVA, ‹Exento› y ‹No gravado› (una fila por tipo); el aviso de la letra C, ‹El importe supera lo facturado.› (sin bloqueo, D-72)…»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-pantallas.ts (comentario de la clave)",
} as const;
const FUENTE_2 = {
  decidio:
    "según el catálogo: «Rótulos de los datos. PROTO: ‹Fecha›, ‹CAE›, ‹Cliente›, ‹Renglones›, ‹Total› y ‹CAE … · vence 24/10/2026›. ‹Punto de venta›: CONTRATO (‹Punto de venta y origen› entre lo que se ve). No hay rótulo ‹Número›: ya está en el título.»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-pantallas.ts (comentario de la clave)",
} as const;
const FUENTE_3 = {
  decidio:
    'según el catálogo: «Qué es el comprobante: ‹Factura B 0001-00001234› (CONTRATO: ‹Título "Factura B 0001-00001234"›; GUIA: ‹Corresponde a Factura B 0001-00000042 del 14/10/2026›; ‹nota de crédito› y ‹nota de débito› en GUIA, en minúscula dentro de una frase).»',
  donde: "src/capacidades/vocabulario/catalogo-fiscal-pantallas.ts (comentario de la clave)",
} as const;
const FUENTE_4 = {
  decidio:
    "según el catálogo: «Padre, 15/12/2026, por delegación del dueño (fila 173; DEC-FIS-046), sobre el concepto del dueño ‹B como en Arca› (DEC-FIS-045): el rótulo, en plural como la RG 1415 Anexo II B.e y RCEL, en las casillas de Emitir, Emitir desde una venta y Anular, en ‹Revisar›…»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-imprimir.ts (comentario de la clave)",
} as const;
const FUENTE_5 = {
  decidio:
    "según el catálogo: «Dueño, 2026-10-29, Q17 pregunta 4. También nombra la opción vacía del selector (como ‹Provincia›), sin texto nuevo.»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-configuracion.ts (comentario de la clave)",
} as const;
const FUENTE_6 = {
  decidio: "según el catálogo: «Dueño, 2026-11-03, D-82 (rótulos aprobados).»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-configuracion.ts (comentario de la clave)",
} as const;
const FUENTE_7 = {
  decidio: "según el catálogo: «Dueño, 2026-10-29, Q17 pregunta 4.»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-configuracion.ts (comentario de la clave)",
} as const;
const FUENTE_8 = {
  decidio: "según el catálogo: «Dueño, 2026-10-29, cuestionario de las 17:45Z, pregunta 3.»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-configuracion.ts (comentario de la clave)",
} as const;
const FUENTE_9 = {
  decidio:
    "según el catálogo: «El cliente: el consumidor final (PROTO) y el tipo de documento (GUIA: ‹CUIT o DNI›; CUIL, CDI y Pasaporte: aprobados por el backend en su mensaje del 2026-10-28)…»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-pantallas.ts (comentario de la clave)",
} as const;
const FUENTE_10 = {
  decidio:
    "según el catálogo: «EMITIR-HTML, línea 31: ‹Cantidad›. D-93 / D-95 (Pedernal-docs, `11-especificaciones/facturador-contratos-de-pantalla.md`, 2026-11-03), punto 2: rótulos aprobados tal cual.»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-emitir.ts (comentario de la clave)",
} as const;
const FUENTE_11 = {
  decidio:
    "según el catálogo: «D-93 / D-95 (Pedernal-docs, `11-especificaciones/facturador-contratos-de-pantalla.md`, 2026-11-03), punto 3: se ofrecen las 11. ARCA-016, Id 9: ‹Cliente del Exterior›.»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-emitir.ts (comentario de la clave)",
} as const;
const FUENTE_12 = {
  decidio:
    "según el catálogo: «D-93 / D-95 (Pedernal-docs, `11-especificaciones/facturador-contratos-de-pantalla.md`, 2026-11-03), punto 3: se ofrecen las 11. ARCA-016, Id 5: ‹Consumidor Final›.»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-emitir.ts (comentario de la clave)",
} as const;
const FUENTE_13 = {
  decidio:
    "según el catálogo: «D-93 / D-95 (Pedernal-docs, `11-especificaciones/facturador-contratos-de-pantalla.md`, 2026-11-03), punto 3: se ofrecen las 11. ARCA-016, Id 4: ‹IVA Sujeto Exento› (igual a D-44).»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-emitir.ts (comentario de la clave)",
} as const;
const FUENTE_14 = {
  decidio:
    "según el catálogo: «D-93 / D-95 (Pedernal-docs, `11-especificaciones/facturador-contratos-de-pantalla.md`, 2026-11-03), punto 3: se ofrecen las 11. ARCA-016, Id 10: ‹IVA Liberado – Ley N° 19.640›.»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-emitir.ts (comentario de la clave)",
} as const;
const FUENTE_15 = {
  decidio:
    "según el catálogo: «D-93 / D-95 (Pedernal-docs, `11-especificaciones/facturador-contratos-de-pantalla.md`, 2026-11-03), punto 3: se ofrecen las 11. ARCA-016, Id 15: ‹IVA No Alcanzado›.»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-emitir.ts (comentario de la clave)",
} as const;
const FUENTE_16 = {
  decidio:
    "según el catálogo: «D-93 / D-95 (Pedernal-docs, `11-especificaciones/facturador-contratos-de-pantalla.md`, 2026-11-03), punto 3: se ofrecen las 11. ARCA-016, Id 13: ‹Monotributista Social›.»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-emitir.ts (comentario de la clave)",
} as const;
const FUENTE_17 = {
  decidio:
    "según el catálogo: «D-93 / D-95 (Pedernal-docs, `11-especificaciones/facturador-contratos-de-pantalla.md`, 2026-11-03), punto 3: se ofrecen las 11. ARCA-016, Id 6: ‹Responsable Monotributo› (igual a D-44).»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-emitir.ts (comentario de la clave)",
} as const;
const FUENTE_18 = {
  decidio:
    "según el catálogo: «D-93 / D-95 (Pedernal-docs, `11-especificaciones/facturador-contratos-de-pantalla.md`, 2026-11-03), punto 3: se ofrecen las 11. ARCA-016, Id 16: ‹Monotributo Trabajador Independiente Promovido›.»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-emitir.ts (comentario de la clave)",
} as const;
const FUENTE_19 = {
  decidio:
    "según el catálogo: «D-93 / D-95 (Pedernal-docs, `11-especificaciones/facturador-contratos-de-pantalla.md`, 2026-11-03), punto 3: se ofrecen las 11. ARCA-016, Id 7: ‹Sujeto No Categorizado›.»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-emitir.ts (comentario de la clave)",
} as const;
const FUENTE_20 = {
  decidio:
    "según el catálogo: «D-93 / D-95 (Pedernal-docs, `11-especificaciones/facturador-contratos-de-pantalla.md`, 2026-11-03), punto 3: se ofrecen las 11. ARCA-016, Id 8: ‹Proveedor del Exterior›.»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-emitir.ts (comentario de la clave)",
} as const;
const FUENTE_21 = {
  decidio:
    "según el catálogo: «D-93 / D-95 (Pedernal-docs, `11-especificaciones/facturador-contratos-de-pantalla.md`, 2026-11-03), punto 3: se ofrecen las 11…»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-emitir.ts (comentario de la clave)",
} as const;
const FUENTE_22 = {
  decidio:
    "según el catálogo: «EMITIR-HTML, línea 29: ‹Descripción›. D-93 / D-95 (Pedernal-docs, `11-especificaciones/facturador-contratos-de-pantalla.md`, 2026-11-03), punto 2: rótulos aprobados tal cual.»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-emitir.ts (comentario de la clave)",
} as const;
const FUENTE_23 = {
  decidio:
    "según el catálogo: «EMITIR-HTML, línea 34: ‹IVA› (la alícuota del renglón). D-93 / D-95 (Pedernal-docs, `11-especificaciones/facturador-contratos-de-pantalla.md`, 2026-11-03), punto 2: rótulos aprobados tal cual.»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-emitir.ts (comentario de la clave)",
} as const;
const FUENTE_24 = {
  decidio:
    "según el catálogo: «D-93 / D-95 (Pedernal-docs, `11-especificaciones/facturador-contratos-de-pantalla.md`, 2026-11-03), punto 4: ‹Precio› donde la empresa no discrimina IVA (D-85: en letra C solo vale IVA incluido); como ‹Importe a anular› de D-75.»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-emitir.ts (comentario de la clave)",
} as const;
const FUENTE_25 = {
  decidio:
    "según el catálogo: «EMITIR-HTML, línea 32: ‹Precio con IVA› (D-85: el precio de cada renglón es con IVA incluido). D-93 / D-95 (Pedernal-docs, `11-especificaciones/facturador-contratos-de-pantalla.md`, 2026-11-03), punto 2: rótulos aprobados tal cual.»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-emitir.ts (comentario de la clave)",
} as const;
const FUENTE_26 = {
  decidio:
    "según el catálogo: «Dueño, 2026-11-04, D-111 y D-105: el parcial que cierra una hoja que no es la última (RG 1415, Anexo IV, punto 6 b) 2).»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-imprimir.ts (comentario de la clave)",
} as const;
const FUENTE_27 = {
  decidio:
    "según el catálogo: «Dueño, 2026-11-04, D-111: el botón del Detalle que abre la vista imprimible.»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-imprimir.ts (comentario de la clave)",
} as const;
const FUENTE_28 = {
  decidio:
    "según el catálogo: «Dueño, 15/12/2026, ‹Consumidor Final como cliente sin nombre, leyenda aparte› (DEC-FIS-048): el consumidor final sin nombre se imprime como cliente ‹Consumidor Final› (F mayúscula, distinto de `fiscal.pantalla.consumidor_final`, que usan otras pantallas)…»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-imprimir.ts (comentario de la clave)",
} as const;
const FUENTE_29 = {
  decidio:
    "según el catálogo: «Dueño, 2026-11-04, D-111: ‹COD.› antes del código del tipo de comprobante de tres dígitos (RG 1415, Anexo II, A.I.f; prototipo v8).»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-imprimir.ts (comentario de la clave)",
} as const;
const FUENTE_30 = {
  decidio:
    "según el catálogo: «Dueño, 2026-11-05, mensaje en la sesión del PDF (‹Apruebo el botón descargar PDFs›; el texto ‹Descargar PDF› es el de la propuesta técnica de la Fase 1 de esa fecha, punto (d)), ratificado por el orquestador el mismo día…»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-imprimir.ts (comentario de la clave)",
} as const;
const FUENTE_31 = {
  decidio:
    "según el catálogo: «Dueño, 15/12/2026, maqueta de factura aprobada (DEC-FIS-052): el rótulo del domicilio del emisor. Solo el emisor: el domicilio del receptor sigue con `fiscal.pantalla.config_df_domicilio_fiscal` (‹Domicilio›). Es el domicilio fiscal congelado al emitir…»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-imprimir.ts (comentario de la clave)",
} as const;
const FUENTE_32 = {
  decidio: "según el catálogo: «Dueño, 2026-11-04, D-111: el formato A4 (D-100).»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-imprimir.ts (comentario de la clave)",
} as const;
const FUENTE_33 = {
  decidio: "según el catálogo: «Dueño, 2026-11-04, D-111: el formato de 80 mm (D-100).»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-imprimir.ts (comentario de la clave)",
} as const;
const FUENTE_34 = {
  decidio:
    "según el catálogo: «Dueño, 2026-11-04, D-105: la numeración de las hojas, ‹Hoja 2 de 3›. RG 1415, Anexo IV, punto 6 b) 2: ‹Hoja 1 de n; 2 de n; … n de n› (Pedernal-docs/12-referencias-externas/arca-normas-de-comprobantes/rg1415_dcp.html).»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-imprimir.ts (comentario de la clave)",
} as const;
const FUENTE_35 = {
  decidio:
    "el dueño, 04/11/2026 (D-112) aprobó el rótulo; que la línea se omita sin número es SUPUESTO (DEC-0051)",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-imprimir.ts (comentario de la clave)",
} as const;
const FUENTE_36 = {
  decidio:
    "según el catálogo: «Dueño, 2026-11-04, D-111: la fila del neto de la letra A, una por alícuota (prototipo v8).»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-imprimir.ts (comentario de la clave)",
} as const;
const FUENTE_37 = {
  decidio:
    "según el catálogo: «Dueño, 2026-12-10, mensaje directo: ‹Sí, aprobados los rótulos› (DEC-FIS-018; `PR-FIS-INVENTARIO-de-textos-del-papel.md`, bloque 1): el primer rótulo del bloque de servicio de la factura, la nota de crédito y la de débito con período (versión 5 del modelo de…»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-imprimir.ts (comentario de la clave)",
} as const;
const FUENTE_38 = {
  decidio:
    "según el catálogo: «Dueño, 2026-11-04, D-111: el encabezado de la columna del importe de cada renglón (prototipo v8, aprobado).»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-imprimir.ts (comentario de la clave)",
} as const;
const FUENTE_39 = {
  decidio:
    "según el catálogo: «Dueño, 2026-11-04, D-111 y D-105: la primera fila de una hoja que continúa, con el parcial de la anterior (RG 1415, Anexo IV, punto 6 b) 2).»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-imprimir.ts (comentario de la clave)",
} as const;
const FUENTE_40 = {
  decidio:
    "según el catálogo: «Dueño, 2026-12-10, ‹Sí, aprobados los rótulos› (DEC-FIS-018): ‹para el pago› lo distingue del vencimiento del CAE, que la hoja ya imprime en ‹{cae} · vence {vencimiento}›.»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-imprimir.ts (comentario de la clave)",
} as const;
const FUENTE_41 = {
  decidio:
    "según el catálogo: «Se le suma el uso del bloque de servicio del comprobante impreso (versión 5 del modelo): el dueño, 10/12/2026, ‹Sí, aprobados los rótulos› (DEC-FIS-018).»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-pantallas.ts (comentario de la clave)",
} as const;
const FUENTE_42 = {
  decidio: "según el catálogo: «Un renglón: ‹2 × $ 4.500,00 · IVA 21 %› (PROTO).»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-pantallas.ts (comentario de la clave)",
} as const;
const FUENTE_43 = {
  decidio:
    "según el catálogo: «La alícuota ({alicuota}: 21, 10,5, 27, 5, 2,5, 0) sale de `Desc` de la grabación ARCA `corrida1/014-FEParamGetTiposIva-respuesta-http200.xml` (‹21%›, ‹10.5%›, ‹27%›, ‹5%›, ‹2.5%›, ‹0%›): el número coincide…»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-pantallas.ts (comentario de la clave)",
} as const;
const FUENTE_44 = {
  decidio: "según el catálogo: «PROTO: <title>Comprobante</title>.»",
  donde: "src/capacidades/vocabulario/catalogo-fiscal-pantallas.ts (comentario de la clave)",
} as const;

export const FICHA_DE_IMPRESION_DE_UN_COMPROBANTE = {
  archivos: [
    "apps/web/app/s/app/(operacion)/facturacion/comprobantes/[id]/imprimir/page.tsx",
    "apps/web/ui/plantillas/facturacion/PantallaDeImprimirComprobante.cliente.tsx",
    "apps/web/ui/plantillas/facturacion/impresion/modelo-de-la-hoja.ts",
    "apps/web/ui/plantillas/facturacion/impresion/fila-de-condicion-de-venta.ts",
    "apps/web/ui/plantillas/facturacion/impresion/fila-de-leyenda.ts",
    "apps/web/ui/plantillas/facturacion/impresion/filas-del-emisor.ts",
    "apps/web/ui/plantillas/facturacion/impresion/filas-de-servicio.ts",
  ],
  rutas: ["/facturacion/comprobantes/[id]/imprimir"],
  titulo: "fiscal.pantalla.titulo",
  acceso: "comprobantes.ver",
  botones: [
    {
      id: "imprimir",
      texto: "fiscal.pantalla.imprimir_boton",
      hace: { navega: "/facturacion/comprobantes/[id]/imprimir" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "descargar-pdf",
      texto: "fiscal.pantalla.imprimir_descargar_pdf",
      hace: { navega: "/facturacion/comprobantes/[id]/imprimir" },
      sinPermiso: "AUSENTE",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "fiscal.pantalla.anular_alicuota_exento": t(FUENTE_1, "impresion/modelo-de-la-hoja.ts"),
    "fiscal.pantalla.anular_alicuota_no_gravado": t(FUENTE_1, "impresion/modelo-de-la-hoja.ts"),
    "fiscal.pantalla.cae_con_vencimiento": t(FUENTE_2, "impresion/modelo-de-la-hoja.ts"),
    "fiscal.pantalla.comprobante_con_numero": t(FUENTE_3, "impresion/modelo-de-la-hoja.ts"),
    "fiscal.pantalla.condicion_de_venta": t(FUENTE_4, "impresion/fila-de-condicion-de-venta.ts"),
    "fiscal.pantalla.config_df_condicion_iva": t(
      FUENTE_5,
      "impresion/modelo-de-la-hoja.ts",
      "impresion/filas-del-emisor.ts",
    ),
    "fiscal.pantalla.config_df_domicilio_fiscal": t(FUENTE_6, "impresion/modelo-de-la-hoja.ts"),
    "fiscal.pantalla.config_df_inicio_actividades": t(FUENTE_7, "impresion/modelo-de-la-hoja.ts"),
    "fiscal.pantalla.config_df_razon_social": t(FUENTE_7, "impresion/filas-del-emisor.ts"),
    "fiscal.pantalla.config_pv_domicilio": t(FUENTE_8, "impresion/filas-del-emisor.ts"),
    "fiscal.pantalla.consumidor_final": t(FUENTE_9, "impresion/fila-de-leyenda.ts"),
    "fiscal.pantalla.corresponde_a": t(FUENTE_3, "impresion/modelo-de-la-hoja.ts"),
    "fiscal.pantalla.documento_cuit": t(FUENTE_9, "impresion/modelo-de-la-hoja.ts"),
    "fiscal.pantalla.emitir_cantidad": t(FUENTE_10, "impresion/modelo-de-la-hoja.ts"),
    "fiscal.pantalla.emitir_condicion_cliente_del_exterior": t(
      FUENTE_11,
      "modelo-de-emision.ts (se muestra en esta pantalla)",
    ),
    "fiscal.pantalla.emitir_condicion_consumidor_final": t(
      FUENTE_12,
      "modelo-de-emision.ts (se muestra en esta pantalla)",
    ),
    "fiscal.pantalla.emitir_condicion_exento": t(
      FUENTE_13,
      "modelo-de-emision.ts (se muestra en esta pantalla)",
    ),
    "fiscal.pantalla.emitir_condicion_iva_liberado": t(
      FUENTE_14,
      "modelo-de-emision.ts (se muestra en esta pantalla)",
    ),
    "fiscal.pantalla.emitir_condicion_iva_no_alcanzado": t(
      FUENTE_15,
      "modelo-de-emision.ts (se muestra en esta pantalla)",
    ),
    "fiscal.pantalla.emitir_condicion_monotributista_social": t(
      FUENTE_16,
      "modelo-de-emision.ts (se muestra en esta pantalla)",
    ),
    "fiscal.pantalla.emitir_condicion_monotributo": t(
      FUENTE_17,
      "modelo-de-emision.ts (se muestra en esta pantalla)",
    ),
    "fiscal.pantalla.emitir_condicion_monotributo_promovido": t(
      FUENTE_18,
      "modelo-de-emision.ts (se muestra en esta pantalla)",
    ),
    "fiscal.pantalla.emitir_condicion_no_categorizado": t(
      FUENTE_19,
      "modelo-de-emision.ts (se muestra en esta pantalla)",
    ),
    "fiscal.pantalla.emitir_condicion_proveedor_del_exterior": t(
      FUENTE_20,
      "modelo-de-emision.ts (se muestra en esta pantalla)",
    ),
    "fiscal.pantalla.emitir_condicion_responsable_inscripto": t(
      FUENTE_21,
      "modelo-de-emision.ts (se muestra en esta pantalla)",
    ),
    "fiscal.pantalla.emitir_descripcion": t(FUENTE_22, "impresion/modelo-de-la-hoja.ts"),
    "fiscal.pantalla.emitir_iva": t(FUENTE_23, "impresion/modelo-de-la-hoja.ts"),
    "fiscal.pantalla.emitir_precio": t(FUENTE_24, "impresion/modelo-de-la-hoja.ts"),
    "fiscal.pantalla.emitir_precio_con_iva": t(FUENTE_25, "impresion/modelo-de-la-hoja.ts"),
    "fiscal.pantalla.imprimir_a_transportar": t(FUENTE_26, "impresion/modelo-de-la-hoja.ts"),
    "fiscal.pantalla.imprimir_boton": t(
      FUENTE_27,
      "comprobantes/[id]/imprimir/page.tsx",
      "PantallaDeImprimirComprobante.cliente.tsx",
    ),
    "fiscal.pantalla.imprimir_cliente_consumidor_final": t(
      FUENTE_28,
      "impresion/fila-de-leyenda.ts",
    ),
    "fiscal.pantalla.imprimir_codigo": t(FUENTE_29, "impresion/modelo-de-la-hoja.ts"),
    "fiscal.pantalla.imprimir_descargar_pdf": t(
      FUENTE_30,
      "PantallaDeImprimirComprobante.cliente.tsx",
    ),
    "fiscal.pantalla.imprimir_domicilio_comercial": t(FUENTE_31, "impresion/filas-del-emisor.ts"),
    "fiscal.pantalla.imprimir_formato_a4": t(
      FUENTE_32,
      "PantallaDeImprimirComprobante.cliente.tsx",
    ),
    "fiscal.pantalla.imprimir_formato_ticket": t(
      FUENTE_33,
      "PantallaDeImprimirComprobante.cliente.tsx",
    ),
    "fiscal.pantalla.imprimir_hoja": t(FUENTE_34, "impresion/modelo-de-la-hoja.ts"),
    "fiscal.pantalla.imprimir_ingresos_brutos": t(FUENTE_35, "impresion/modelo-de-la-hoja.ts"),
    "fiscal.pantalla.imprimir_neto_gravado": t(FUENTE_36, "impresion/modelo-de-la-hoja.ts"),
    "fiscal.pantalla.imprimir_periodo_desde": t(FUENTE_37, "impresion/filas-de-servicio.ts"),
    "fiscal.pantalla.imprimir_rotulo_importe": t(FUENTE_38, "impresion/modelo-de-la-hoja.ts"),
    "fiscal.pantalla.imprimir_transporte": t(FUENTE_39, "impresion/modelo-de-la-hoja.ts"),
    "fiscal.pantalla.imprimir_vencimiento_del_pago": t(FUENTE_40, "impresion/filas-de-servicio.ts"),
    "fiscal.pantalla.listado_rotulo_hasta": t(FUENTE_41, "impresion/filas-de-servicio.ts"),
    "fiscal.pantalla.renglon_cuenta": t(FUENTE_42, "impresion/modelo-de-la-hoja.ts"),
    "fiscal.pantalla.renglon_iva": t(FUENTE_43, "impresion/modelo-de-la-hoja.ts"),
    "fiscal.pantalla.rotulo_cae": t(FUENTE_2, "impresion/modelo-de-la-hoja.ts"),
    "fiscal.pantalla.rotulo_cliente": t(FUENTE_2, "impresion/modelo-de-la-hoja.ts"),
    "fiscal.pantalla.rotulo_fecha": t(FUENTE_2, "impresion/modelo-de-la-hoja.ts"),
    "fiscal.pantalla.rotulo_total": t(FUENTE_2, "impresion/modelo-de-la-hoja.ts"),
    "fiscal.pantalla.titulo": t(
      FUENTE_44,
      "comprobantes/[id]/page.tsx (se muestra en esta pantalla)",
    ),
  },
  estadoDeLaFicha: "TERMINADA",
} as const satisfies FichaDePantalla;
