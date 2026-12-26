import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { rutaDeLaCuenta } from "./rutas-de-reservas";

/** «Ver cuenta» en la tarjeta de una habitación: a quien puede ver cuentas, y no en una cancelada ni en la que no se presentó. */
export function enlaceALaCuenta(
  estadia: Readonly<{ id: string; estado: string }>,
  reservaId: string,
  puedeVer: boolean | undefined,
  d: DiccionarioResuelto,
): Readonly<{ texto: string; href: string }> | null {
  if (puedeVer !== true || estadia.estado === "CANCELADA" || estadia.estado === "NO_SHOW") {
    return null;
  }
  return {
    texto: texto(d, "ventas.venta.ver_cuenta"),
    href: rutaDeLaCuenta(estadia.id, reservaId),
  };
}
