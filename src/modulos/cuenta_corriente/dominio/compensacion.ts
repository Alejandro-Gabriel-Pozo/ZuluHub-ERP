import {
  importeATexto,
  importeCero,
  sumar,
  type Importe,
} from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import { uuidV5DeLista } from "../../../primitivas/identificadores/uuid-determinista";
import { huellaDeComando } from "../../../primitivas/libro/publico";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";

/**
 * La compensación entre las dos cuentas de una misma parte (C; dueño, 18/12/2026; DEC-CCL-023): una parte que es cliente Y proveedor (EPEN) le debe a la empresa y la empresa le debe a ella; compensar
 * baja los dos saldos por el MISMO importe, con registro, sin mover caja. Factura contra factura, total o PARCIAL: la diferencia se salda por los circuitos de siempre (cobranza o pago).
 * En el libro son dos asientos con el ORIGEN de la compensación (su clave), uno por sentido, ambos de clase COMPENSACION (−) e imputados a los cargos elegidos de su lado:
 *   · orden 1, A_COBRAR, por lo que baja de lo que la parte le debe a la empresa;
 *   · orden 2, A_PAGAR, por lo que baja de lo que la empresa le debe a la parte.
 * Puro: sin reloj ni azar. Las claves salen de la clave del pedido: un reintento repite las mismas y el libro devuelve lo hecho.
 */
export const ORIGEN_DE_LA_COMPENSACION = "cuenta_corriente.compensacion";
export const CLASE_DE_LA_COMPENSACION = "COMPENSACION";
export const ORDEN_DEL_LADO_A_COBRAR = 1;
export const ORDEN_DEL_LADO_A_PAGAR = 2;
/** Cuántas facturas (cargos) admite cada lado de UNA compensación. */
export const LINEAS_MAXIMAS_POR_LADO = 50;
/** El texto de los espejos al anular: un código, no un texto que vea el cliente (el motivo queda en la auditoría). */
export const DETALLE_DE_LA_ANULACION_DE_LA_COMPENSACION = "ANULACION-DE-COMPENSACION";

export type LadoDeLaCompensacion = "A_COBRAR" | "A_PAGAR";

// Los espacios de nombres son fijos: cambiar uno reescribiría la identidad de lo ya asentado.
const ESPACIO_DEL_ASIENTO = "6f1c0b8e-4a27-4d93-9be5-2c7a18d04f61";
const ESPACIO_DE_LA_IMPUTACION = "a3d97e12-85b0-4c4f-b6a9-71e2c0d5483b";
const ESPACIO_DE_LA_ANULACION = "0e5b24c7-9f3a-4182-8d6c-b4a71f90e2d5";

export const ordenDelLado = (lado: LadoDeLaCompensacion): number =>
  lado === "A_COBRAR" ? ORDEN_DEL_LADO_A_COBRAR : ORDEN_DEL_LADO_A_PAGAR;

export const claveDelAsientoDeLaCompensacion = (
  compensacion: string,
  lado: LadoDeLaCompensacion,
): string => uuidV5DeLista(ESPACIO_DEL_ASIENTO, [compensacion, lado]);
export const claveDeLaImputacionDeLaCompensacion = (
  compensacion: string,
  lado: LadoDeLaCompensacion,
): string => uuidV5DeLista(ESPACIO_DE_LA_IMPUTACION, [compensacion, lado]);
/** La clave del espejo de cada lado al anular: sale de la clave de la ANULACIÓN, así repetirla no anula dos veces. */
export const claveDeLaAnulacionDeLaCompensacion = (
  anulacion: string,
  lado: LadoDeLaCompensacion,
): string => uuidV5DeLista(ESPACIO_DE_LA_ANULACION, [anulacion, lado]);

/** Una factura (cargo) de un lado y cuánto de ella se compensa. */
export type LineaDeCompensacion = Readonly<{ cargoId: string; importe: Importe }>;

export type PedidoDeCompensacion = Readonly<{
  importe: Importe;
  aCobrar: readonly LineaDeCompensacion[];
  aPagar: readonly LineaDeCompensacion[];
}>;

export type ErrorDeCompensacion = "IMPORTE_INVALIDO" | "LINEAS_INVALIDAS" | "LADOS_DESIGUALES";

function sumaDelLado(
  lineas: readonly LineaDeCompensacion[],
): Resultado<Importe, "LINEAS_INVALIDAS"> {
  if (lineas.length === 0 || lineas.length > LINEAS_MAXIMAS_POR_LADO)
    return err("LINEAS_INVALIDAS");
  if (new Set(lineas.map((l) => l.cargoId)).size !== lineas.length) return err("LINEAS_INVALIDAS");
  let suma = importeCero(ARS);
  for (const l of lineas) {
    if (l.importe.moneda !== ARS || l.importe.unidades <= 0n) return err("LINEAS_INVALIDAS");
    suma = sumar(suma, l.importe);
  }
  return ok(suma);
}

/**
 * Que el pedido cuadre ANTES de tocar el libro: el importe es positivo y en pesos, cada lado tiene entre 1 y `LINEAS_MAXIMAS_POR_LADO` facturas distintas con importes positivos, y la suma de cada lado es EXACTAMENTE el
 * importe (los dos lados bajan lo mismo). En centavos enteros, sin redondeo. Que las facturas existan, sean de la parte y tengan saldo lo comprueba el libro (sus topes están en la base).
 */
export function validarLaCompensacion(
  pedido: PedidoDeCompensacion,
): Resultado<null, ErrorDeCompensacion> {
  if (pedido.importe.moneda !== ARS || pedido.importe.unidades <= 0n)
    return err("IMPORTE_INVALIDO");
  const cobrar = sumaDelLado(pedido.aCobrar);
  if (!cobrar.ok) return cobrar;
  const pagar = sumaDelLado(pedido.aPagar);
  if (!pagar.ok) return pagar;
  if (
    cobrar.valor.unidades !== pedido.importe.unidades ||
    pagar.valor.unidades !== pedido.importe.unidades
  ) {
    return err("LADOS_DESIGUALES");
  }
  return ok(null);
}

/** La huella del pedido: la parte, el importe, la referencia y las dos listas de facturas (el orden de las líneas no importa). Con la clave decide si un reintento es el mismo pedido o una clave reutilizada. */
export function huellaDeLaCompensacion(
  parteId: string,
  referencia: string | null,
  pedido: PedidoDeCompensacion,
): string {
  const renglon = (lado: LadoDeLaCompensacion, l: LineaDeCompensacion) =>
    [lado, l.cargoId, importeATexto(l.importe)] as const;
  return huellaDeComando(
    "cuenta_corriente.compensacion",
    [parteId, referencia, importeATexto(pedido.importe)],
    [
      ...pedido.aCobrar.map((l) => renglon("A_COBRAR", l)),
      ...pedido.aPagar.map((l) => renglon("A_PAGAR", l)),
    ],
  );
}
