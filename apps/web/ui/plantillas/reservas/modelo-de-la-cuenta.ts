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

/** El modelo de vista de «Cuenta de la estadía»: solo da formato a lo que entrega el servidor; no suma ni decide qué se puede. */
export type CuentaLeida = Readonly<{
  habitacion: string;
  titular: string;
  entrada: string;
  salida: string;
  parteId: string | null;
  delCliente: "SIN_CLIENTE" | "SIN_DOCUMENTO" | null;
  abierta: boolean;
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
  cargos: readonly Readonly<{
    id: string;
    titulo: string;
    detalle: string;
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
  volver: Readonly<{ texto: string; href: string }>;
}>;

const fecha = (d: string): string => fechaParaMostrar(civil(d));

export function armarLaCuenta(
  cuenta: CuentaLeida,
  reservaId: string,
  d: DiccionarioResuelto = {},
): CuentaArmada {
  const volver = rutaDeLaReserva(reservaId);
  return {
    titulo: texto(d, "reservas.cuenta.titulo"),
    encabezado: [
      `${texto(d, "reservas.bloqueos.habitacion")} ${cuenta.habitacion}`,
      cuenta.titular,
      `${texto(d, "stock.accion.entrada")} ${fecha(cuenta.entrada)}`,
      `${texto(d, "stock.accion.salida")} ${fecha(cuenta.salida)}`,
    ].join(" · "),
    aviso: avisoDelCliente(cuenta, volver, d),
    saldo: {
      rotulo: texto(d, "cuenta_corriente.lista.saldo"),
      importe: formatearImporte(cuenta.saldo),
    },
    cargos: cuenta.cargos.map((c) => ({
      id: c.id,
      titulo: c.esConsumo
        ? c.ticket === null
          ? texto(d, "ventas.anulaciones.ticket")
          : rotuloDelTicket(c.ticket)
        : (c.concepto ?? ""),
      detalle: [fecha(c.fecha), ...(c.anulado ? [texto(d, "ventas.ticket.anulado")] : [])].join(
        " · ",
      ),
      importe: formatearImporte(c.importe),
    })),
    sinCargos: texto(d, "reservas.cuenta.sin_cargos"),
    noches: {
      titulo: texto(d, "reservas.cuenta.noches_sin_pasar"),
      filas: cuenta.noches.map((n) => ({
        id: n.renglonId,
        titulo: `${fecha(n.noche)} · ${n.concepto}`,
        detalle:
          n.desde === null
            ? null
            : texto(d, "reservas.cuenta.se_puede_desde", { fecha: fecha(n.desde) }),
        importe: formatearImporte(n.importe),
      })),
    },
    pasar: texto(d, "reservas.cuenta.pasar"),
    volver: { texto: texto(d, "ventas.ticket.volver"), href: volver },
  };
}

/** Sin cliente no hay a quién abrirle la cuenta (se vincula desde la reserva); sin documento se avisa y se sigue. */
function avisoDelCliente(
  cuenta: CuentaLeida,
  volver: string,
  d: DiccionarioResuelto,
): CuentaArmada["aviso"] {
  if (cuenta.delCliente === "SIN_CLIENTE" && !cuenta.abierta) {
    return { texto: texto(d, "reservas.reserva.vincular_cliente"), href: volver };
  }
  if (cuenta.delCliente !== "SIN_DOCUMENTO") return null;
  return {
    texto: texto(d, "reservas.cuenta.falta_documento"),
    href: cuenta.parteId === null ? null : rutaDeLaParte(cuenta.parteId),
  };
}
