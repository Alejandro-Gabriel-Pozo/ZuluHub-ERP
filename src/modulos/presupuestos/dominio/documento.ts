import type { DatosDePlantilla } from "./plantilla";

/**
 * Lo que dice el PDF de un presupuesto, sin formato ni rótulos (los pone la composición): los datos guardados, el membrete leído de donde vive cada dato, la versión de la plantilla y sus imágenes. `emitidoEn` nulo es el BORRADOR, que
 * no lleva firma. No hay ningún texto legal ni aviso sobre la firma (dueño: «Sobre el texto de la firma no lo quiero»).
 */
/**
 * Lo que se imprime y NO se escribe en la plantilla (DEC-VEN-126): cada dato tiene su dueño y se lee de ahí. Razón social y domicilio son los de Datos fiscales del emisor principal (los de la
 * factura): `null` mientras no estén confirmados, y entonces no se puede firmar. Contacto, el de la sucursal del presupuesto. `logoUrl`, el que resuelve el logo de la factura.
 */
export type Membrete = Readonly<{
  razonSocial: string | null;
  cuit: string;
  domicilio: string | null;
  telefono: string | null;
  correo: string | null;
  web: string | null;
  logoUrl: string | null;
}>;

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
  membrete: Membrete;
  plantilla: DatosDePlantilla;
  /** Los bytes del logo en PNG o JPG. Hoy siempre `null`: el resolvedor de Fiscal todavía los da en WebP, que el PDF no dibuja. */
  logo: Uint8Array | null;
  firma: Uint8Array | null;
  emitidoEn: Date | null;
  /** La fecha de creación de los metadatos del archivo. */
  creadoEn: Date;
}>;
