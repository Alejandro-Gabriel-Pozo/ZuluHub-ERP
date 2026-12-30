import type {
  LetraDeComprobante,
  TipoDeComprobanteDeProveedor,
  TipoDeTributo,
  TipoDeTributoQueSeCarga,
} from "../comprobante";

/**
 * Lo que el Libro IVA Compras recibe de la base y lo que devuelve (PR-LIVA-1). Los importes viajan como texto decimal exacto de pesos (ADR-006): nunca `number`. El libro es una
 * LECTURA de `comprobante_de_proveedor`: no hay campo nuevo ni migración.
 */

/** Las alícuotas que discriminan IVA, en el orden de las columnas del libro (el de ARCA: 21, 10,5, 27, 5, 2,5, 0). `EXENTO` y `NO_GRAVADO` no son alícuotas del libro: tienen su propia columna. */
export const ALICUOTAS_DEL_LIBRO = ["21", "10.5", "27", "5", "2.5", "0"] as const;
export type AlicuotaDelLibro = (typeof ALICUOTAS_DEL_LIBRO)[number];

export type ClaseDeComprobanteDelLibro = "FACTURA" | "NOTA_DE_DEBITO" | "NOTA_DE_CREDITO";
export type NaturalezaDelLibro = "MERCADERIA" | "GASTO";

/** Un comprobante de proveedor tal como lo lee la base: una fila de `comprobante_de_proveedor` con sus importes por alícuota y sus tributos por tipo. */
export type ComprobanteParaElLibro = Readonly<{
  id: string;
  clase: ClaseDeComprobanteDelLibro;
  tipo: TipoDeComprobanteDeProveedor;
  puntoDeVenta: number | null;
  numero: number | null;
  /** Fecha civil `AAAA-MM-DD`. */
  fechaDelComprobante: string | null;
  /** Fecha civil `AAAA-MM-DD`: el último recurso para ubicar el mes si el comprobante no trae fecha ni período. */
  fechaDeNegocio: string;
  /** El mes de IVA elegido (primer día del mes, `AAAA-MM-01`); `null` = el mes de la fecha del comprobante. */
  periodo: string | null;
  naturaleza: NaturalezaDelLibro;
  proveedorCuit: string | null;
  proveedorRazonSocial: string;
  importesPorAlicuota: readonly Readonly<{ alicuota: string; neto: string; iva: string }>[];
  netoGravado: string;
  noGravado: string;
  exento: string;
  iva: string;
  /** Los tributos del comprobante por su tipo (varios renglones del mismo tipo se suman acá). */
  tributos: readonly Readonly<{ tipo: TipoDeTributo; importe: string }>[];
  tributosTotal: string;
  creditoFiscalComputable: string;
  totalCalculado: string;
  estado: "REGISTRADO" | "ANULADO";
  anuladoEn: Date | null;
  motivoDeAnulacion: string | null;
  /** El crédito que entró al confirmar después los datos fiscales (0335), con su mes (`AAAA-MM-01`). `null` = no hubo confirmación. */
  confirmacion: Readonly<{ periodo: string; creditoFiscal: string; confirmadoEn: Date }> | null;
}>;

export type TipoDeFilaDelLibro = "COMPROBANTE" | "CONFIRMACION" | "ANULACION";

/** Una fila del libro. Los importes ya llevan su signo: una nota de crédito sale en negativo y una anulación con el signo contrario al de su original. */
export type FilaDelLibro = Readonly<{
  /** Única en el libro: el comprobante y su anulación comparten `comprobanteId` y se distinguen por el tipo de fila. */
  comprobanteId: string;
  tipoDeFila: TipoDeFilaDelLibro;
  /** El mes en que figura, `AAAA-MM`. */
  mes: string;
  fechaDelComprobante: string | null;
  tipo: TipoDeComprobanteDeProveedor;
  clase: ClaseDeComprobanteDelLibro;
  letra: LetraDeComprobante;
  /** El código de comprobante de ARCA del tipo (un solo lugar: `FICHA_DE_TIPO_DE_COMPROBANTE`). */
  codigoDeArca: number;
  puntoDeVenta: number | null;
  numero: number | null;
  proveedorCuit: string | null;
  proveedorRazonSocial: string;
  naturaleza: NaturalezaDelLibro;
  /** Solo las alícuotas con importe; el neto y el IVA de cada una. */
  porAlicuota: readonly Readonly<{ alicuota: AlicuotaDelLibro; neto: string; iva: string }>[];
  netoGravado: string;
  noGravado: string;
  exento: string;
  iva: string;
  /** Los tributos por su columna del libro (solo las que tienen importe). Lo cargado sin clasificar va en «Otro tributo» (SUPUESTO, DEC-COM-221). */
  tributos: readonly Readonly<{ tipo: TipoDeTributoQueSeCarga; importe: string }>[];
  tributosTotal: string;
  total: string;
  creditoFiscalComputable: string;
  /** Solo en una anulación: el instante de la anulación como fecha civil de Argentina `AAAA-MM-DD`, y el motivo. */
  anuladoEl: string | null;
  motivoDeAnulacion: string | null;
  /** Solo en una confirmación: el día de Argentina `AAAA-MM-DD` en que se confirmó. */
  confirmadoEl: string | null;
}>;

/** Los totales de las columnas del libro, en texto decimal exacto. */
export type TotalesDelLibro = Readonly<{
  porAlicuota: readonly Readonly<{ alicuota: AlicuotaDelLibro; neto: string; iva: string }>[];
  netoGravado: string;
  noGravado: string;
  exento: string;
  iva: string;
  /** El total de cada columna de tributo que aparece. */
  porTributo: readonly Readonly<{ tipo: TipoDeTributoQueSeCarga; importe: string }>[];
  tributosTotal: string;
  total: string;
  creditoFiscalComputable: string;
}>;

export type LibroIvaCompras = Readonly<{
  /** Fechas civiles `AAAA-MM-DD` que pidió la persona; el libro cubre los meses completos entre ellas. */
  desde: string;
  hasta: string;
  mesDesde: string;
  mesHasta: string;
  filas: readonly FilaDelLibro[];
  /** Las alícuotas que aparecen en las filas, en el orden de las columnas. */
  alicuotas: readonly AlicuotaDelLibro[];
  /** Las columnas de tributo que aparecen en las filas, en su orden. */
  tributos: readonly TipoDeTributoQueSeCarga[];
  totales: TotalesDelLibro;
  /** Cuántos comprobantes NO anulados del período tienen importe en la columna «Otro tributo» (para clasificarlos antes de cerrar el mes, dueño 23/12/2026). */
  importesEnOtroTributo: number;
}>;
