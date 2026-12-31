import type { ColumnType } from "kysely";

/** Una columna que fija la base: se lee, no se escribe. */
type DeLaBase<T> = ColumnType<T, never, never>;
/** Una columna que la aplicación escribe al insertar y no cambia nunca más. */
type SoloAlInsertar<T> = ColumnType<T, T, never>;
/** Una columna que la base genera si la aplicación no la manda. */
type ConDefecto<T> = ColumnType<T, T | undefined, never>;

/**
 * Los pedidos de pago a Administración (0196): todo de solo inserción (anular un pedido es una fila espejo; cada intento de envío es una fila). Los importes son `numeric`: el driver los entrega como texto,
 * nunca como `number` (ADR-006). `numero` lo asigna el disparador de la base al insertar el original y no se escribe.
 */
export type EsquemaDePedidos = {
  destinatario_de_pedidos: {
    empresa_id: string;
    version: SoloAlInsertar<number>;
    direccion: SoloAlInsertar<string>;
    cargado_en: DeLaBase<Date>;
    cargado_por: SoloAlInsertar<string>;
  };
  pedido_de_pago: {
    id: ConDefecto<string>;
    empresa_id: string;
    proveedor_id: SoloAlInsertar<string>;
    numero: DeLaBase<number | null>;
    nota: SoloAlInsertar<string | null>;
    destinatario: SoloAlInsertar<string | null>;
    token_de_respuesta: SoloAlInsertar<string | null>;
    total: SoloAlInsertar<string>;
    /** La moneda del pedido (pesos): el repositorio la escribe explícita; la base la exige igual (`pedido_moneda_ck`). */
    moneda: SoloAlInsertar<string>;
    clave_idempotencia: SoloAlInsertar<string>;
    huella: SoloAlInsertar<string>;
    anula_a: SoloAlInsertar<string | null>;
    motivo_de_anulacion: SoloAlInsertar<string | null>;
    registrado_en: DeLaBase<Date>;
    registrado_por: SoloAlInsertar<string>;
  };
  pedido_de_pago_factura: {
    empresa_id: string;
    pedido_id: SoloAlInsertar<string>;
    numero: SoloAlInsertar<number>;
    comprobante_id: SoloAlInsertar<string>;
    importe_pedido: SoloAlInsertar<string>;
  };
  pedido_de_pago_archivo: {
    empresa_id: string;
    pedido_id: SoloAlInsertar<string>;
    adjunto_id: SoloAlInsertar<string>;
    tamano_en_bytes: SoloAlInsertar<string | number>;
  };
  /** 0336: el pedido que se marcó «enviado por otro medio»; solo inserción, una marca por pedido. */
  envio_por_otro_medio: {
    empresa_id: string;
    pedido_id: SoloAlInsertar<string>;
    registrado_por: SoloAlInsertar<string>;
    registrado_en: DeLaBase<Date>;
  };
  envio_de_pedido: {
    id: ConDefecto<string>;
    empresa_id: string;
    pedido_id: SoloAlInsertar<string>;
    intento: SoloAlInsertar<number>;
    resultado: SoloAlInsertar<"ENVIADO" | "FALLO_DEFINITIVO" | "FALLO_REINTENTABLE">;
    id_del_proveedor: SoloAlInsertar<string | null>;
    message_id: SoloAlInsertar<string | null>;
    motivo: SoloAlInsertar<string | null>;
    /** 0281: 1 es el primer envío; 2 en adelante, reenvíos de un pedido rebotado. */
    numero_de_envio: ConDefecto<number>;
    asunto: ConDefecto<string | null>;
    registrado_en: DeLaBase<Date>;
  };
  /** 0281: la cuenta del proveedor, versionada; solo inserción. */
  cuenta_bancaria_del_proveedor: {
    id: ConDefecto<string>;
    empresa_id: string;
    proveedor_id: SoloAlInsertar<string>;
    moneda: SoloAlInsertar<string>;
    version: SoloAlInsertar<number>;
    titular: SoloAlInsertar<string>;
    cuit_titular: SoloAlInsertar<string>;
    banco: SoloAlInsertar<string>;
    cbu: SoloAlInsertar<string>;
    alias: SoloAlInsertar<string | null>;
    cargado_en: DeLaBase<Date>;
    cargado_por: SoloAlInsertar<string>;
  };
  confirmacion_de_cuenta: {
    empresa_id: string;
    cuenta_id: SoloAlInsertar<string>;
    medio: SoloAlInsertar<"TELEFONO" | "EMAIL">;
    contacto: SoloAlInsertar<string>;
    como: SoloAlInsertar<"TELEFONO" | "WHATSAPP" | "EN_PERSONA" | "OTRO">;
    atendio: SoloAlInsertar<string>;
    hablado_el: SoloAlInsertar<string>;
    origen_del_contacto: SoloAlInsertar<"FACTURA" | "WEB" | "EN_PERSONA" | "OTRO" | null>;
    detalle_del_origen: SoloAlInsertar<string | null>;
    contacto_anterior: SoloAlInsertar<boolean>;
    confirmado_en: DeLaBase<Date>;
    confirmado_por: SoloAlInsertar<string>;
  };
  problema_de_cuenta: {
    empresa_id: string;
    cuenta_id: SoloAlInsertar<string>;
    avisado_por: SoloAlInsertar<string>;
    detalle: SoloAlInsertar<string>;
    registrado_en: DeLaBase<Date>;
    registrado_por: SoloAlInsertar<string>;
  };
  pedido_cuenta: {
    empresa_id: string;
    pedido_id: SoloAlInsertar<string>;
    numero_de_envio: SoloAlInsertar<number>;
    cuenta_id: SoloAlInsertar<string>;
  };
  pago_cuenta: {
    empresa_id: string;
    pago_id: SoloAlInsertar<string>;
    cuenta_id: SoloAlInsertar<string>;
  };
  rebote_de_pedido: {
    empresa_id: string;
    pedido_id: SoloAlInsertar<string>;
    numero_de_envio: SoloAlInsertar<number>;
    registrado_en: DeLaBase<Date>;
  };
  /** 0281: un aviso de factura cambiada por cambio; solo inserción. */
  aviso_de_cambio: {
    id: ConDefecto<string>;
    empresa_id: string;
    pedido_id: SoloAlInsertar<string>;
    comprobante_id: SoloAlInsertar<string>;
    tipo: SoloAlInsertar<"ANULADA" | "NOTA_PARCIAL" | "NOTA_TOTAL" | "PAGADA" | "PAGADA_PARCIAL">;
    firma: SoloAlInsertar<string>;
    importe: SoloAlInsertar<string>;
    nuevo: SoloAlInsertar<string>;
    total: SoloAlInsertar<string>;
    con_respuesta: SoloAlInsertar<boolean>;
    registrado_en: DeLaBase<Date>;
  };
  envio_de_aviso: {
    empresa_id: string;
    aviso_id: SoloAlInsertar<string>;
    intento: SoloAlInsertar<number>;
    resultado: SoloAlInsertar<"ENVIADO" | "FALLO_DEFINITIVO" | "FALLO_REINTENTABLE">;
    registrado_en: DeLaBase<Date>;
  };
  /** 0281: si el pago registrado de una factura pedida es el del pedido; solo inserción. */
  respuesta_de_pago_a_cuenta_sobre_pedido: {
    empresa_id: SoloAlInsertar<string>;
    pago_id: SoloAlInsertar<string>;
    comprobante_id: SoloAlInsertar<string>;
    pedido_id: SoloAlInsertar<string>;
    es_del_pedido: SoloAlInsertar<boolean>;
    respondido_por: SoloAlInsertar<string>;
  };
  /** 0282: lo contestado al aplicar un anticipo a una factura pedida; solo inserción. */
  respuesta_de_aplicacion_sobre_pedido: {
    empresa_id: SoloAlInsertar<string>;
    clave: SoloAlInsertar<string>;
    pago_id: SoloAlInsertar<string>;
    comprobante_id: SoloAlInsertar<string>;
    pedido_id: SoloAlInsertar<string>;
    es_del_pedido: SoloAlInsertar<boolean>;
    respondido_por: SoloAlInsertar<string>;
  };
  respuesta_de_pago_sobre_pedido: {
    empresa_id: string;
    pago_id: SoloAlInsertar<string>;
    pedido_id: SoloAlInsertar<string>;
    es_del_pedido: SoloAlInsertar<boolean>;
    respondido_en: DeLaBase<Date>;
    respondido_por: SoloAlInsertar<string>;
  };
  reenvio_de_pedido: {
    empresa_id: string;
    pedido_id: SoloAlInsertar<string>;
    numero_de_envio: SoloAlInsertar<number>;
    motivo: SoloAlInsertar<"REBOTE" | "DATOS_DE_TRANSFERENCIA">;
    destinatario: SoloAlInsertar<string>;
    pedido_en: DeLaBase<Date>;
    pedido_por: SoloAlInsertar<string>;
  };
  /** 0206: lo que llegó por correo en respuesta a un pedido; solo inserción. `estado` lo decide un disparador de la base. */
  respuesta_de_pedido: {
    id: ConDefecto<string>;
    empresa_id: string;
    pedido_id: SoloAlInsertar<string>;
    mensaje_externo: SoloAlInsertar<string>;
    remitente: SoloAlInsertar<string>;
    asunto: SoloAlInsertar<string | null>;
    cuerpo: SoloAlInsertar<string | null>;
    estado: SoloAlInsertar<"ASIGNADA" | "SIN_ASIGNAR">;
    /** 0208: la verificación DMARC del correo (solo etiqueta); por omisión DESCONOCIDA. */
    autenticidad: ConDefecto<"CONFIABLE" | "DUDOSA" | "DESCONOCIDA">;
    recibida_en: SoloAlInsertar<Date>;
    registrado_en: DeLaBase<Date>;
  };
  /** 0280: un correo que llegó sin dirección de pedido, en un despliegue de una empresa; solo inserción. */
  correo_sin_pedido: {
    id: ConDefecto<string>;
    empresa_id: string;
    mensaje_externo: SoloAlInsertar<string>;
    remitente: SoloAlInsertar<string>;
    asunto: SoloAlInsertar<string | null>;
    cuerpo: SoloAlInsertar<string | null>;
    autenticidad: ConDefecto<"CONFIABLE" | "DUDOSA" | "DESCONOCIDA">;
    recibida_en: SoloAlInsertar<Date>;
    registrado_en: DeLaBase<Date>;
  };
  /** 0280: un adjunto de una respuesta, guardado o rechazado con su motivo; solo inserción. */
  adjunto_de_respuesta: {
    id: ConDefecto<string>;
    empresa_id: string;
    respuesta_id: SoloAlInsertar<string | null>;
    correo_id: SoloAlInsertar<string | null>;
    id_externo: SoloAlInsertar<string>;
    nombre: SoloAlInsertar<string>;
    incrustado: SoloAlInsertar<boolean>;
    resultado: SoloAlInsertar<"GUARDADO" | "RECHAZADO">;
    motivo_de_rechazo: SoloAlInsertar<"FORMATO" | "TAMANO" | "MACROS" | "DANADO" | "CUPO" | null>;
    tipo_de_contenido: SoloAlInsertar<string | null>;
    tamano_en_bytes: SoloAlInsertar<string | null>;
    huella_sha256: SoloAlInsertar<string | null>;
    clave_del_objeto: SoloAlInsertar<string | null>;
    registrado_en: DeLaBase<Date>;
  };
  /** 0280: marca que una respuesta ya se revisó entera en busca de adjuntos. */
  revision_de_adjuntos: {
    empresa_id: string;
    respuesta_id: SoloAlInsertar<string | null>;
    correo_id: SoloAlInsertar<string | null>;
    cantidad: SoloAlInsertar<number>;
    registrado_en: DeLaBase<Date>;
  };
  /** 0207: un pedido cerrado deja de recibir respuestas por correo; solo inserción, una vez por pedido. */
  cierre_de_pedido: {
    id: ConDefecto<string>;
    empresa_id: string;
    pedido_id: SoloAlInsertar<string>;
    cerrado_por: SoloAlInsertar<string>;
    cerrado_en: DeLaBase<Date>;
  };
};
