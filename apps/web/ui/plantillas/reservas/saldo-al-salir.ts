import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { formatearImporte } from "../../patrones/formato-fiscal";
import type { OfertaDeCobro } from "./enlace-a-la-cuenta";
import { rutaDelCobro } from "./rutas-de-reservas";
import type { BotonDeLaHabitacion, SaldoDeLaSalida } from "./vista-de-la-reserva";

/** Lo que confirma quien no puede ver cuentas (la misma marca que espera el servidor). */
const SIN_IMPORTE = "SIN_IMPORTE";

/**
 * Lo que se suma a «Registrar salida» cuando queda un saldo sin cobrar (lo dice el servidor): el aviso, «Cobrar ahora» (o por qué no se puede: DEC-PAN-138) y «Registrar la salida igual». Avisa y
 * deja seguir. `cobroEnElPlan` falso: desde acá no se cobra y se dice.
 */
export function conElSaldoAlSalir(
  botones: readonly BotonDeLaHabitacion[],
  estadia: Readonly<{ id: string }>,
  reservaId: string,
  saldo: Readonly<{ saldo: string | null }> | undefined,
  cobro: OfertaDeCobro | null | undefined,
  cobroEnElPlan: boolean,
  d: DiccionarioResuelto,
): BotonDeLaHabitacion[] {
  if (saldo === undefined) return [...botones];
  const cobrar =
    cobroEnElPlan && cobro?.permitida === true
      ? {
          texto: texto(d, "reservas.salida.cobrar_ahora"),
          href: rutaDelCobro(estadia.id, reservaId),
        }
      : null;
  const motivo = !cobroEnElPlan
    ? texto(d, "reservas.salida.cobro_fuera_del_plan")
    : (cobro?.motivo ?? null);
  const conSaldo: SaldoDeLaSalida = {
    aviso:
      saldo.saldo === null
        ? texto(d, "reservas.salida.queda_saldo_sin_importe")
        : texto(d, "reservas.salida.queda_saldo", { saldo: formatearImporte(saldo.saldo) }),
    confirmar: texto(d, "reservas.salida.registrar_igual"),
    visto: saldo.saldo ?? SIN_IMPORTE,
    cobrar,
    motivo: cobrar === null ? motivo : null,
  };
  return botones.map((b) => (b.accion === "salida" ? { ...b, saldo: conSaldo } : b));
}

/**
 * La línea de lo facturado a cuenta que sigue pendiente (lo dice el servidor), con los textos del folio. Sin el importe (quien no ve cuentas corrientes) dice «El resto está a cuenta» solo si arriba
 * se mostró el saldo del huésped: sin nada arriba, «el resto» no se entendería.
 */
export function conLoACuentaAlSalir(
  botones: readonly BotonDeLaHabitacion[],
  aCuenta: Readonly<{ importe: string | null }> | undefined,
  d: DiccionarioResuelto,
): BotonDeLaHabitacion[] {
  if (aCuenta === undefined) return [...botones];
  return botones.map((b) => {
    if (b.accion !== "salida") return b;
    const clave =
      aCuenta.importe === null && b.saldo !== undefined
        ? "reservas.folio.resto_a_cuenta"
        : "reservas.folio.pendiente_a_cuenta";
    return {
      ...b,
      aCuenta: {
        texto: texto(d, clave),
        importe: aCuenta.importe === null ? null : formatearImporte(aCuenta.importe),
      },
    };
  });
}
