import type { DatosDePlantilla } from "./plantilla";

/**
 * Lo que dice el PDF de un presupuesto, sin formato ni rótulos (los pone la composición): los datos guardados, la versión de la plantilla y sus imágenes. `emitidoEn` nulo es el BORRADOR, que
 * no lleva firma. No hay ningún texto legal ni aviso sobre la firma (dueño: «Sobre el texto de la firma no lo quiero»).
 */
export type DocumentoDePresupuesto = Readonly<{
  numero: number;
  cliente: string;
  titulo: string;
  subtitulo: string | null;
  destinatario: string | null;
  servicioDesde: string | null;
  servicioHasta: string | null;
  validezHasta: string;
  total: string;
  secciones: readonly Readonly<{
    titulo: string;
    descripcion: string | null;
    renglones: readonly Readonly<{
      fecha: string | null;
      descripcion: string;
      cantidad: string;
      precioUnitario: string;
      descuento: string | null;
      alicuota: string | null;
      importe: string;
    }>[];
  }>[];
  plantilla: DatosDePlantilla;
  cabecera: Uint8Array | null;
  firma: Uint8Array | null;
  emitidoEn: Date | null;
  /** La fecha de creación de los metadatos del archivo. */
  creadoEn: Date;
}>;
