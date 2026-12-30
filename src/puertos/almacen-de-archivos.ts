/**
 * Puerto `almacen-de-archivos` (adjuntos de Compras, ADR-007): el archivo vive en un almacén de objetos (R2) y la base guarda solo
 * sus metadatos. Nunca se llama desde adentro de una transacción de base, salvo la verificación y la copia previas a insertar
 * (el caso de uso las hace ANTES de abrirla). Los fallos de red o del proveedor vuelven como `FALLO`, sin secretos ni la URL firmada.
 *
 * Claves de objeto: `pendientes/<empresa>/<subida>` (el navegador sube ahí) y `archivos/<empresa>/<adjunto>` (definitiva). El almacén
 * NO decide permisos: eso es del caso de uso, que llama acá solo después de chequearlos en el servidor.
 */
export type SubidaFirmada = Readonly<{
  /** URL a la que el navegador hace `PUT` con EXACTAMENTE estas cabeceras. Es un permiso al portador: no se registra. */
  url: string;
  cabeceras: Readonly<Record<string, string>>;
  /** Segundos que vale la URL. */
  vigenciaEnSegundos: number;
}>;

export type ResultadoDeVerificacion =
  | Readonly<{ tipo: "EXISTE"; tamanoEnBytes: number; etag: string; sha256: string }>
  | Readonly<{ tipo: "NO_EXISTE" }>
  | Readonly<{ tipo: "DEMASIADO_GRANDE"; tamanoEnBytes: number }>
  | Readonly<{ tipo: "FALLO"; definitivo: boolean; motivo: string }>;

export type ResultadoDeCopia =
  | Readonly<{ tipo: "COPIADO" }>
  /** El pendiente ya no es el que se verificó (otro `PUT` lo pisó): no se copia. */
  | Readonly<{ tipo: "CAMBIO_EL_ORIGEN" }>
  | Readonly<{ tipo: "ORIGEN_AUSENTE" }>
  | Readonly<{ tipo: "FALLO"; definitivo: boolean; motivo: string }>;

export type ResultadoDeLectura =
  | Readonly<{ tipo: "LEIDO"; bytes: Uint8Array }>
  | Readonly<{ tipo: "NO_EXISTE" }>
  | Readonly<{ tipo: "DEMASIADO_GRANDE"; tamanoEnBytes: number }>
  | Readonly<{ tipo: "FALLO"; definitivo: boolean; motivo: string }>;

export type ResultadoDeGuardado =
  /** `yaEstaba`: la clave ya tenía estos mismos bytes (un reintento); no se escribió nada. */
  | Readonly<{ tipo: "GUARDADO"; yaEstaba: boolean }>
  /** La clave está ocupada por otro contenido: no se toca lo guardado. */
  | Readonly<{ tipo: "OTRO_CONTENIDO" }>
  | Readonly<{ tipo: "FALLO"; definitivo: boolean; motivo: string }>;

export interface AlmacenDeArchivos {
  /**
   * Guarda bytes que arma el SERVIDOR (un PDF emitido). Solo escribe si la clave no existe: nunca pisa. Repetirlo con los mismos bytes no
   * cambia nada. Solo tipos de `TIPOS_DE_CONTENIDO_GUARDABLES` y hasta `TAMANO_MAXIMO_DE_ARCHIVO_EN_BYTES`.
   */
  guardar(
    pedido: Readonly<{ clave: string; bytes: Uint8Array; tipoDeContenido: string }>,
  ): Promise<ResultadoDeGuardado>;
  /** Lee el objeto entero (hasta `maximoEnBytes`): lo usa el trabajo que arma un mail con adjuntos. Solo después de chequear permisos en el servidor. */
  leer(pedido: Readonly<{ clave: string; maximoEnBytes: number }>): Promise<ResultadoDeLectura>;
  /** `PUT` firmado a la clave pendiente: fija el tipo de contenido y, si el proveedor lo respeta, el tamaño. Pura. */
  firmarSubida(
    pedido: Readonly<{ clave: string; tipoDeContenido: string; tamanoEnBytes: number }>,
  ): SubidaFirmada;
  /** `GET` firmado de 60 s con tipo y `attachment` fijados por nosotros (nunca los que traiga el objeto). Pura. */
  firmarDescarga(
    pedido: Readonly<{ clave: string; tipoDeContenido: string; nombreParaMostrar: string }>,
  ): string;
  /** Mira el objeto: su tamaño real, su etiqueta y el SHA-256 de lo que hay guardado (lo lee, hasta `maximoEnBytes`). */
  verificar(
    pedido: Readonly<{ clave: string; maximoEnBytes: number }>,
  ): Promise<ResultadoDeVerificacion>;
  /** Copia `origen` a `destino` solo si `origen` sigue teniendo la etiqueta verificada. Repetirla con el mismo destino no cambia nada. */
  copiarSiCoincide(
    pedido: Readonly<{ origen: string; destino: string; etag: string }>,
  ): Promise<ResultadoDeCopia>;
}

/** Segundos que vale una URL de descarga (decisión de diseño aprobada: 60 s). */
export const VIGENCIA_DE_DESCARGA_EN_SEGUNDOS = 60;
/** Segundos que vale una URL de subida. */
export const VIGENCIA_DE_SUBIDA_EN_SEGUNDOS = 600;
/** Tope por archivo: 10 MB (dueño, P4 = B). */
export const TAMANO_MAXIMO_DE_ARCHIVO_EN_BYTES = 10 * 1024 * 1024;
export const TIPOS_DE_CONTENIDO_PERMITIDOS = [
  "application/pdf",
  "image/jpeg",
  "image/png",
] as const;
/** Word sin macros: el dueño lo admite SOLO en lo que llega por correo (25/12/2026); subir a mano sigue con la lista de arriba. */
export const TIPO_DE_CONTENIDO_DOCX =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
/** Lo que el SERVIDOR puede guardar: lo que se sube a mano más lo que llega por correo ya revisado. */
export const TIPOS_DE_CONTENIDO_GUARDABLES = [
  ...TIPOS_DE_CONTENIDO_PERMITIDOS,
  TIPO_DE_CONTENIDO_DOCX,
] as const;

/** Largo máximo del nombre original de un archivo adjunto (y de su copia en la base). Una sola fuente. */
export const LARGO_MAXIMO_DEL_NOMBRE_DE_ARCHIVO = 140;

/** Lo que `guardar` rechaza antes de hablar con el almacén, igual en todas sus implementaciones; `null` si se puede guardar. */
export function rechazoDeGuardado(
  pedido: Readonly<{ bytes: Uint8Array; tipoDeContenido: string }>,
): Extract<ResultadoDeGuardado, { tipo: "FALLO" }> | null {
  const { bytes, tipoDeContenido } = pedido;
  if (!TIPOS_DE_CONTENIDO_GUARDABLES.some((t) => t === tipoDeContenido)) {
    return { tipo: "FALLO", definitivo: true, motivo: "tipo de contenido no admitido" };
  }
  if (bytes.length === 0 || bytes.length > TAMANO_MAXIMO_DE_ARCHIVO_EN_BYTES) {
    return { tipo: "FALLO", definitivo: true, motivo: "tamaño de archivo no admitido" };
  }
  return null;
}
