import { leerImporte, textoDeImporte } from "./decimal";

/**
 * El crédito fiscal que corresponde al confirmar (DEC-COM-272): solo un responsable inscripto; por alícuota, lo computable del IVA impreso si se guardó, o el IVA. Nunca pasa el IVA de la factura. En centavos enteros.
 */
export function creditoAlConfirmar(
  condicion: string,
  importes: readonly Readonly<{ iva: string; ivaComputable?: string }>[],
): string {
  if (condicion !== "RESPONSABLE_INSCRIPTO") return textoDeImporte(0n);
  return textoDeImporte(
    importes.reduce((suma, i) => suma + (leerImporte(i.ivaComputable ?? i.iva) ?? 0n), 0n),
  );
}
