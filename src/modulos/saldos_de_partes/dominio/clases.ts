/**
 * Las clases de asiento del libro de saldos y su signo. Es la COPIA en código de la tabla sembrada `clase_de_asiento` (0092): una prueba
 * de integración compara las dos y falla si difieren. Una clase que no figura acá no se usa (todo nace cerrado). Previene: un asiento con
 * el signo contrario al de su clase (una factura que resta, un pago que suma) y una clase inventada que la base rechazaría tarde.
 *
 * El signo es el del IMPORTE del asiento: `+` aumenta lo que se debe (A_PAGAR: lo que se le debe al proveedor; A_COBRAR: lo que debe el
 * cliente); `-` lo reduce o es saldo a favor; `±` lo decide el asiento y exige un detalle (el motivo). Las de A_COBRAR de v1 las sembró CC-1 (0106).
 */
export const SENTIDOS = ["A_COBRAR", "A_PAGAR"] as const;
export type Sentido = (typeof SENTIDOS)[number];

export type SignoDeClase = "+" | "-" | "±";

export type ClaseDeAsiento = Readonly<{
  sentido: Sentido;
  clase: string;
  signo: SignoDeClase;
  exigeDetalle: boolean;
  admiteVencimiento: boolean;
}>;

/** La seña de una reserva (0182): la única clase que no cuenta en el saldo mientras está retenida (`persistencia/sena-retenida.ts`). */
export const CLASE_DE_LA_SENA = "SENA";

/** La devolución de una seña (0310): el cargo que se imputa contra la seña por lo que se le devolvió al cliente. */
export const CLASE_DE_LA_DEVOLUCION_DE_SENA = "DEVOLUCION_DE_SENA";

/** La penalidad por cancelar (0312): el cargo que se imputa contra la seña por lo que el hotel retiene. */
export const CLASE_DE_LA_PENALIDAD_DE_RESERVA = "PENALIDAD_DE_RESERVA";

/** El ajuste a mano del saldo: no es una factura ni un pago, y no se imputa a ninguno. */
export const CLASE_DEL_AJUSTE_DE_SALDO = "AJUSTE_DE_SALDO";

export const CLASES_DE_ASIENTO: readonly ClaseDeAsiento[] = [
  {
    sentido: "A_PAGAR",
    clase: "CARGO_DE_FACTURA_DE_COMPRA",
    signo: "+",
    exigeDetalle: false,
    admiteVencimiento: true,
  },
  {
    sentido: "A_PAGAR",
    clase: "NOTA_DE_CREDITO_DE_COMPRA",
    signo: "-",
    exigeDetalle: false,
    admiteVencimiento: false,
  },
  {
    sentido: "A_PAGAR",
    clase: "PAGO_A_PROVEEDOR",
    signo: "-",
    exigeDetalle: false,
    admiteVencimiento: false,
  },
  {
    sentido: "A_PAGAR",
    clase: "REINTEGRO_DE_PROVEEDOR",
    signo: "+",
    exigeDetalle: false,
    admiteVencimiento: false,
  },
  // La nota de débito del proveedor (siembra 0110, L3a): un cargo suelto que se paga aparte.
  {
    sentido: "A_PAGAR",
    clase: "NOTA_DE_DEBITO_DE_COMPRA",
    signo: "+",
    exigeDetalle: false,
    admiteVencimiento: false,
  },
  {
    sentido: "A_PAGAR",
    clase: "CREDITO_A_FAVOR",
    signo: "-",
    exigeDetalle: false,
    admiteVencimiento: false,
  },
  {
    sentido: "A_PAGAR",
    clase: "RETENCION_PRACTICADA",
    signo: "-",
    exigeDetalle: false,
    admiteVencimiento: false,
  },
  {
    sentido: "A_PAGAR",
    clase: "AJUSTE_DE_SALDO",
    signo: "±",
    exigeDetalle: true,
    admiteVencimiento: false,
  },
  // A_COBRAR (clientes): las tres de v1, que siembra la migración 0106 (CC-1), y el crédito a favor y la seña, que siembra 0182 (T1b). La nota de crédito de venta la abre 0198 (C1, dueño 17/12/2026).
  {
    sentido: "A_COBRAR",
    clase: "CARGO_DE_VENTA_A_CUENTA",
    signo: "+",
    exigeDetalle: false,
    admiteVencimiento: true,
  },
  {
    sentido: "A_COBRAR",
    clase: "COBRANZA",
    signo: "-",
    exigeDetalle: false,
    admiteVencimiento: false,
  },
  {
    sentido: "A_COBRAR",
    clase: "AJUSTE_DE_SALDO",
    signo: "±",
    exigeDetalle: true,
    admiteVencimiento: false,
  },
  // T1b (0182): lo que el cliente pagó de más queda a su favor; admite vencimiento (lo pone quien lo registra).
  {
    sentido: "A_COBRAR",
    clase: "CREDITO_A_FAVOR",
    signo: "-",
    exigeDetalle: false,
    admiteVencimiento: true,
  },
  // T1b (0182; P-V3-1 = A, dueño 14/12/2026): la seña de una reserva, sin vencimiento (lo impone la base).
  {
    sentido: "A_COBRAR",
    clase: "SENA",
    signo: "-",
    exigeDetalle: false,
    admiteVencimiento: false,
  },
  // 0310 (dueño 29/12/2026): lo que se le devuelve al cliente de una seña; nace imputado a ella.
  {
    sentido: "A_COBRAR",
    clase: "DEVOLUCION_DE_SENA",
    signo: "+",
    exigeDetalle: false,
    admiteVencimiento: false,
  },
  // 0312 (dueño 29/12/2026): lo retenido de una seña al cancelar; nace imputado a ella.
  {
    sentido: "A_COBRAR",
    clase: "PENALIDAD_DE_RESERVA",
    signo: "+",
    exigeDetalle: false,
    admiteVencimiento: false,
  },
  // C1 (0198; dueño 17/12/2026): una nota de crédito de venta AUTORIZADA baja lo que debe el cliente; no vence.
  {
    sentido: "A_COBRAR",
    clase: "NOTA_DE_CREDITO_DE_VENTA",
    signo: "-",
    exigeDetalle: false,
    admiteVencimiento: false,
  },
  // A (0209; dueño 18/12/2026: «Un cargo en cuenta corriente»): una factura emitida a mano a un cliente le deja este cargo; vence como cualquier venta a cuenta.
  {
    sentido: "A_COBRAR",
    clase: "CARGO_DE_FACTURA_A_CUENTA",
    signo: "+",
    exigeDetalle: false,
    admiteVencimiento: true,
  },
  // C (0211; dueño 18/12/2026): la compensación entre las dos cuentas de una misma parte baja lo que se debe de cada lado por el mismo importe; no vence.
  {
    sentido: "A_COBRAR",
    clase: "COMPENSACION",
    signo: "-",
    exigeDetalle: false,
    admiteVencimiento: false,
  },
  // 0277 (dueño 29/12/2026, A-115): lo que el cliente ya debía al empezar a usar el sistema; vence como cualquier cargo.
  {
    sentido: "A_COBRAR",
    clase: "SALDO_INICIAL",
    signo: "+",
    exigeDetalle: false,
    admiteVencimiento: true,
  },
  {
    sentido: "A_PAGAR",
    clase: "COMPENSACION",
    signo: "-",
    exigeDetalle: false,
    admiteVencimiento: false,
  },
];

/** La clase de ese sentido, o `null` si no existe (ni la de otro sentido con el mismo nombre). */
export function claseDe(sentido: string, clase: string): ClaseDeAsiento | null {
  return CLASES_DE_ASIENTO.find((c) => c.sentido === sentido && c.clase === clase) ?? null;
}
