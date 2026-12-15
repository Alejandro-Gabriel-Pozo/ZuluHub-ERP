/**
 * Los tipos de comprobante fiscal argentino (facturas, notas de débito y de crédito, letras A, B y C), con su código de ARCA (WSFE), sus alícuotas de IVA y los límites del punto de venta y del número (CVC-0a). Una sola lista para quien carga
 * comprobantes (Compras hoy; los comprobantes de venta cargados después): lo que antes vivía copiado en `compras/dominio/comprobante.ts` y en `fiscal/dominio` con una prueba que las comparaba. El módulo de emisión (`fiscal`) conserva la suya, con su
 * propia ortografía de la clase; `test/arquitectura/compras-fuente-unica.test.ts` compara esta primitiva contra la de fiscal y falla si difieren. Pura: sin reloj, sin azar y sin importes.
 *
 * La clase se escribe como en los datos ya guardados de Compras (`NOTA_DE_DEBITO`, `NOTA_DE_CREDITO`): es un dato guardado y no se renombra.
 */
export const TIPOS_DE_COMPROBANTE_FISCAL = [
  "FACTURA_A",
  "FACTURA_B",
  "FACTURA_C",
  "NOTA_DEBITO_A",
  "NOTA_DEBITO_B",
  "NOTA_DEBITO_C",
  "NOTA_CREDITO_A",
  "NOTA_CREDITO_B",
  "NOTA_CREDITO_C",
] as const;
export type TipoDeComprobanteFiscal = (typeof TIPOS_DE_COMPROBANTE_FISCAL)[number];

export type LetraDeComprobante = "A" | "B" | "C";
export type ClaseDeComprobante = "FACTURA" | "NOTA_DE_DEBITO" | "NOTA_DE_CREDITO";

type FichaDeTipo = Readonly<{
  letra: LetraDeComprobante;
  clase: ClaseDeComprobante;
  /** El código de ARCA (WSFE). */
  codigo: number;
}>;

export const FICHA_DE_TIPO_DE_COMPROBANTE: Readonly<Record<TipoDeComprobanteFiscal, FichaDeTipo>> =
  {
    FACTURA_A: { letra: "A", clase: "FACTURA", codigo: 1 },
    NOTA_DEBITO_A: { letra: "A", clase: "NOTA_DE_DEBITO", codigo: 2 },
    NOTA_CREDITO_A: { letra: "A", clase: "NOTA_DE_CREDITO", codigo: 3 },
    FACTURA_B: { letra: "B", clase: "FACTURA", codigo: 6 },
    NOTA_DEBITO_B: { letra: "B", clase: "NOTA_DE_DEBITO", codigo: 7 },
    NOTA_CREDITO_B: { letra: "B", clase: "NOTA_DE_CREDITO", codigo: 8 },
    FACTURA_C: { letra: "C", clase: "FACTURA", codigo: 11 },
    NOTA_DEBITO_C: { letra: "C", clase: "NOTA_DE_DEBITO", codigo: 12 },
    NOTA_CREDITO_C: { letra: "C", clase: "NOTA_DE_CREDITO", codigo: 13 },
  };

export function esTipoDeComprobanteFiscal(texto: string): texto is TipoDeComprobanteFiscal {
  return (TIPOS_DE_COMPROBANTE_FISCAL as readonly string[]).includes(texto);
}

/** ¿El tipo discrimina IVA? Solo las A: en una B o C el importe de la línea es el neto y no hay alícuota. */
export const discriminaIva = (tipo: TipoDeComprobanteFiscal): boolean =>
  FICHA_DE_TIPO_DE_COMPROBANTE[tipo].letra === "A";

export const claseDeTipoDeComprobante = (tipo: TipoDeComprobanteFiscal): ClaseDeComprobante =>
  FICHA_DE_TIPO_DE_COMPROBANTE[tipo].clase;

/** Las ocho alícuotas de IVA que puede llevar un comprobante, en el orden de las pantallas y del libro (las de `fiscal`; las compara `compras-fuente-unica.test.ts`). */
export const ALICUOTAS_DE_COMPROBANTE = [
  "0",
  "2.5",
  "5",
  "10.5",
  "21",
  "27",
  "EXENTO",
  "NO_GRAVADO",
] as const;
export type AlicuotaDeComprobante = (typeof ALICUOTAS_DE_COMPROBANTE)[number];

export function esAlicuotaDeComprobante(texto: string): texto is AlicuotaDeComprobante {
  return (ALICUOTAS_DE_COMPROBANTE as readonly string[]).includes(texto);
}

/** Punto de venta de 1 a 99998 y número de 1 a 99999999 (E9 §4, «Validación»). */
export const PUNTO_DE_VENTA_MINIMO = 1;
export const PUNTO_DE_VENTA_MAXIMO = 99998;
export const NUMERO_DE_COMPROBANTE_MINIMO = 1;
export const NUMERO_DE_COMPROBANTE_MAXIMO = 99999999;

export const esPuntoDeVentaValido = (n: number): boolean =>
  Number.isInteger(n) && n >= PUNTO_DE_VENTA_MINIMO && n <= PUNTO_DE_VENTA_MAXIMO;
export const esNumeroDeComprobanteValido = (n: number): boolean =>
  Number.isInteger(n) && n >= NUMERO_DE_COMPROBANTE_MINIMO && n <= NUMERO_DE_COMPROBANTE_MAXIMO;
