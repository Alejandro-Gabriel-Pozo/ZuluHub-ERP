import {
  importeATexto,
  importeDesdeTexto,
  restar,
} from "../../../../../src/primitivas/dinero/importe";
import { ARS } from "../../../../../src/primitivas/dinero/moneda";
import { formatearFecha, formatearImporte } from "../../patrones/formato-fiscal";
import {
  datosParaEnviar,
  estadoDelCobro,
  filasQueEntranEnCaja,
  medioInicial,
  nombreDelMedio,
  pagoNuevo,
  type MedioParaCobrar,
  type OpcionesParaCobrar,
  type PagoEnEdicion,
} from "../cobrar/modelo-de-cobro";
import { nombreDelRenglon, type CargoDeLaHoja } from "./modelo-de-compensar";
import { opcionDeCaja, valorDelTicket } from "./textos-de-cobrar-a-cuenta";
import type { TextosDeCobrarDeuda } from "./textos-de-cobrar-deuda";
import type { CajaParaElegir } from "./modelo-de-cobranza-a-cuenta";

/**
 * El modelo de vista de «Cobrar deuda» (DEC-CCL-030 y 031): qué deudas van marcadas, cuánto entra en la caja, el vuelto y qué pedido sale. Puro: sin React ni servidor. El reparto NO se calcula acá
 * (lo hace el servidor) y ningún importe se suma con `number`. El cliente puede pagar una parte; de más solo en efectivo, y la diferencia es vuelto (la cuenta del mostrador, `calcularVuelto`).
 */
type Importe = Readonly<{ moneda: string; monto: string }>;

export type DeudaDeLaPantalla = Readonly<{
  cargoId: string;
  documento: CargoDeLaHoja["documento"];
  fecha: string;
  falta: Importe;
  ticketId: string | null;
}>;

export type HojaDeCobrarDeuda = Readonly<{
  cliente: Readonly<{ id: string; nombre: string | null }>;
  total: Importe;
  deudas: readonly DeudaDeLaPantalla[];
  hayDeudaEnOtraSucursal: boolean;
  tieneSaldoAFavor: boolean;
  /** El saldo a favor está en una sucursal que ve quien cobra: es el que se puede aplicar desde acá. */
  tieneSaldoAFavorAplicable: boolean;
  sucursal: string | null;
  cajas: readonly Readonly<{
    cajaId: string;
    nombre: string;
    estado: "SIN_SESION" | "ABIERTA" | "EN_CIERRE";
    fechaDeNegocio: string | null;
    jornadaVencida: boolean;
  }>[];
  jornadaActual: Readonly<{ estado: "ABIERTA" | "EN_AUDITORIA" | "CERRADA" }>;
  opciones: OpcionesParaCobrar | null;
}>;

/** Las cajas donde se puede cobrar: sesión abierta HOY con la jornada abierta. Sin una que cumpla todo, ninguna (el servidor rechazaría igual). */
export function cajasDeLaDeuda(hoja: HojaDeCobrarDeuda): readonly CajaParaElegir[] {
  if (hoja.jornadaActual.estado !== "ABIERTA") return [];
  return hoja.cajas.flatMap((c) =>
    c.estado === "ABIERTA" && !c.jornadaVencida && c.fechaDeNegocio !== null
      ? [
          {
            cajaId: c.cajaId,
            etiqueta: opcionDeCaja(c.nombre, hoja.sucursal ?? ""),
            fechaDeNegocio: c.fechaDeNegocio,
          },
        ]
      : [],
  );
}

/** Lo que arranca marcado: la deuda del ticket por el que se llegó o, si no, la más antigua (la primera de la lista). */
export function marcadasAlAbrir(
  hoja: HojaDeCobrarDeuda,
  ticketId: string | undefined,
): readonly string[] {
  const pedida = hoja.deudas.find((d) => d.ticketId !== null && d.ticketId === ticketId);
  const elegida = pedida ?? hoja.deudas[0];
  return elegida === undefined ? [] : [elegida.cargoId];
}

export function pagoInicialDeLaDeuda(hoja: HojaDeCobrarDeuda, clave: string): PagoEnEdicion | null {
  const medio = hoja.opciones === null ? null : medioInicial(hoja.opciones.medios);
  return medio === null ? null : pagoNuevo(clave, medio.id, "");
}

/** El nombre de una deuda: el ticket o la factura con su fecha; sin documento (un ajuste), la fecha. */
export function nombreDeLaDeuda(deuda: DeudaDeLaPantalla, textos: TextosDeCobrarDeuda): string {
  return nombreDelRenglon(
    {
      cargoId: deuda.cargoId,
      fechaDeNegocio: deuda.fecha,
      venceEl: null,
      vencida: false,
      pendiente: deuda.falta,
      documento: deuda.documento,
    },
    { salon: textos.salon, mostrador: textos.mostrador, factura: textos.factura, valorDelTicket },
  );
}

export type CuentaDeLaDeuda = Readonly<{
  /** Las filas tal como las marca la hoja de cobro (importe o datos mal escritos). */
  filas: ReturnType<typeof estadoDelCobro>["filas"];
  /** Lo que entra en la caja; `null` mientras falte un importe válido. */
  seCobra: string | null;
  /** Lo que se devuelve; `null` si no hay vuelto. */
  vuelto: string | null;
  /** Lo que entrega pasa de lo que debe y no se resuelve con vuelto. */
  superaLaDeuda: boolean;
  /** Las filas que viajan, con su neto. */
  entran: readonly Readonly<{ pago: PagoEnEdicion; medio: MedioParaCobrar; monto: string }>[];
}>;

export function cuentaDeLaDeuda(
  hoja: HojaDeCobrarDeuda,
  pagos: readonly PagoEnEdicion[],
): CuentaDeLaDeuda {
  const medios: readonly MedioParaCobrar[] = hoja.opciones?.medios ?? [];
  const estado = estadoDelCobro(hoja.total, pagos, medios);
  const sinDatosMalos = estado.filas.every((f) => Object.keys(f.erroresDeDatos).length === 0);
  const v = estado.vuelto;
  const vacia = {
    filas: estado.filas,
    seCobra: null,
    vuelto: null,
    superaLaDeuda: false,
    entran: [],
  };
  if (v === null || !sinDatosMalos) return vacia;
  const cero = (monto: string) => importeDesdeTexto(ARS, monto).unidades === 0n;
  if (!cero(v.sobra)) return { ...vacia, superaLaDeuda: true };
  const entran = filasQueEntranEnCaja(pagos, medios, v);
  if (entran === null || entran.length === 0) return vacia;
  const seCobra = importeATexto(
    restar(importeDesdeTexto(ARS, hoja.total.monto), importeDesdeTexto(ARS, v.falta)),
  );
  return { ...vacia, seCobra, vuelto: cero(v.vuelto) ? null : v.vuelto, entran };
}

/** Lo que queda debiendo después de cobrar `cobrado`. */
export const quedaDebiendo = (hoja: HojaDeCobrarDeuda, cobrado: Importe): string =>
  importeATexto(
    restar(importeDesdeTexto(ARS, hoja.total.monto), importeDesdeTexto(ARS, cobrado.monto)),
  );

export type RepartoMostrado = Readonly<{
  imputaciones: readonly Readonly<{ cargoId: string; importe: Importe }>[];
}>;

/** Las marcadas en el orden de la lista: el orden en que se saldan. */
export const marcadasEnOrden = (
  hoja: HojaDeCobrarDeuda,
  marcadas: readonly string[],
): readonly string[] => hoja.deudas.map((d) => d.cargoId).filter((id) => marcadas.includes(id));

/** De qué es una vista previa: cambia con la deuda, el importe o las marcas, y entonces la anterior ya no vale. */
export const llaveDeLaVista = (
  hoja: HojaDeCobrarDeuda,
  seCobra: string,
  primero: readonly string[],
): string =>
  [
    seCobra,
    primero.join(","),
    hoja.deudas.map((d) => `${d.cargoId}:${d.falta.monto}`).join(","),
  ].join("|");

/** El pedido para el servidor (`entradas-de-cobranza-a-cuenta.ts`, sin la clave: la pone el envío): el cliente, la caja, los cobros netos, las marcadas en el orden de la lista y el reparto que se mostró. */
export function pedidoDeCobrarDeuda(entrada: {
  hoja: HojaDeCobrarDeuda;
  cajaId: string;
  cuenta: CuentaDeLaDeuda;
  marcadas: readonly string[];
  vista: RepartoMostrado;
}): Readonly<Record<string, unknown>> | null {
  const { hoja, cajaId, cuenta, marcadas, vista } = entrada;
  if (cuenta.seCobra === null) return null;
  const primero = marcadasEnOrden(hoja, marcadas);
  return {
    clienteId: hoja.cliente.id,
    cajaId,
    cobros: cuenta.entran.map(({ pago, medio, monto }) => ({
      medioDePagoId: pago.medioId,
      cuentaDeCobroId: pago.cuentaId === "" ? null : pago.cuentaId,
      monto,
      ...datosParaEnviar(pago, medio),
    })),
    ...(primero.length === 0 ? {} : { primero }),
    esperado: vista.imputaciones.map((i) => ({ cargoId: i.cargoId, monto: i.importe.monto })),
  };
}

/** Las líneas del recibo de lo que entró en la caja: «Efectivo · $ 1.500,00». */
export const lineasDeLoCobrado = (cuenta: CuentaDeLaDeuda) =>
  cuenta.entran.map(({ pago, medio, monto }) => {
    const deCobro = medio.cuentas.find((c) => c.id === pago.cuentaId);
    const nombre = nombreDelMedio(medio);
    return {
      clave: pago.clave,
      medio: deCobro === undefined ? nombre : `${nombre} · ${deCobro.nombre}`,
      importe: formatearImporte(monto),
    };
  });

export const fechaDeLaCaja = (cajas: readonly CajaParaElegir[], cajaId: string): string => {
  const caja = cajas.find((c) => c.cajaId === cajaId);
  return caja === undefined ? "" : formatearFecha(caja.fechaDeNegocio);
};
