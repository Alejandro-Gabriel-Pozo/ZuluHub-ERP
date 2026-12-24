import type { FuenteDeTexto } from "./uso-y-fuente-de-texto";

/**
 * Los textos de Presupuestos (prefijo `presupuestos.`, P3): DEC-VEN-119, aceptados por el orquestador (delegación filas 173 y 174) sobre la maqueta. Quién los consume lo declara la ficha de las
 * pantallas (`ficha-de-presupuestos.ts`): `usos: ["DE_FICHA"]`. El rechazo del servidor usa el genérico que ya existe.
 */
const FUENTE: FuenteDeTexto = { decision: "DEC-VEN-119" };
const t = (porDefecto: string) => ({
  porDefecto,
  usos: ["DE_FICHA"] as const,
  fuente: FUENTE,
});

/** La pantalla de la plantilla (P4a): textos de la maqueta y cuatro nuevos, aceptados por delegación (DEC-VEN-126). */
const dePlantilla = (porDefecto: string) => ({
  ...t(porDefecto),
  fuente: { decision: "DEC-VEN-126" } as const,
});

/** La firma y el PDF (P4b): palabras de negocio SIN aprobar (DEC-VEN-127, pendiente del dueño). */
const deFirma = (porDefecto: string) => ({
  ...t(porDefecto),
  fuente: { decision: "DEC-VEN-127" } as const,
});

/** La orden de compra y el expediente (P6): palabras de DEC-VEN-129. */
const deReferencia = (porDefecto: string) => ({
  ...t(porDefecto),
  fuente: { decision: "DEC-VEN-129" } as const,
});

export const TEXTOS_DE_PRESUPUESTOS = {
  "presupuestos.menu.titulo": t("Presupuestos"),
  "presupuestos.lista.nuevo": t("Nuevo presupuesto"),
  "presupuestos.campo.numero": t("Número"),
  "presupuestos.campo.cliente": t("Cliente"),
  "presupuestos.campo.estado": t("Estado"),
  "presupuestos.filtro.todos": t("Todos"),
  "presupuestos.aviso.aceptar_vencido": {
    ...t("Este presupuesto está vencido. ¿Aceptarlo igual?"),
    fuente: { decision: "DEC-VEN-125" },
  },
  "presupuestos.campo.titulo": t("Título"),
  "presupuestos.campo.subtitulo": t("Subtítulo"),
  "presupuestos.campo.destinatario": t("Destinatario"),
  "presupuestos.campo.servicio_desde": t("Servicio desde"),
  "presupuestos.campo.servicio_hasta": t("Servicio hasta"),
  "presupuestos.campo.vale_hasta": t("Vale hasta"),
  "presupuestos.campo.seccion": t("Sección"),
  "presupuestos.campo.descripcion_de_seccion": t("Descripción de la sección"),
  "presupuestos.accion.agregar_seccion": t("Agregar sección"),
  "presupuestos.accion.quitar_seccion": t("Quitar sección"),
  "presupuestos.campo.fecha": t("Fecha (opcional)"),
  "presupuestos.campo.descuento": t("Descuento %"),
  "presupuestos.campo.subtotal": t("Subtotal de la sección"),
  "presupuestos.campo.total": t("Total"),
  "presupuestos.accion.guardar": t("Guardar"),
  "presupuestos.accion.editar": t("Editar"),
  "presupuestos.accion.anular": t("Anular"),
  "presupuestos.campo.motivo": t("Motivo"),
  "presupuestos.accion.aceptado": t("Registrar respuesta: aceptado"),
  "presupuestos.accion.rechazado": t("Registrar respuesta: rechazado"),
  "presupuestos.accion.reemplazar": t("Hacer otro que lo reemplaza"),
  "presupuestos.estado.borrador": t("Borrador"),
  "presupuestos.estado.enviado": t("Enviado"),
  "presupuestos.estado.aceptado": t("Aceptado"),
  "presupuestos.estado.rechazado": t("Rechazado"),
  "presupuestos.estado.anulado": t("Anulado"),
  "presupuestos.estado.vencido": t("Vencido"),
  "presupuestos.lista.sin_resultados": t("Sin resultados"),
  "presupuestos.lista.siguientes": t("Ver más"),
  "presupuestos.plantilla.titulo": dePlantilla("Plantilla del documento"),
  "presupuestos.plantilla.razon_social": dePlantilla("Razón social"),
  "presupuestos.plantilla.cuit": dePlantilla("CUIT"),
  "presupuestos.plantilla.telefono": dePlantilla("Teléfono"),
  "presupuestos.plantilla.mail": dePlantilla("Mail"),
  "presupuestos.plantilla.web": dePlantilla("Web"),
  "presupuestos.plantilla.direccion": dePlantilla("Dirección"),
  "presupuestos.plantilla.datos_bancarios": dePlantilla("DATOS BANCARIOS"),
  "presupuestos.plantilla.banco": dePlantilla("Banco"),
  "presupuestos.plantilla.tipo_de_cuenta": dePlantilla("Tipo de cuenta"),
  "presupuestos.plantilla.cbu": dePlantilla("CBU"),
  "presupuestos.plantilla.alias": dePlantilla("Alias"),
  "presupuestos.plantilla.titular": {
    ...dePlantilla("Titular de la cuenta"),
    fuente: { decision: "DEC-VEN-136" } as const,
  },
  "presupuestos.plantilla.responsable": dePlantilla("Firmante"),
  "presupuestos.plantilla.cargo": dePlantilla("Cargo"),
  "presupuestos.plantilla.imagen_rubrica": dePlantilla("Imagen de la firma"),
  "presupuestos.accion.emitir_y_enviar": deFirma("Firmar y marcar como enviado"),
  "presupuestos.accion.descargar": deFirma("Descargar definitivo"),
  "presupuestos.accion.ver_borrador": deFirma("Ver borrador"),
  "presupuestos.pdf.titulo": deFirma("PRESUPUESTO"),
  "presupuestos.pdf.borrador": deFirma("BORRADOR – sin firma"),
  "presupuestos.pdf.emitido": { ...deFirma("emitido el {fecha}"), marcadores: ["fecha"] },
  "presupuestos.pdf.datos_bancarios": deFirma("DATOS BANCARIOS"),
  "presupuestos.referencia.orden_de_compra": deReferencia("Orden de compra"),
  "presupuestos.referencia.expediente": deReferencia("Expediente"),
  "presupuestos.referencia.archivo": deReferencia("Archivo adjunto"),
  "presupuestos.referencia.adjuntar": deReferencia("Adjuntar"),
  "presupuestos.referencia.quitar": deReferencia("Quitar"),
  "presupuestos.referencia.marcar_sin_archivo": deReferencia("Confirmar sin archivo"),
  "presupuestos.referencia.marcado_sin_archivo": deReferencia("Confirmado sin archivo"),
  "presupuestos.referencia.descargar": deReferencia("Descargar"),
  "presupuestos.referencia.pregunta_quitar": {
    ...t("¿Quitar este archivo del presupuesto?"),
    fuente: { decision: "DEC-VEN-138" } as const,
  },
  "presupuestos.error.adjuntos_no_disponibles": {
    ...t("Los adjuntos no están disponibles. Avisá al administrador."),
    fuente: { decision: "DEC-PAN-145" } as const,
  },
  // El tope es solo de presupuestos y el mensaje lo dice (dueño, DEC-VEN-133).
  "presupuestos.referencia.archivo_grande": {
    ...t("El archivo supera el límite de 3,5 MB."),
    fuente: { decision: "DEC-VEN-133" } as const,
  },
} as const;
