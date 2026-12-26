import type { CargoDeLaHoja } from "./modelo-de-compensar";

/** Lo que devuelve cobrar la deuda y averiguar si un cobro entró. */
export type DeudaCobrada = Readonly<{
  total: Readonly<{ moneda: string; monto: string }>;
  imputaciones: readonly Readonly<{
    cargoId: string;
    importe: Readonly<{ moneda: string; monto: string }>;
  }>[];
  yaExistia: boolean;
}>;

/** Un cobro que había entrado y se averiguó después: trae el nombre de cada deuda, porque la hoja ya puede no tenerla. */
export type CobroEncontrado = Readonly<{
  total: Readonly<{ moneda: string; monto: string }>;
  fecha: string;
  imputaciones: readonly Readonly<{
    cargoId: string;
    documento: CargoDeLaHoja["documento"];
    fecha: string | null;
    importe: Readonly<{ moneda: string; monto: string }>;
  }>[];
}>;

export type ElCobro = Readonly<{ entro: false }> | (Readonly<{ entro: true }> & CobroEncontrado);

/** El cobro reciente del cliente que se avisa antes de cobrar; `null` si no hubo. */
export type RecienCobrado = Readonly<{
  cobro: Readonly<{
    importe: Readonly<{ moneda: string; monto: string }>;
    minutos: number;
  }> | null;
}>;
