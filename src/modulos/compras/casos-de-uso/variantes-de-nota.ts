import type { ClaseDeNota } from "../dominio/nota-de-credito";

/** Lo que cambia entre cargar una nota de crédito y una de débito: la clase, el permiso, la auditoría y el error de cada falla del vínculo con la factura. */
export type VarianteDeNota = Readonly<{
  clase: ClaseDeNota;
  permiso: "notas_de_credito_de_proveedor.registrar" | "notas_de_debito_de_proveedor.registrar";
  accion: "NOTA_DE_CREDITO_REGISTRADA" | "NOTA_DE_DEBITO_REGISTRADA";
  sinFactura: "NOTA_DE_CREDITO_SIN_FACTURA" | "NOTA_DE_DEBITO_SIN_FACTURA";
  otroProveedor: "NOTA_DE_CREDITO_DE_OTRO_PROVEEDOR" | "NOTA_DE_DEBITO_DE_OTRO_PROVEEDOR";
  facturaAnulada: "NOTA_DE_CREDITO_DE_FACTURA_ANULADA" | "NOTA_DE_DEBITO_DE_FACTURA_ANULADA";
}>;
export const DE_CREDITO: VarianteDeNota = {
  clase: "NOTA_DE_CREDITO",
  permiso: "notas_de_credito_de_proveedor.registrar",
  accion: "NOTA_DE_CREDITO_REGISTRADA",
  sinFactura: "NOTA_DE_CREDITO_SIN_FACTURA",
  otroProveedor: "NOTA_DE_CREDITO_DE_OTRO_PROVEEDOR",
  facturaAnulada: "NOTA_DE_CREDITO_DE_FACTURA_ANULADA",
};
export const DE_DEBITO: VarianteDeNota = {
  clase: "NOTA_DE_DEBITO",
  permiso: "notas_de_debito_de_proveedor.registrar",
  accion: "NOTA_DE_DEBITO_REGISTRADA",
  sinFactura: "NOTA_DE_DEBITO_SIN_FACTURA",
  otroProveedor: "NOTA_DE_DEBITO_DE_OTRO_PROVEEDOR",
  facturaAnulada: "NOTA_DE_DEBITO_DE_FACTURA_ANULADA",
};
