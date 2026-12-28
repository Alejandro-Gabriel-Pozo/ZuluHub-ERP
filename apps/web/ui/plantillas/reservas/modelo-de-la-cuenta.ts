import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { fechaParaMostrar } from "../../../../../src/primitivas/tiempo/fecha-para-mostrar";
import { formatearImporte } from "../../patrones/formato-fiscal";
import { rotuloDelTicket } from "../cobrar/textos-de-cobrar";
import { rutaDeLaParte } from "../clientes/modelo-de-directorio";
import { civil } from "./fechas-del-calendario";
import { rutaDeLaReserva } from "./rutas-de-reservas";

/** El modelo de vista de «Cuenta de la estadía»: solo da formato a lo que entrega el servidor; no suma. Qué se puede lo decide el servidor; acá solo se dice por qué hoy no y adónde ir. */
export type CuentaLeida = Readonly<{
  habitacion: string;
  titular: string;
  entrada: string;
  salida: string;
  parteId: string | null;
  delCliente: "SIN_CLIENTE" | "SIN_DOCUMENTO" | null;
  abierta: boolean;
  /** `false` mientras no se registró la entrada. */
  entro: boolean;
  sinPasarTotal: string;
  saldo: string;
  cargos: readonly Readonly<{
    id: string;
    fecha: string;
    concepto: string | null;
    ticket: number | null;
    esConsumo: boolean;
    importe: string;
    anulado: boolean;
  }>[];
  noches: readonly Readonly<{
    renglonId: string;
    noche: string;
    concepto: string;
    importe: string;
    desde: string | null;
  }>[];
  paraPasar: readonly string[];
}>;

export type CuentaArmada = Readonly<{
  titulo: string;
  encabezado: string;
  /** El aviso del cliente y adónde se resuelve; `href` `null` si no se ofrece. */
  aviso: Readonly<{ texto: string; href: string | null }> | null;
  saldo: Readonly<{ rotulo: string; importe: string }>;
  /** Bajo el saldo, lo que falta pasar; `null` si no hay noches sin pasar. */
  sinPasar: string | null;
  cargos: readonly Readonly<{
    id: string;
    titulo: string;
    detalle: string | null;
    importe: string;
  }>[];
  sinCargos: string;
  noches: Readonly<{
    titulo: string;
    filas: readonly Readonly<{
      id: string;
      titulo: string;
      detalle: string | null;
      importe: string;
    }>[];
  }>;
  pasar: string;
  /** Por qué ninguna noche se puede pasar todavía (falta el cliente o la entrada) y adónde se resuelve; `null` si nada lo impide. */
  bloqueo: Readonly<{
    motivo: string;
    acceso: Readonly<{ texto: string; href: string }> | null;
  }> | null;
  volver: string;
}>;

/** Lo que la persona puede hacer para destrabar el pase; `motivo` dice a quién pedírselo. */
export type OfertaParaDestrabar = Readonly<{ permitida: boolean; motivo: string | null }>;
export type OfertasDeLaCuenta = Readonly<{
  vincular: OfertaParaDestrabar;
  entrada: OfertaParaDestrabar;
}>;
const NADA: OfertaParaDestrabar = { permitida: false, motivo: null };

const fecha = (d: string): string => fechaParaMostrar(civil(d));

export function armarLaCuenta(
  cuenta: CuentaLeida,
  reservaId: string,
  ofertas: OfertasDeLaCuenta = { vincular: NADA, entrada: NADA },
  d: DiccionarioResuelto = {},
): CuentaArmada {
  const volver = rutaDeLaReserva(reservaId);
  const bloqueo = bloqueoDelPase(cuenta, ofertas, volver, d);
  return {
    titulo: texto(d, "reservas.cuenta.titulo"),
    encabezado: [
      `${texto(d, "reservas.bloqueos.habitacion")} ${cuenta.habitacion}`,
      cuenta.titular,
      `${texto(d, "stock.accion.entrada")} ${fecha(cuenta.entrada)}`,
      `${texto(d, "stock.accion.salida")} ${fecha(cuenta.salida)}`,
    ].join(" · "),
    aviso: avisoDelCliente(cuenta, ofertas, volver, d),
    saldo: {
      rotulo: texto(d, "cuenta_corriente.lista.saldo"),
      importe: formatearImporte(cuenta.saldo),
    },
    sinPasar:
      cuenta.noches.length === 0
        ? null
        : texto(d, "reservas.cuenta.sin_pasar_total", {
            importe: formatearImporte(cuenta.sinPasarTotal),
          }),
    cargos: cuenta.cargos.map((c) => ({
      id: c.id,
      titulo: `${fecha(c.fecha)} · ${
        c.esConsumo
          ? c.ticket === null
            ? texto(d, "ventas.anulaciones.ticket")
            : rotuloDelTicket(c.ticket)
          : (c.concepto ?? "")
      }`,
      detalle: c.anulado ? texto(d, "ventas.ticket.anulado") : null,
      importe: formatearImporte(c.importe),
    })),
    sinCargos: texto(d, "reservas.cuenta.sin_cargos"),
    noches: {
      titulo: texto(d, "reservas.cuenta.noches_sin_pasar"),
      filas: cuenta.noches.map((n) => ({
        id: n.renglonId,
        titulo: `${fecha(n.noche)} · ${n.concepto}`,
        detalle:
          n.desde === null || !cuenta.entro
            ? null
            : texto(d, "reservas.cuenta.se_puede_desde", { fecha: fecha(n.desde) }),
        importe: formatearImporte(n.importe),
      })),
    },
    pasar: texto(d, "reservas.cuenta.pasar"),
    bloqueo,
    volver,
  };
}

const sinClienteNiCuenta = (cuenta: CuentaLeida): boolean =>
  cuenta.delCliente === "SIN_CLIENTE" && !cuenta.abierta;

/** Una sola traba por vez: primero el cliente (la cuenta tiene que ser de alguien), después la entrada. Sin permiso para resolverla, dice a quién pedirlo (DEC-RES-116 y 117). */
function bloqueoDelPase(
  cuenta: CuentaLeida,
  ofertas: OfertasDeLaCuenta,
  reserva: string,
  d: DiccionarioResuelto,
): CuentaArmada["bloqueo"] {
  if (cuenta.noches.length === 0) return null;
  const falta = sinClienteNiCuenta(cuenta) ? "cliente" : cuenta.entro ? null : "entrada";
  if (falta === null) return null;
  const oferta = falta === "cliente" ? ofertas.vincular : ofertas.entrada;
  if (!oferta.permitida) {
    return { motivo: oferta.motivo ?? texto(d, "motivo.sin_permiso"), acceso: null };
  }
  return falta === "cliente"
    ? {
        motivo: texto(d, "reservas.cuenta.primero_cliente"),
        acceso: { texto: texto(d, "reservas.reserva.vincular_cliente"), href: reserva },
      }
    : {
        motivo: texto(d, "reservas.cuenta.primero_entrada"),
        acceso: { texto: texto(d, "reservas.reserva.ver_reserva"), href: reserva },
      };
}

/** Sin documento se avisa y se sigue. Sin cliente y sin noches que pasar, el acceso a vincularlo (con noches, lo dice la traba del pase). */
function avisoDelCliente(
  cuenta: CuentaLeida,
  ofertas: OfertasDeLaCuenta,
  reserva: string,
  d: DiccionarioResuelto,
): CuentaArmada["aviso"] {
  if (sinClienteNiCuenta(cuenta)) {
    return cuenta.noches.length === 0 && ofertas.vincular.permitida
      ? { texto: texto(d, "reservas.reserva.vincular_cliente"), href: reserva }
      : null;
  }
  if (cuenta.delCliente !== "SIN_DOCUMENTO") return null;
  return {
    texto: texto(d, "reservas.cuenta.falta_documento"),
    href: cuenta.parteId === null ? null : rutaDeLaParte(cuenta.parteId),
  };
}
