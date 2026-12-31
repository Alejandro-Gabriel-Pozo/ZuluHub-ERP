import type { ImporteJson } from "../../primitivas/dinero/importe";

/** Lo que la pantalla recibe de «con qué se cubrió una factura a cuenta»: importes como texto decimal. Lista blanca: sin `detalle` si la persona no puede ver la cuenta. */
export type TipoDeCobertura =
  "COBRANZA" | "SALDO_A_FAVOR" | "NOTA_DE_CREDITO" | "COMPENSACION" | "OTRO";

export type MovimientoDeCoberturaParaLaPantalla = Readonly<{
  asientoId: string;
  tipo: TipoDeCobertura;
  fecha: string;
  importe: ImporteJson;
  /** `false`: se deshizo; se muestra y no suma. */
  vigente: boolean;
  /** Los medios de una cobranza, en orden; vacío en el resto. */
  medios: readonly string[];
  /** La nota de crédito, para nombrarla y enlazarla; `null` en el resto. */
  nota: Readonly<{ id: string; tipo: string; numero: string | null }> | null;
}>;

export type CoberturaParaLaPantalla = Readonly<{
  falta: ImporteJson;
  detalle: Readonly<{
    clienteId: string;
    /** Lo que la factura dejó en la cuenta: menos los movimientos vigentes, da `falta`. */
    cargado: ImporteJson;
    movimientos: readonly MovimientoDeCoberturaParaLaPantalla[];
  }> | null;
}>;
