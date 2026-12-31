import { cantidadATexto, type Cantidad } from "../../../primitivas/cantidad/cantidad";
import {
  formatearDecimalFijo,
  parsearDecimalFijo,
} from "../../../primitivas/cantidad/decimal-fijo";
import { importeCero, restar, sumar, type Importe } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import {
  precioUnitarioDesdeTexto,
  type PrecioUnitario,
} from "../../../primitivas/dinero/precio-unitario";
import { POLITICA_VIGENTE } from "../../../primitivas/dinero/redondeo";
import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { calcularRenglones } from "./calculo-de-renglones";
import type { CodigoDeAlicuota } from "./alicuota";
import { fraseDeFechas } from "./renglones-de-alojamiento";

/**
 * Descontar un anticipo ya facturado (la seña) de una factura con IVA incluido: los renglones quedan NETOS, así a ARCA van base e IVA pendientes por alícuota y nunca un importe negativo.
 * Cada anticipo se descuenta, en el orden dado y hasta donde alcance, SOLO de renglones de su misma alícuota (sin alícuota, de cualquiera: letra C). Lo que no encuentra renglón queda disponible.
 */
export type RenglonConAnticipo = Readonly<{
  cantidad: Cantidad;
  precioUnitario: PrecioUnitario;
  alicuota: CodigoDeAlicuota | null;
}>;

export type AnticipoDisponible = Readonly<{
  id: string;
  alicuota: CodigoDeAlicuota | null;
  disponible: Importe;
}>;

export type DescuentoDeAnticipo = Readonly<{
  id: string;
  /** El renglón (1 es el primero) del que se descontó. */
  posicion: number;
  importe: Importe;
}>;

export type AnticipoAplicado<R> = Readonly<{
  renglones: readonly R[];
  /** El total después de descontar. Cero: el anticipo cubre todo y no corresponde factura. */
  total: Importe;
  descuentos: readonly DescuentoDeAnticipo[];
}>;

/** El precio unitario que, por la cantidad, da `importe` (se redondea a 6 decimales, la mitad para arriba). */
function precioPara(importe: Importe, cantidad: Cantidad): PrecioUnitario {
  const unidadesDeCantidad = parsearDecimalFijo(cantidadATexto(cantidad), 4, "cantidad");
  // centavos × 10^4 = millonésimas de peso; la cantidad va en diezmilésimas.
  const numerador = importe.unidades * 10_000n * 10_000n;
  const precio = (numerador * 2n + unidadesDeCantidad) / (unidadesDeCantidad * 2n);
  return precioUnitarioDesdeTexto(formatearDecimalFijo(precio, 6));
}

export function descontarAnticipos<R extends RenglonConAnticipo>(
  renglones: readonly R[],
  anticipos: readonly AnticipoDisponible[],
): Resultado<AnticipoAplicado<R>, "TOTAL_FUERA_DE_RANGO" | "ANTICIPO_NO_REPRESENTABLE"> {
  const calcular = (filas: readonly R[]) =>
    calcularRenglones(
      ARS,
      filas.map((r) => ({ ...r, descuento: null })),
      "IVA_INCLUIDO",
      POLITICA_VIGENTE,
    );
  const bruto = calcular(renglones);
  if (!bruto.ok) return bruto;
  const resto = [...bruto.valor.renglones];
  const descuentos: DescuentoDeAnticipo[] = [];
  for (const anticipo of anticipos) {
    let disponible = anticipo.disponible;
    for (const [i, renglon] of renglones.entries()) {
      if (disponible.unidades <= 0n) break;
      const quedaDelRenglon = resto[i] ?? importeCero(ARS);
      if (quedaDelRenglon.unidades <= 0n) continue;
      if (anticipo.alicuota !== null && renglon.alicuota !== anticipo.alicuota) continue;
      const importe = disponible.unidades < quedaDelRenglon.unidades ? disponible : quedaDelRenglon;
      descuentos.push({ id: anticipo.id, posicion: i + 1, importe });
      resto[i] = restar(quedaDelRenglon, importe);
      disponible = restar(disponible, importe);
    }
  }
  if (descuentos.length === 0) {
    return ok({ renglones, total: bruto.valor.total, descuentos });
  }
  const netos = renglones.map((r, i) => {
    const queda = resto[i] ?? importeCero(ARS);
    return queda.unidades === (bruto.valor.renglones[i]?.unidades ?? 0n)
      ? r
      : { ...r, precioUnitario: precioPara(queda, r.cantidad) };
  });
  const total = resto.reduce(sumar, importeCero(ARS));
  if (total.unidades === 0n) return ok({ renglones: netos, total, descuentos });
  // Lo que va a decir el comprobante tiene que ser exactamente lo que quedó, renglón por renglón.
  const neto = calcular(netos);
  if (!neto.ok) return neto;
  if (neto.valor.renglones.some((importe, i) => importe.unidades !== resto[i]?.unidades)) {
    return err("ANTICIPO_NO_REPRESENTABLE");
  }
  return ok({ renglones: netos, total, descuentos });
}

/** El renglón de la factura de una seña (texto aprobado, acta A-97). */
/** Lo retenido de una seña al cancelar o no presentarse (A-112 punto 12). */
export const descripcionDePenalidad = (desde: FechaCivil, hasta: FechaCivil): string =>
  `Penalidad por cancelación de la estadía ${fraseDeFechas(desde, hasta)}`;

export const descripcionDeSena = (desde: FechaCivil, hasta: FechaCivil): string =>
  `Seña de la estadía ${fraseDeFechas(desde, hasta)}`;
