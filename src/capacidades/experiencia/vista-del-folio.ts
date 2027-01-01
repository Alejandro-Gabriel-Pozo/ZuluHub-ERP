/** El folio de una estadía como lo muestra la pantalla: el servidor ya recortó lo que la persona no puede ver. Los importes son texto decimal en pesos. */
export type LineaDelFolio =
  | Readonly<{ tipo: "FALTA_COBRAR" | "A_FAVOR"; importe: string }>
  | Readonly<{
      tipo: "A_CUENTA";
      cliente: string | null;
      /** El número impreso de la factura; `null` mientras no lo tiene. */
      numero: string | null;
      importe: string;
      /** Para abrirla; `null` sin `comprobantes.ver`. */
      comprobanteId: string | null;
    }>
  | Readonly<{ tipo: "RESTO_A_CUENTA" }>
  | Readonly<{ tipo: "SIN_PRECIO"; noches: number }>;

export type FolioDeLaEstadia = Readonly<{
  cerrado: boolean;
  lineas: readonly LineaDelFolio[];
  /** Solo en una cancelada o no presentada, cerrada, que no tuvo cargos, cobros ni factura: no hay nada que dar por saldado. */
  nuncaTuvoPlata?: true;
}>;
