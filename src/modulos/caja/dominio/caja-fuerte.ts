import {
  importeATexto,
  restar,
  type Importe,
  type ImporteJson,
} from "../../../primitivas/dinero/importe";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ClaseDeCajaFuerte } from "../estados";
import { huellaDeCampos } from "./huella";
import { importeDeEntrada, negarImporte, sumarImportes, type ErrorDeImporte } from "./importes";
import { motivoObligatorio } from "./texto";

/**
 * La CAJA FUERTE (E1a; DEC-CAJ-127 y DEC-CAJ-129; dueño, 22/12/2026, «pasemos la caja fuerte a la app»): un libro de solo inserción cuyo saldo es la suma de sus movimientos, que nunca queda negativo. Acá viven las reglas
 * puras (signo de cada clase, el piso de cero y el conteo); el par con la caja lo arma el caso de uso y la base lo repite (0220). Sin reloj ni base: todo lo que necesita entra como dato. Dinero en centavos (`Importe`).
 */
export type SentidoDeTraspaso = "A_LA_FUERTE" | "A_LA_CAJA";

export type ErrorDeCajaFuerte =
  | ErrorDeImporte
  | "MOTIVO_INVALIDO"
  | "SENTIDO_INVALIDO"
  | "CAJA_FUERTE_SIN_SALDO_SUFICIENTE"
  | "CAJA_FUERTE_SALDO_CAMBIO";

/** El saldo del libro: la suma exacta de sus importes con signo. */
export function saldoDeCajaFuerte(importes: readonly Importe[]): Importe {
  return sumarImportes(importes);
}

/** El saldo inicial: cero o más (una fuerte puede arrancar vacía). */
export function decidirSaldoInicial(importe: ImporteJson): Resultado<Importe, ErrorDeImporte> {
  return importeDeEntrada(importe, "NO_NEGATIVO");
}

export type TraspasoArmado = Readonly<{
  clase: "DESDE_LA_CAJA" | "HACIA_LA_CAJA";
  /** El importe de la fila del libro, con signo: entra a la fuerte (+) o sale (−). La pata de caja lleva el opuesto. */
  importeDeLaFuerte: Importe;
  /** El importe pedido, en positivo: lo que lleva la pata de caja. */
  importe: Importe;
  motivo: string;
}>;

/** Un traspaso: importe positivo, motivo, y sacar de la fuerte no puede dejar su saldo por debajo de cero. */
export function decidirTraspaso(
  pedido: Readonly<{ sentido: SentidoDeTraspaso; importe: ImporteJson; motivo: string }>,
  saldo: Importe,
): Resultado<TraspasoArmado, ErrorDeCajaFuerte> {
  // Viene de afuera: solo los dos sentidos declarados (otro valor no se toma como «a la caja»).
  if (pedido.sentido !== "A_LA_FUERTE" && pedido.sentido !== "A_LA_CAJA") {
    return err("SENTIDO_INVALIDO");
  }
  const importe = importeDeEntrada(pedido.importe, "POSITIVO");
  if (!importe.ok) return importe;
  const motivo = motivoObligatorio(pedido.motivo);
  if (!motivo.ok) return motivo;
  const aLaFuerte = pedido.sentido === "A_LA_FUERTE";
  if (!aLaFuerte && restar(saldo, importe.valor).unidades < 0n) {
    return err("CAJA_FUERTE_SIN_SALDO_SUFICIENTE");
  }
  return ok({
    clase: aLaFuerte ? "DESDE_LA_CAJA" : "HACIA_LA_CAJA",
    importeDeLaFuerte: aLaFuerte ? importe.valor : negarImporte(importe.valor),
    importe: importe.valor,
    motivo: motivo.valor,
  });
}

export type ConteoArmado = Readonly<{
  contado: Importe;
  /** contado − saldo del sistema: cero si coincide. Con esto se asienta el ajuste. */
  diferencia: Importe;
  motivo: string;
}>;

/**
 * El conteo de la fuerte (dueño, 22/12/2026, «si conteo de caja fuerte tambien se hace»): lo contado contra el saldo del sistema. Si el saldo que la pantalla mostró ya no es el de ahora, no se asienta nada
 * (`CAJA_FUERTE_SALDO_CAMBIO`: hay que volver a contar, porque quien contó pudo hacerlo antes o después del otro movimiento). Con diferencia el motivo es obligatorio; el motivo guardado SIEMPRE lleva lo contado y el
 * saldo del sistema, así que lo contado no se pierde.
 */
export function decidirConteo(
  pedido: Readonly<{ contado: ImporteJson; saldoVisto: ImporteJson; motivo: string | null }>,
  saldo: Importe,
): Resultado<ConteoArmado, ErrorDeCajaFuerte> {
  const contado = importeDeEntrada(pedido.contado, "NO_NEGATIVO");
  if (!contado.ok) return contado;
  const visto = importeDeEntrada(pedido.saldoVisto, "NO_NEGATIVO");
  if (!visto.ok) return visto;
  if (visto.valor.unidades !== saldo.unidades) return err("CAJA_FUERTE_SALDO_CAMBIO");
  const diferencia = restar(contado.valor, saldo);
  const sinMotivo = pedido.motivo === null || pedido.motivo.trim() === "";
  if (sinMotivo && diferencia.unidades !== 0n) return err("MOTIVO_INVALIDO");
  const detalle = `Conteo: contado ${importeATexto(contado.valor)}, sistema ${importeATexto(saldo)}`;
  const motivo = motivoObligatorio(sinMotivo ? detalle : `${pedido.motivo}. ${detalle}`);
  if (!motivo.ok) return motivo;
  return ok({ contado: contado.valor, diferencia, motivo: motivo.valor });
}

export type MovimientoDeFuerteParaAnular = Readonly<{
  clase: ClaseDeCajaFuerte;
  importe: Importe;
  /** ¿Ya tiene su anulación? */
  anulado: boolean;
}>;

export type ErrorDeAnularTraspaso =
  | "MOTIVO_INVALIDO"
  | "MOVIMIENTO_NO_ANULABLE"
  | "MOVIMIENTO_YA_ANULADO"
  | "CAJA_FUERTE_SIN_SALDO_SUFICIENTE";

export type AnulacionArmada = Readonly<{
  /** El importe de la fila de anulación: el opuesto del original. */
  importe: Importe;
  motivo: string;
}>;

/** Solo un traspaso se anula (el saldo inicial y un conteo se corrigen contando otra vez), una sola vez, y sin dejar la fuerte en negativo. */
export function decidirAnulacionDeTraspaso(
  original: MovimientoDeFuerteParaAnular,
  motivoPedido: string,
  saldo: Importe,
): Resultado<AnulacionArmada, ErrorDeAnularTraspaso> {
  const motivo = motivoObligatorio(motivoPedido);
  if (!motivo.ok) return motivo;
  if (original.clase !== "DESDE_LA_CAJA" && original.clase !== "HACIA_LA_CAJA") {
    return err("MOVIMIENTO_NO_ANULABLE");
  }
  if (original.anulado) return err("MOVIMIENTO_YA_ANULADO");
  const importe = negarImporte(original.importe);
  if (restar(saldo, original.importe).unidades < 0n) return err("CAJA_FUERTE_SIN_SALDO_SUFICIENTE");
  return ok({ importe, motivo: motivo.valor });
}

export const huellaDeSaldoInicial = (
  cajaFuerteId: string,
  importe: Importe,
  motivo: string,
): string =>
  huellaDeCampos(["caja.fuerte.saldo_inicial", cajaFuerteId, importeATexto(importe), motivo]);

export const huellaDeTraspaso = (
  datos: Readonly<{
    cajaFuerteId: string;
    cajaId: string;
    sentido: SentidoDeTraspaso;
    importe: Importe;
    motivo: string;
  }>,
): string =>
  huellaDeCampos([
    "caja.fuerte.traspaso",
    datos.cajaFuerteId,
    datos.cajaId,
    datos.sentido,
    importeATexto(datos.importe),
    datos.motivo,
  ]);

export const huellaDeConteo = (
  cajaFuerteId: string,
  contado: Importe,
  saldoVisto: Importe,
  motivo: string | null,
): string =>
  huellaDeCampos([
    "caja.fuerte.conteo",
    cajaFuerteId,
    importeATexto(contado),
    importeATexto(saldoVisto),
    motivo,
  ]);

export const huellaDeAnulacionDeTraspaso = (movimientoId: string, motivo: string): string =>
  huellaDeCampos(["caja.fuerte.anulacion", movimientoId, motivo]);
