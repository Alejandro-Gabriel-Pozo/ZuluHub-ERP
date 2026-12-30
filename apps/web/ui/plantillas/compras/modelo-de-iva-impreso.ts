/** El IVA tal como está impreso en el papel (A-68): lo que la persona escribe, por alícuota, y el motivo. Vacío = rige el calculado. */
export type IvaImpresoEscrito = Readonly<{
  importes: Readonly<Record<string, string>>;
  motivo: string;
}>;

export const IVA_IMPRESO_VACIO: IvaImpresoEscrito = { importes: {}, motivo: "" };

/** Las alícuotas que llevan IVA, en el orden en que se muestran. */
const CON_IVA = ["2.5", "5", "10.5", "21", "27"] as const;

/** Las alícuotas con IVA que hay en las líneas, sin repetir y en orden. */
export const alicuotasConIva = (alicuotas: readonly (string | null)[]): readonly string[] =>
  CON_IVA.filter((a) => alicuotas.includes(a));

/** Si hay algo escrito que justificar: con todas las alícuotas en cero el comprobante no lleva IVA y el servidor no pide motivo. */
export function pideMotivoDelIva(
  escrito: IvaImpresoEscrito,
  alicuotas: readonly string[],
): boolean {
  const escritos = alicuotas.map((a) => escrito.importes[a] ?? "");
  return escritos.some((i) => i !== "") && !escritos.every((i) => /^0+(\.0+)?$/.test(i));
}

/**
 * Lo que sale en el pedido: solo lo escrito de una alícuota que las líneas tienen (cambiar la alícuota no deja viajar un importe de otra) y, si hay algo, el motivo. `{}` si no se escribió nada.
 * Que haga falta el motivo y qué se computa lo decide el servidor.
 */
export function ivaImpresoParaElServidor(
  escrito: IvaImpresoEscrito,
  alicuotas: readonly string[],
): Readonly<{
  ivaImpreso?: Readonly<{
    importes: readonly Readonly<{ alicuota: string; importe: string }>[];
    motivo: string | null;
  }>;
}> {
  const importes = alicuotas.flatMap((alicuota) => {
    const importe = escrito.importes[alicuota] ?? "";
    return importe === "" ? [] : [{ alicuota, importe }];
  });
  if (importes.length === 0) return {};
  const motivo = pideMotivoDelIva(escrito, alicuotas) ? escrito.motivo.trim() : "";
  return { ivaImpreso: { importes, motivo: motivo === "" ? null : motivo } };
}
