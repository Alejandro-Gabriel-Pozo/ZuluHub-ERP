import { MEDIOS_PARA_ELEGIR, type MedioDePago } from "../pago/modelo-de-pago";
import { esPositivo } from "./modelo-de-cuenta";
import { formatearFecha, formatearImporte } from "../../../patrones/formato-fiscal";

/**
 * El modelo de «Recuperar saldo a favor» (Compras CP-4a y CP-4b): el proveedor devolvió plata de un saldo a favor suyo. Puro: sin React ni servidor. La persona elige UN saldo a favor de los que ofrece la lectura del servidor (el más antiguo
 * viene elegido), UN medio, el importe, la fecha y el motivo; con efectivo, además, la caja abierta a la que entra la plata (el efectivo solo se ofrece si hay alguna caja abierta). El modelo NO decide nada del negocio: solo dice si el formulario está completo para habilitar el botón; el
 * servidor vuelve a validar que el saldo sea reintegrable, que alcance lo que se pide, el medio, la fecha, el permiso y el alcance, y devuelve el genérico si no. Lo que viaja en el campo del saldo (`tipo:id:orden`) se escribe y se
 * lee ACÁ, en un solo lugar (el servidor de la pantalla importa `creditoDelValor`). Chequeo: `test/web/modelo-de-reintegro.test.ts`.
 */

export type TipoDeCreditoParaElegir = "PAGO_A_CUENTA" | "NOTA_DE_CREDITO" | "AJUSTE_DE_SALDO";

/** Un saldo a favor que se puede reintegrar, como lo entrega el servidor (importes como texto decimal en pesos, fecha civil `AAAA-MM-DD`). */
export type CreditoParaElegir = Readonly<{
  tipo: TipoDeCreditoParaElegir;
  id: string;
  orden: number;
  fecha: string;
  importe: string;
  abierto: string;
}>;

/** Los medios de un reintegro: los mismos que los de un pago. */
export const MEDIOS_DEL_REINTEGRO: readonly MedioDePago[] = MEDIOS_PARA_ELEGIR;

/** Una caja abierta a la que puede entrar el efectivo, como la entrega el servidor (la misma lectura que ofrece el pago a cuenta). */
export type CajaParaElegir = Readonly<{ cajaId: string; nombre: string }>;

/** Los medios que se ofrecen: el efectivo solo si hay alguna caja abierta adonde entre la plata (sin caja, los demás medios siguen funcionando). */
export const mediosOfrecidos = (cajas: readonly CajaParaElegir[]): readonly MedioDePago[] =>
  MEDIOS_DEL_REINTEGRO.filter((m) => m !== "EFECTIVO" || cajas.length > 0);

const FORMA_DEL_VALOR =
  /^(PAGO_A_CUENTA|NOTA_DE_CREDITO|AJUSTE_DE_SALDO):([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}):([1-9]\d{0,3})$/;

/** Lo que viaja en el campo del saldo elegido. */
export const valorDelCredito = (c: Pick<CreditoParaElegir, "tipo" | "id" | "orden">): string =>
  `${c.tipo}:${c.id}:${String(c.orden)}`;

/** Lo que dice un campo del saldo elegido; `null` si no tiene la forma (lista de permitidos: nunca se adivina). */
export function creditoDelValor(
  valor: string,
): Readonly<{ tipo: TipoDeCreditoParaElegir; id: string; orden: number }> | null {
  const m = FORMA_DEL_VALOR.exec(valor);
  if (m === null) return null;
  const tipo = m[1] as TipoDeCreditoParaElegir;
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
  /** La caja elegida (solo con efectivo; vacía si no se eligió). */
  caja: string;
  importe: string;
  fecha: string;
  motivo: string;
}>;

/**
 * El reintegro se puede enviar: un saldo de los que se ofrecen, un medio que se ofrece (el efectivo, solo si hay cajas abiertas y con una de ellas elegida), un importe mayor que cero, una fecha escrita y un motivo con algo escrito. Es solo
 * para habilitar el botón: el servidor lo vuelve a comprobar todo (que el saldo sea reintegrable y alcance, el tope, la fecha no futura, el largo del motivo, el permiso y el alcance).
 */
export function reintegroListo(
  r: ReintegroEscrito,
  creditos: readonly CreditoParaElegir[],
  cajas: readonly CajaParaElegir[],
): boolean {
  return (
    creditos.some((c) => valorDelCredito(c) === r.credito) &&
    (mediosOfrecidos(cajas) as readonly string[]).includes(r.medio) &&
    (r.medio !== "EFECTIVO" || cajas.some((c) => c.cajaId === r.caja)) &&
    esPositivo(r.importe) &&
    /^\d{4}-\d{2}-\d{2}$/.test(r.fecha) &&
    r.motivo.trim() !== ""
  );
}
