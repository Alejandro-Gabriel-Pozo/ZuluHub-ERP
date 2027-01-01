import {
  importeCero,
  importeDesdeTexto,
  importeATexto,
  restar,
  sumar,
  type Importe,
} from "../../../../../src/primitivas/dinero/importe";
import { ARS } from "../../../../../src/primitivas/dinero/moneda";
import { FORMA_DEL_IMPORTE } from "../../../../../src/primitivas/dinero/forma-del-importe";
import { formatearFecha } from "../../patrones/formato-fiscal";

/**
 * El modelo de vista de «Compensar cuentas» (D): qué documento es cada renglón, cuánto suma cada lado, si se puede compensar y qué pedido sale. Puro: sin React ni servidor. Los importes viajan y se suman
 * como texto decimal exacto (nunca `number`). Lo que se apaga es una ayuda: el servidor vuelve a validar que los dos lados sumen lo mismo, que cada renglón sea de la parte y tenga saldo, y los permisos.
 */

type ImporteDeLaHoja = Readonly<{ moneda: string; monto: string }>;

type DocumentoDeLaHoja =
  | Readonly<{
      tipo: "FACTURA_DE_VENTA" | "FACTURA_DE_COMPRA";
      comprobante: string;
      puntoDeVenta: number;
      numero: number;
    }>
  | Readonly<{ tipo: "TICKET"; numero: number; esDelSalon: boolean }>;

export type CargoDeLaHoja = Readonly<{
  cargoId: string;
  fechaDeNegocio: string;
  venceEl: string | null;
  vencida: boolean;
  pendiente: ImporteDeLaHoja;
  documento: DocumentoDeLaHoja | null;
}>;

export type HojaDeCompensar = Readonly<{
  parte: Readonly<{ id: string; nombre: string | null }>;
  aCobrar: readonly CargoDeLaHoja[];
  aPagar: readonly CargoDeLaHoja[];
  compensaciones: readonly Readonly<{
    compensacionId: string;
    fecha: string;
    importe: ImporteDeLaHoja;
    referencia: string | null;
    anulada: boolean;
  }>[];
}>;

/** Lo que se escribió en cada renglón, por id de cargo: texto tal cual (vacío = no entra). */
export type ImportesEscritos = Readonly<Record<string, string>>;

/** Lo que el nombre de un renglón necesita de los textos (los resuelve `textos-de-compensar.ts`; acá solo se piden, para que el modelo no dependa de ningún archivo hermano). */
type TextosDelRenglon = Readonly<{
  salon: string;
  mostrador: string;
  factura: string;
  valorDelTicket: (numero: string, canal: string, fecha: string) => string;
}>;

/** «Factura A 0003-00012345 · 12/12/2026» para una factura; «1102 · Salón · 12/12/2026» para un ticket; la fecha si no se sabe qué documento es. */
export function nombreDelRenglon(
  cargo: Pick<CargoDeLaHoja, "documento" | "fechaDeNegocio"> & Partial<CargoDeLaHoja>,
  textos: TextosDelRenglon,
): string {
  const d = cargo.documento;
  if (d === null) return formatearFecha(cargo.fechaDeNegocio);
  if (d.tipo === "TICKET") {
    return textos.valorDelTicket(
      String(d.numero),
      d.esDelSalon ? textos.salon : textos.mostrador,
      formatearFecha(cargo.fechaDeNegocio),
    );
  }
  const numero = `${d.comprobante.slice(-1)} ${String(d.puntoDeVenta).padStart(4, "0")}-${String(d.numero).padStart(8, "0")}`;
  return `${textos.factura} ${numero} · ${formatearFecha(cargo.fechaDeNegocio)}`;
}

const importe = (t: string): Importe => importeDesdeTexto(ARS, t);

/** ¿Es un importe que entra en el renglón? Forma de importe, mayor que cero y sin pasar de lo que ese renglón tiene pendiente. */
export function importeDelRenglonEsValido(escrito: string, cargo: CargoDeLaHoja): boolean {
  if (!FORMA_DEL_IMPORTE.test(escrito)) return false;
  const valor = importe(escrito);
  return valor.unidades > 0n && valor.unidades <= importe(cargo.pendiente.monto).unidades;
}

/** Lo elegido de un lado: los renglones con algo escrito, en el orden de la hoja. */
export function renglonesElegidos(
  cargos: readonly CargoDeLaHoja[],
  escritos: ImportesEscritos,
): readonly Readonly<{ cargoId: string; monto: string }>[] {
  return cargos.flatMap((c) => {
    const monto = escritos[c.cargoId] ?? "";
    return monto === "" ? [] : [{ cargoId: c.cargoId, monto }];
  });
}

/** Hay un renglón escrito mal (forma o más que su pendiente): no se puede compensar. */
export function hayRenglonInvalido(
  cargos: readonly CargoDeLaHoja[],
  escritos: ImportesEscritos,
): boolean {
  return cargos.some((c) => {
    const monto = escritos[c.cargoId] ?? "";
    return monto !== "" && !importeDelRenglonEsValido(monto, c);
  });
}

/** La suma de un lado, exacta; los renglones mal escritos no suman. */
export function sumaDeUnLado(
  cargos: readonly CargoDeLaHoja[],
  escritos: ImportesEscritos,
): Importe {
  return cargos.reduce((suma, c) => {
    const monto = escritos[c.cargoId] ?? "";
    return monto !== "" && importeDelRenglonEsValido(monto, c) ? sumar(suma, importe(monto)) : suma;
  }, importeCero(ARS));
}

/**
 * El resultado de un lado, a la vista antes de confirmar: lo pendiente de los documentos listados (saldo actual), lo que se compensa y lo que quedaría. Es una ayuda de lectura: el servidor
 * calcula y valida al compensar. Los renglones mal escritos no suman, así que «Saldo después» nunca queda negativo.
 */
export function resultadoDeUnLado(
  cargos: readonly CargoDeLaHoja[],
  escritos: ImportesEscritos,
): Readonly<{ actual: string; aCompensar: string; despues: string }> {
  const actual = cargos.reduce(
    (suma, c) => sumar(suma, importe(c.pendiente.monto)),
    importeCero(ARS),
  );
  const aCompensar = sumaDeUnLado(cargos, escritos);
  return {
    actual: importeATexto(actual),
    aCompensar: importeATexto(aCompensar),
    despues: importeATexto(restar(actual, aCompensar)),
  };
}

export type EstadoDeLaCompensacion = Readonly<{
  aCobrar: string;
  aPagar: string;
  /** Los dos lados suman lo mismo y es más que cero. */
  igualados: boolean;
  /** Hay algo escrito en los dos lados pero no suman lo mismo (o algo está mal escrito): se avisa. */
  desiguales: boolean;
  sePuede: boolean;
}>;

export function estadoDeLaCompensacion(
  hoja: HojaDeCompensar,
  aCobrar: ImportesEscritos,
  aPagar: ImportesEscritos,
  puede: boolean,
): EstadoDeLaCompensacion {
  const cobrar = sumaDeUnLado(hoja.aCobrar, aCobrar);
  const pagar = sumaDeUnLado(hoja.aPagar, aPagar);
  const invalido =
    hayRenglonInvalido(hoja.aCobrar, aCobrar) || hayRenglonInvalido(hoja.aPagar, aPagar);
  const algo = cobrar.unidades > 0n || pagar.unidades > 0n;
  const iguales = cobrar.unidades === pagar.unidades && cobrar.unidades > 0n;
  const igualados = iguales && !invalido;
  return {
    aCobrar: importeATexto(cobrar),
    aPagar: importeATexto(pagar),
    igualados,
    desiguales: algo && !igualados,
    sePuede: puede && igualados,
  };
}

/** El pedido de compensar (la forma de `entradas-de-compensacion.ts`): el total, la referencia (o `null`) y los renglones de cada lado. La clave la pone el envío. */
export function pedidoDeCompensar(
  hoja: HojaDeCompensar,
  aCobrar: ImportesEscritos,
  aPagar: ImportesEscritos,
  referencia: string,
): Readonly<Record<string, unknown>> {
  return {
    parteId: hoja.parte.id,
    monto: importeATexto(sumaDeUnLado(hoja.aCobrar, aCobrar)),
    referencia: referencia.trim() === "" ? null : referencia.trim(),
    aCobrar: renglonesElegidos(hoja.aCobrar, aCobrar),
    aPagar: renglonesElegidos(hoja.aPagar, aPagar),
  };
}

/** El pedido de anular una compensación: el motivo es obligatorio. La clave la pone el envío. */
export const pedidoDeAnularCompensacion = (
  hoja: HojaDeCompensar,
  compensacionId: string,
  motivo: string,
): Readonly<Record<string, unknown>> => ({
  parteId: hoja.parte.id,
  compensacionId,
  motivo: motivo.trim(),
});
