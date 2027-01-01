/**
 * Entrada pública del módulo fiscal (ADR-001): los demás módulos solo importan de acá. Lo que se exporta vive
 * en `superficie/`, partido por tema para que ningún archivo pase de 400 líneas; los nombres exportados son los
 * mismos de siempre. Un nombre repetido entre dos partes no compila (TS2308): no hay forma de pisar uno en silencio.
 */
export * from "./superficie/dominio";
export * from "./superficie/persistencia";
export * from "./superficie/numeracion";
export * from "./superficie/consultas";
export * from "./superficie/facturacion";
export * from "./superficie/certificados-y-configuracion";
export {
  descontarAnticipos,
  descripcionDePenalidad,
  descripcionDeSena,
  type AnticipoDisponible,
  type DescuentoDeAnticipo,
} from "./dominio/anticipo";

/** El alcance por sucursal de UN comprobante y su número como se imprime: los usa la composición que muestra con qué se cubrió una factura a cuenta. */
export { exigirComprobanteEnAlcance } from "./consultas/comprobante-en-alcance";
export { numeroImpreso } from "./dominio/modelo-de-impresion";
export type { TxParaElAlcanceDeUnComprobante } from "./consultas/comprobante-en-alcance";
export type { RepositorioDeComprobantes } from "./persistencia/repositorio-de-comprobantes";
export type { ErrorDeFacturaACuenta, ReglaDeFacturaACuenta } from "./casos-de-uso/factura-a-cuenta";
