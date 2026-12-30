import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { rutaDeLaCuenta, rutaDelCobro } from "./rutas-de-reservas";

/** «Ver cuenta» en la tarjeta de una habitación: a quien puede ver cuentas; en una cancelada o que no se presentó, solo si su seña está «Pendiente de resolver» (DEC-RES-134) o ya tiene algo retenido o a favor, que se anula desde ahí. Con el huésped en la casa suma el aviso del documento faltante (DEC-RES-118). */
export function enlaceALaCuenta(
  estadia: Readonly<{
    id: string;
    estado: string;
    avisarDocumento?: boolean | undefined;
    senaPendiente?: boolean | undefined;
    senaResuelta?: boolean | undefined;
  }>,
  reservaId: string,
  puedeVer: boolean | undefined,
  d: DiccionarioResuelto,
): Readonly<{ texto: string; href: string; aviso: string | null }> | null {
  const fuera = estadia.estado === "CANCELADA" || estadia.estado === "NO_SHOW";
  const conSena = estadia.senaPendiente === true || estadia.senaResuelta === true;
  if (puedeVer !== true || (fuera && !conSena)) return null;
  return {
    texto: texto(d, "ventas.venta.ver_cuenta"),
    href: rutaDeLaCuenta(estadia.id, reservaId),
    aviso: fuera
      ? estadia.senaPendiente === true
        ? texto(d, "reservas.reserva.sena_pendiente")
        : null
      : estadia.avisarDocumento === true
        ? texto(d, "reservas.cuenta.falta_documento")
        : null,
  };
}

/** Si la persona puede cobrar y, si no, por qué (con el nombre del permiso que falta). */
export type OfertaDeCobro = Readonly<{ permitida: boolean; motivo: string | null }>;

/** «Registrar cobro» en la habitación que tiene cliente y saldo (lo dice el servidor). Sin permiso sale apagado y dice cuál pedir (DEC-PAN-138). */
export function cobroDeLaTarjeta(
  estadia: Readonly<{ id: string; porCobrar?: boolean | undefined }>,
  reservaId: string,
  oferta: OfertaDeCobro | null | undefined,
  d: DiccionarioResuelto,
): Readonly<{ texto: string; href: string | null; motivo: string | null }> | null {
  if (estadia.porCobrar !== true || oferta == null) return null;
  return {
    texto: texto(d, "reservas.reserva.registrar_cobro"),
    href: oferta.permitida ? rutaDelCobro(estadia.id, reservaId) : null,
    motivo: oferta.permitida ? null : oferta.motivo,
  };
}
