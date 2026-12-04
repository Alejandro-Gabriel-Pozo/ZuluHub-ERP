import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { leerImputaciones } from "./gasto";
import { huellaDeComando } from "./huella";
import { motivoDeAnulacionDesdeTexto } from "./registrar-compra";
import { repartoDelGasto, type ImputacionPedida } from "./reparto-del-gasto";

/**
 * Lo puro del AJUSTE DE IMPUTACIÓN de un gasto (Compras, tramo GS-3; diseño §5.4; decisión del dueño del 04/12/2026): leer lo que manda la pantalla como lista de PERMITIDOS y la huella del pedido. El reparto nuevo
 * es una imputación como la de un gasto (porcentajes de 0,01 a 100,00 que suman EXACTO 100,00, sin repetir sucursal): una regla, un lugar (`leerImputaciones` y `repartoDelGasto`). El motivo es obligatorio y es el
 * mismo texto de una línea que el de una anulación (`motivoDeAnulacionDesdeTexto`). `sobreAjuste` es el número del ajuste cuya imputación vio quien ajusta (0 = la original): si ya hubo otro después, el servidor lo
 * rechaza (`IMPUTACION_CAMBIO`) en vez de pisarlo en silencio. Sin reloj ni azar.
 */
export type AjustePedido = Readonly<{
  imputaciones: readonly ImputacionPedida[];
  motivo: string;
  sobreAjuste: number;
}>;

export type ErrorDeAjuste = "MOTIVO_REQUERIDO" | "IMPUTACION_INVALIDA";

const comoRegistro = (valor: unknown): Record<string, unknown> =>
  typeof valor === "object" && valor !== null && !Array.isArray(valor)
    ? (valor as Record<string, unknown>)
    : {};

export function leerAjuste(valor: unknown): Resultado<AjustePedido, ErrorDeAjuste> {
  const a = comoRegistro(valor);
  const motivo = motivoDeAnulacionDesdeTexto(a["motivo"]);
  if (!motivo.ok) return motivo;
  const imputaciones = leerImputaciones(a["imputaciones"]);
  if (imputaciones === null || !repartoDelGasto([], imputaciones).ok) {
    return err("IMPUTACION_INVALIDA");
  }
  const sobre = a["sobreAjuste"];
  if (typeof sobre !== "number" || !Number.isSafeInteger(sobre) || sobre < 0) {
    return err("IMPUTACION_INVALIDA");
  }
  return ok({ imputaciones, motivo: motivo.valor, sobreAjuste: sobre });
}

/** El reparto normalizado a dos decimales y en el orden fijo (sucursales por id, «sin sucursal» al final): lo que se guarda, se compara y se pone en la huella. */
export function repartoNormalizado(
  imputaciones: readonly ImputacionPedida[],
): readonly ImputacionPedida[] {
  const partes = repartoDelGasto([], imputaciones);
  if (!partes.ok) throw new RangeError("la imputación ya se había validado al leer el pedido");
  return partes.valor.map((p) => ({ sucursalId: p.sucursalId, porcentaje: p.porcentaje }));
}

/** ¿Es el mismo reparto (mismas sucursales con los mismos porcentajes, ya normalizados a dos decimales: `repartoNormalizado` y lo guardado)? El orden de las filas no cuenta. */
export function mismoReparto(
  a: readonly Readonly<{ sucursalId: string | null; porcentaje: string }>[],
  b: readonly Readonly<{ sucursalId: string | null; porcentaje: string }>[],
): boolean {
  const clave = (r: Readonly<{ sucursalId: string | null; porcentaje: string }>) =>
    `${r.sucursalId ?? "~"}|${r.porcentaje}`;
  const x = a.map(clave).sort();
  const y = b.map(clave).sort();
  return x.length === y.length && x.every((v, i) => v === y[i]);
}

/** La huella del pedido: el gasto, el reparto nuevo normalizado, el motivo y el ajuste que se vio (otro contenido con la misma clave es `CLAVE_REUTILIZADA`). */
export function huellaDelAjuste(comprobanteId: string, ajuste: AjustePedido): string {
  return huellaDeComando(
    "ajustar_imputacion_de_gasto",
    [
      comprobanteId,
      ajuste.motivo,
      ajuste.sobreAjuste,
      JSON.stringify(
        repartoNormalizado(ajuste.imputaciones).map((i) => [i.sucursalId, i.porcentaje]),
      ),
    ],
    [],
  );
}
