import type { FichaDePantalla, FuenteDeTexto } from "./tipos-de-ficha-de-reservas";

/**
 * LAS FICHAS DE PRESUPUESTOS (P3; DDD:174: toda pantalla nueva nace con ficha): la lista, y el alta, la edición, el reemplazo y el detalle. Misma forma que las de Reservas; las comprueba
 * `test/web/ficha-de-presupuestos.test.ts`. No crean acciones ni permisos.
 */
const ACEPTADA: FuenteDeTexto = {
  decidio:
    "por delegación del dueño (filas 173 y 174 de decisiones-del-dueno-2026-11.md), 22/12/2026: textos y pasos de la maqueta de Presupuestos (DEC-VEN-119)",
  donde:
    "Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md (filas 173 y 174) y arquitectura/decisiones/registro/DEC-VEN-119.json del repositorio de código",
};
const DE_LA_PLANTILLA: FuenteDeTexto = {
  decidio:
    "por delegación del dueño (filas 173 y 174 de decisiones-del-dueno-2026-11.md), 23/12/2026: pantalla de la plantilla del documento (DEC-VEN-126)",
  donde:
    "Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md (filas 173 y 174) y arquitectura/decisiones/registro/DEC-VEN-126.json del repositorio de código",
};
const DE_LA_FIRMA: FuenteDeTexto = {
  decidio:
    "El dueño, 23/12/2026, aprobó el permiso y los textos de la firma al autorizar el mergeá del #1224 (DEC-VEN-127)",
  donde:
    "arquitectura/decisiones/registro/DEC-VEN-127.json del repositorio de código; falta asentarlo en Pedernal-docs",
};
const DE_LAS_REFERENCIAS: FuenteDeTexto = {
  decidio:
    "El dueño, 23/12/2026: «orden de compra por archivo adjunto o confirmación y lo mismo el expediente»; las palabras, supuesto de Padre (DEC-VEN-129)",
  donde:
    "arquitectura/decisiones/registro/DEC-VEN-129.json del repositorio de código; falta asentarlo en Pedernal-docs",
};
const DE_VENCIDO: FuenteDeTexto = {
  decidio:
    "por delegación del dueño (filas 173 y 174 de decisiones-del-dueno-2026-11.md), 22/12/2026: confirmación al aceptar un presupuesto vencido (DEC-VEN-125)",
  donde:
    "Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md (filas 173 y 174) y arquitectura/decisiones/registro/DEC-VEN-125.json del repositorio de código",
};
const DE_LA_LISTA = "lista de presupuestos";
const DEL_PRESUPUESTO = "formulario y detalle del presupuesto";
const DE_LA_PAGINA_DE_PLANTILLA = "plantilla del documento de presupuestos";
const PAGINAS = "apps/web/app/s/app/(operacion)/presupuestos";
const PIEZAS = "apps/web/ui/plantillas/presupuestos";
const COMUNES = [
  `${PIEZAS}/modelo-de-presupuestos.ts`,
  `${PIEZAS}/rutas-de-presupuestos.ts`,
] as const;

export const FICHA_DE_PRESUPUESTOS = {
  archivos: [
    `${PAGINAS}/page.tsx`,
    `${PIEZAS}/PantallaDeLista.tsx`,
    `${PIEZAS}/FiltroDeEstado.cliente.tsx`,
    ...COMUNES,
  ],
  rutas: ["/presupuestos"],
  titulo: "presupuestos.menu.titulo",
  acceso: "presupuestos.ver",
  botones: [
    {
      id: "plantilla",
      texto: "presupuestos.plantilla.titulo",
      hace: { navega: "/presupuestos/plantilla" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "nuevo",
      texto: "presupuestos.lista.nuevo",
      hace: { navega: "/presupuestos/nuevo" },
      sinPermiso: "AUSENTE",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "presupuestos.menu.titulo": { usos: [DE_LA_LISTA], fuente: ACEPTADA },
    "presupuestos.lista.nuevo": { usos: [DE_LA_LISTA], fuente: ACEPTADA },
    "presupuestos.plantilla.titulo": { usos: [DE_LA_LISTA], fuente: DE_LA_PLANTILLA },
    "presupuestos.lista.sin_resultados": { usos: [DE_LA_LISTA], fuente: ACEPTADA },
    "presupuestos.lista.siguientes": { usos: [DE_LA_LISTA], fuente: ACEPTADA },
    "presupuestos.campo.numero": { usos: [DE_LA_LISTA], fuente: ACEPTADA },
    "presupuestos.campo.estado": { usos: [DE_LA_LISTA], fuente: ACEPTADA },
    "presupuestos.filtro.todos": { usos: [DE_LA_LISTA], fuente: ACEPTADA },
    "presupuestos.campo.vale_hasta": { usos: [DE_LA_LISTA], fuente: ACEPTADA },
    "presupuestos.campo.total": { usos: [DE_LA_LISTA], fuente: ACEPTADA },
    "presupuestos.estado.borrador": { usos: [DE_LA_LISTA], fuente: ACEPTADA },
    "presupuestos.estado.enviado": { usos: [DE_LA_LISTA], fuente: ACEPTADA },
    "presupuestos.estado.aceptado": { usos: [DE_LA_LISTA], fuente: ACEPTADA },
    "presupuestos.estado.rechazado": { usos: [DE_LA_LISTA], fuente: ACEPTADA },
    "presupuestos.estado.anulado": { usos: [DE_LA_LISTA], fuente: ACEPTADA },
    "presupuestos.estado.vencido": { usos: [DE_LA_LISTA], fuente: ACEPTADA },
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDePantalla;

export const FICHA_DE_PRESUPUESTO = {
  archivos: [
    `${PAGINAS}/nuevo/page.tsx`,
    `${PAGINAS}/[id]/page.tsx`,
    `${PAGINAS}/[id]/editar/page.tsx`,
    `${PAGINAS}/[id]/reemplazar/page.tsx`,
    `${PIEZAS}/FormularioDePresupuesto.cliente.tsx`,
    `${PIEZAS}/PantallaDelPresupuesto.tsx`,
    `${PIEZAS}/AccionesDelPresupuesto.cliente.tsx`,
    "apps/web/ui/plantillas/facturacion/PasosDeEmision.tsx",
    ...COMUNES,
  ],
  rutas: ["/presupuestos/nuevo", "/presupuestos/[id]"],
  titulo: "presupuestos.campo.numero",
  acceso: "presupuestos.ver",
  botones: [
    {
      id: "guardar",
      texto: "presupuestos.accion.guardar",
      hace: { envia: "presupuestos.preparar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "editar",
      texto: "presupuestos.accion.editar",
      hace: { envia: "presupuestos.preparar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "reemplazar",
      texto: "presupuestos.accion.reemplazar",
      hace: { envia: "presupuestos.preparar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "ver-borrador",
      texto: "presupuestos.accion.ver_borrador",
      hace: { navega: "/presupuestos/[id]/pdf" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "firmar",
      texto: "presupuestos.accion.emitir_y_enviar",
      hace: { envia: "presupuestos.emitir" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "descargar",
      texto: "presupuestos.accion.descargar",
      hace: { navega: "/presupuestos/[id]/pdf" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "aceptado",
      texto: "presupuestos.accion.aceptado",
      hace: { envia: "presupuestos.registrar_respuesta" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "rechazado",
      texto: "presupuestos.accion.rechazado",
      hace: { envia: "presupuestos.registrar_respuesta" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "anular",
      texto: "presupuestos.accion.anular",
      hace: { envia: "presupuestos.anular" },
      sinPermiso: "AUSENTE",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "presupuestos.campo.numero": { usos: [DEL_PRESUPUESTO], fuente: ACEPTADA },
    "presupuestos.campo.cliente": { usos: [DEL_PRESUPUESTO], fuente: ACEPTADA },
    "presupuestos.campo.titulo": { usos: [DEL_PRESUPUESTO], fuente: ACEPTADA },
    "presupuestos.campo.subtitulo": { usos: [DEL_PRESUPUESTO], fuente: ACEPTADA },
    "presupuestos.campo.destinatario": { usos: [DEL_PRESUPUESTO], fuente: ACEPTADA },
    "presupuestos.campo.servicio_desde": { usos: [DEL_PRESUPUESTO], fuente: ACEPTADA },
    "presupuestos.campo.servicio_hasta": { usos: [DEL_PRESUPUESTO], fuente: ACEPTADA },
    "presupuestos.campo.vale_hasta": { usos: [DEL_PRESUPUESTO], fuente: ACEPTADA },
    "presupuestos.campo.seccion": { usos: [DEL_PRESUPUESTO], fuente: ACEPTADA },
    "presupuestos.campo.descripcion_de_seccion": { usos: [DEL_PRESUPUESTO], fuente: ACEPTADA },
    "presupuestos.accion.agregar_seccion": { usos: [DEL_PRESUPUESTO], fuente: ACEPTADA },
    "presupuestos.accion.quitar_seccion": { usos: [DEL_PRESUPUESTO], fuente: ACEPTADA },
    "presupuestos.campo.fecha": { usos: [DEL_PRESUPUESTO], fuente: ACEPTADA },
    "presupuestos.campo.descuento": { usos: [DEL_PRESUPUESTO], fuente: ACEPTADA },
    "presupuestos.campo.subtotal": { usos: [DEL_PRESUPUESTO], fuente: ACEPTADA },
    "presupuestos.campo.total": { usos: [DEL_PRESUPUESTO], fuente: ACEPTADA },
    "presupuestos.accion.guardar": { usos: [DEL_PRESUPUESTO], fuente: ACEPTADA },
    "presupuestos.accion.editar": { usos: [DEL_PRESUPUESTO], fuente: ACEPTADA },
    "presupuestos.accion.anular": { usos: [DEL_PRESUPUESTO], fuente: ACEPTADA },
    "presupuestos.campo.motivo": { usos: [DEL_PRESUPUESTO], fuente: ACEPTADA },
    "presupuestos.accion.aceptado": { usos: [DEL_PRESUPUESTO], fuente: ACEPTADA },
    "presupuestos.accion.emitir_y_enviar": { usos: [DEL_PRESUPUESTO], fuente: DE_LA_FIRMA },
    "presupuestos.accion.descargar": { usos: [DEL_PRESUPUESTO], fuente: DE_LA_FIRMA },
    "presupuestos.accion.ver_borrador": { usos: [DEL_PRESUPUESTO], fuente: DE_LA_FIRMA },
    "presupuestos.referencia.orden_de_compra": {
      usos: [DEL_PRESUPUESTO],
      fuente: DE_LAS_REFERENCIAS,
    },
    "presupuestos.referencia.expediente": { usos: [DEL_PRESUPUESTO], fuente: DE_LAS_REFERENCIAS },
    "presupuestos.referencia.archivo": { usos: [DEL_PRESUPUESTO], fuente: DE_LAS_REFERENCIAS },
    "presupuestos.referencia.adjuntar": { usos: [DEL_PRESUPUESTO], fuente: DE_LAS_REFERENCIAS },
    "presupuestos.referencia.quitar": { usos: [DEL_PRESUPUESTO], fuente: DE_LAS_REFERENCIAS },
    "presupuestos.referencia.marcar_sin_archivo": {
      usos: [DEL_PRESUPUESTO],
      fuente: DE_LAS_REFERENCIAS,
    },
    "presupuestos.referencia.marcado_sin_archivo": {
      usos: [DEL_PRESUPUESTO],
      fuente: DE_LAS_REFERENCIAS,
    },
    "presupuestos.referencia.descargar": { usos: [DEL_PRESUPUESTO], fuente: DE_LAS_REFERENCIAS },
    "presupuestos.error.adjuntos_no_disponibles": {
      usos: [DEL_PRESUPUESTO],
      fuente: {
        decidio:
          "Padre, 24/12/2026, por delegación del dueño: «Los adjuntos no están disponibles. Avisá al administrador.» (DEC-PAN-145)",
        donde:
          "arquitectura/decisiones/registro/DEC-PAN-145.json del repositorio de código; falta asentarlo en Pedernal-docs",
      },
    },
    "presupuestos.referencia.pregunta_quitar": {
      usos: [DEL_PRESUPUESTO],
      fuente: {
        decidio: "El dueño, 24/12/2026: «¿Quitar este archivo del presupuesto?» (DEC-VEN-138)",
        donde:
          "arquitectura/decisiones/registro/DEC-VEN-138.json del repositorio de código; falta asentarlo en Pedernal-docs",
      },
    },
    "presupuestos.referencia.archivo_grande": {
      usos: [DEL_PRESUPUESTO],
      fuente: {
        decidio:
          "El dueño, 23/12/2026: «si el archivo supera 3,5 MB, el mensaje dice el límite»; las palabras, supuesto de la sesión (DEC-VEN-133)",
        donde:
          "arquitectura/decisiones/registro/DEC-VEN-133.json del repositorio de código; falta asentarlo en Pedernal-docs",
      },
    },
    "presupuestos.pdf.titulo": { usos: [DEL_PRESUPUESTO], fuente: DE_LA_FIRMA },
    "presupuestos.pdf.borrador": { usos: [DEL_PRESUPUESTO], fuente: DE_LA_FIRMA },
    "presupuestos.pdf.emitido": { usos: [DEL_PRESUPUESTO], fuente: DE_LA_FIRMA },
    "presupuestos.pdf.datos_bancarios": { usos: [DEL_PRESUPUESTO], fuente: DE_LA_FIRMA },
    "presupuestos.plantilla.razon_social": { usos: [DEL_PRESUPUESTO], fuente: DE_LA_PLANTILLA },
    "presupuestos.plantilla.cuit": { usos: [DEL_PRESUPUESTO], fuente: DE_LA_PLANTILLA },
    "presupuestos.plantilla.telefono": { usos: [DEL_PRESUPUESTO], fuente: DE_LA_PLANTILLA },
    "presupuestos.plantilla.mail": { usos: [DEL_PRESUPUESTO], fuente: DE_LA_PLANTILLA },
    "presupuestos.plantilla.web": { usos: [DEL_PRESUPUESTO], fuente: DE_LA_PLANTILLA },
    "presupuestos.plantilla.direccion": { usos: [DEL_PRESUPUESTO], fuente: DE_LA_PLANTILLA },
    "presupuestos.aviso.aceptar_vencido": { usos: [DEL_PRESUPUESTO], fuente: DE_VENCIDO },
    "presupuestos.accion.rechazado": { usos: [DEL_PRESUPUESTO], fuente: ACEPTADA },
    "presupuestos.accion.reemplazar": { usos: [DEL_PRESUPUESTO], fuente: ACEPTADA },
    "presupuestos.estado.borrador": { usos: [DEL_PRESUPUESTO], fuente: ACEPTADA },
    "presupuestos.estado.enviado": { usos: [DEL_PRESUPUESTO], fuente: ACEPTADA },
    "presupuestos.estado.aceptado": { usos: [DEL_PRESUPUESTO], fuente: ACEPTADA },
    "presupuestos.estado.rechazado": { usos: [DEL_PRESUPUESTO], fuente: ACEPTADA },
    "presupuestos.estado.anulado": { usos: [DEL_PRESUPUESTO], fuente: ACEPTADA },
    "presupuestos.estado.vencido": { usos: [DEL_PRESUPUESTO], fuente: ACEPTADA },
    "catalogo.accion.cancelar": { usos: [DEL_PRESUPUESTO], fuente: ACEPTADA },
    "vidriera.producto.cerrar": { usos: [DEL_PRESUPUESTO], fuente: ACEPTADA },
    "fiscal.pantalla.emitir_descripcion": { usos: [DEL_PRESUPUESTO], fuente: ACEPTADA },
    "fiscal.pantalla.emitir_cantidad": { usos: [DEL_PRESUPUESTO], fuente: ACEPTADA },
    "fiscal.pantalla.emitir_precio": { usos: [DEL_PRESUPUESTO], fuente: ACEPTADA },
    "fiscal.pantalla.emitir_precio_con_iva": { usos: [DEL_PRESUPUESTO], fuente: ACEPTADA },
    "fiscal.pantalla.emitir_iva": { usos: [DEL_PRESUPUESTO], fuente: ACEPTADA },
    "fiscal.pantalla.emitir_agregar_renglon": { usos: [DEL_PRESUPUESTO], fuente: ACEPTADA },
    "fiscal.pantalla.emitir_quitar_renglon": { usos: [DEL_PRESUPUESTO], fuente: ACEPTADA },
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDePantalla;

export const FICHA_DE_LA_PLANTILLA_DE_PRESUPUESTO = {
  archivos: [`${PAGINAS}/plantilla/page.tsx`, `${PIEZAS}/FormularioDeLaPlantilla.cliente.tsx`],
  rutas: ["/presupuestos/plantilla"],
  titulo: "presupuestos.plantilla.titulo",
  acceso: "presupuestos.configurar_documento",
  botones: [
    {
      id: "guardar",
      texto: "presupuestos.accion.guardar",
      hace: { envia: "presupuestos.configurar_documento" },
      sinPermiso: "AUSENTE",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "presupuestos.accion.guardar": { usos: [DE_LA_PAGINA_DE_PLANTILLA], fuente: ACEPTADA },
    "presupuestos.plantilla.titulo": { usos: [DE_LA_PAGINA_DE_PLANTILLA], fuente: DE_LA_PLANTILLA },
    "presupuestos.plantilla.datos_bancarios": {
      usos: [DE_LA_PAGINA_DE_PLANTILLA],
      fuente: DE_LA_PLANTILLA,
    },
    "presupuestos.plantilla.banco": { usos: [DE_LA_PAGINA_DE_PLANTILLA], fuente: DE_LA_PLANTILLA },
    "presupuestos.plantilla.tipo_de_cuenta": {
      usos: [DE_LA_PAGINA_DE_PLANTILLA],
      fuente: DE_LA_PLANTILLA,
    },
    "presupuestos.plantilla.cbu": { usos: [DE_LA_PAGINA_DE_PLANTILLA], fuente: DE_LA_PLANTILLA },
    "presupuestos.plantilla.alias": { usos: [DE_LA_PAGINA_DE_PLANTILLA], fuente: DE_LA_PLANTILLA },
    "presupuestos.plantilla.titular": {
      usos: [DE_LA_PAGINA_DE_PLANTILLA],
      fuente: {
        decidio: 'El dueño, 24/12/2026: «Campo nuevo "Titular de la cuenta"» (DEC-VEN-136)',
        donde:
          "arquitectura/decisiones/registro/DEC-VEN-136.json del repositorio de código; falta asentarlo en Pedernal-docs",
      },
    },
    "presupuestos.plantilla.responsable": {
      usos: [DE_LA_PAGINA_DE_PLANTILLA],
      fuente: DE_LA_PLANTILLA,
    },
    "presupuestos.plantilla.cargo": { usos: [DE_LA_PAGINA_DE_PLANTILLA], fuente: DE_LA_PLANTILLA },
    "presupuestos.plantilla.imagen_rubrica": {
      usos: [DE_LA_PAGINA_DE_PLANTILLA],
      fuente: DE_LA_PLANTILLA,
    },
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDePantalla;
