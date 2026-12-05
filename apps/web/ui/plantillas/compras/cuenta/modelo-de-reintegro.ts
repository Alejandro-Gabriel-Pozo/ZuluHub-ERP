import { MEDIOS_PARA_ELEGIR, type MedioDePago } from "../pago/modelo-de-pago";
import { esPositivo } from "./modelo-de-cuenta";
import { formatearFecha, formatearImporte } from "../../../patrones/formato-fiscal";

/**
 * El modelo de «Recuperar saldo a favor» (Compras CP-4a): el proveedor devolvió plata de un saldo a favor suyo. Puro: sin React ni servidor. La persona elige UN saldo a favor de los que ofrece la lectura del servidor (el más antiguo
 * viene elegido), UN medio que no pasa por caja (nunca efectivo: eso espera a Caja, CP-4b), el importe, la fecha y el motivo. El modelo NO decide nada del negocio: solo dice si el formulario está completo para habilitar el botón; el
 * servidor vuelve a validar que el saldo sea reintegrable, que alcance lo que se pide, el medio, la fecha, el permiso y el alcance, y devuelve el genérico si no. Lo que viaja en el campo del saldo (`tipo:id:orden`) se escribe y se
 * lee ACÁ, en un solo lugar (el servidor de la pantalla importa `creditoDelValor`). Chequeo: `test/web/modelo-de-reintegro.test.ts`.
 */

export type TipoDeCreditoParaElegir = "PAGO_A_CUENTA" | "NOTA_DE_CREDITO";

/** Un saldo a favor que se puede reintegrar, como lo entrega el servidor (importes como texto decimal en pesos, fecha civil `AAAA-MM-DD`). */
export type CreditoParaElegir = Readonly<{
  tipo: TipoDeCreditoParaElegir;
  id: string;
  orden: number;
  fecha: string;
  importe: string;
  abierto: string;
}>;

/** Los medios que se ofrecen: todos los de un pago menos el efectivo. */
export const MEDIOS_DEL_REINTEGRO: readonly Exclude<MedioDePago, "EFECTIVO">[] =
  MEDIOS_PARA_ELEGIR.filter((m): m is Exclude<MedioDePago, "EFECTIVO"> => m !== "EFECTIVO");

export const esUnMedioDelReintegro = (valor: string): boolean =>
  (MEDIOS_DEL_REINTEGRO as readonly string[]).includes(valor);

const FORMA_DEL_VALOR =
  /^(PAGO_A_CUENTA|NOTA_DE_CREDITO):([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}):([1-9]\d{0,3})$/;

/** Lo que viaja en el campo del saldo elegido. */
export const valorDelCredito = (c: Pick<CreditoParaElegir, "tipo" | "id" | "orden">): string =>
  `${c.tipo}:${c.id}:${String(c.orden)}`;

/** Lo que dice un campo del saldo elegido; `null` si no tiene la forma (lista de permitidos: nunca se adivina). */
export function creditoDelValor(
  valor: string,
): Readonly<{ tipo: TipoDeCreditoParaElegir; id: string; orden: number }> | null {
  const m = FORMA_DEL_VALOR.exec(valor);
  if (m === null) return null;
  const tipo = m[1] === "NOTA_DE_CREDITO" ? "NOTA_DE_CREDITO" : "PAGO_A_CUENTA";
  return { tipo, id: m[2] ?? "", orden: Number(m[3]) };
}

/** Las opciones del selector: cada saldo con su fecha y lo que le queda abierto, en el orden que da el servidor (el más antiguo primero). No suma ningún texto. */
export function opcionesDeCredito(
  creditos: readonly CreditoParaElegir[],
): readonly Readonly<{ valor: string; etiqueta: string }>[] {
  return creditos.map((c) => ({
    valor: valorDelCredito(c),
    etiqueta: `${formatearFecha(c.fecha)} · ${formatearImporte(c.abierto)}`,
  }));
}

export type ReintegroEscrito = Readonly<{
  credito: string;
  medio: string;
  importe: string;
  fecha: string;
  motivo: string;
}>;

/**
 * El reintegro se puede enviar: un saldo de los que se ofrecen, un medio de la lista (sin efectivo), un importe mayor que cero, una fecha escrita y un motivo con algo escrito. Es solo para habilitar el botón: el servidor lo vuelve a
 * comprobar todo (que el saldo sea reintegrable y alcance, el tope, la fecha no futura, el largo del motivo, el permiso y el alcance).
 */
export function reintegroListo(
  r: ReintegroEscrito,
  creditos: readonly CreditoParaElegir[],
): boolean {
  return (
    creditos.some((c) => valorDelCredito(c) === r.credito) &&
    esUnMedioDelReintegro(r.medio) &&
    esPositivo(r.importe) &&
    /^\d{4}-\d{2}-\d{2}$/.test(r.fecha) &&
    r.motivo.trim() !== ""
  );
}
