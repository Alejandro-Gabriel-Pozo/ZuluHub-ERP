import { formatearFecha, formatearImporte } from "../../../patrones/formato-fiscal";
import {
  paginaSiguienteDe,
  type EnlaceDePaginaSiguiente,
} from "../../../patrones/paginacion-por-cursor";
import { direccionDeLaListaDeNotas, rutaDeLasNotas } from "../rutas-de-compras";
import { nombreDelComprobante } from "./modelo-de-notas";
import type { TextosDeNotas } from "./textos-de-notas";

/**
 * El modelo de vista de «Notas de crédito» (lista de la empresa; maqueta `compra.html`, COM-4, DDD:285): proveedor, tipo y número, fecha, factura que corrige, importe y «Anulada» con su motivo. Puro: sin React ni servidor.
 * NO calcula nada: el importe es el que dice el papel de la nota, como texto decimal tal cual lo entregó el servidor. Todo dato ausente es «—», nunca cero. Cada fila lleva a «Notas de la factura» de la factura que corrige
 * (ahí se carga y se anula); sin factura no hay enlace.
 */

const SIN_DATO = "—";
const ESTADO_ANULADO = "ANULADO";

/** Lo que devuelve la lectura de la lista (la misma forma que `ListaDeNotasParaLaPantalla` de la composición: la interfaz no importa la composición). */
export type ListaDeNotasParaLaLista = Readonly<{
  notas: readonly Readonly<{
    comprobanteId: string;
    proveedor: string | null;
    tipo: string;
    puntoDeVenta: number;
    numero: number;
    fechaNegocio: string;
    facturaId: string | null;
    facturaTipo: string | null;
    facturaPuntoDeVenta: number | null;
    facturaNumero: number | null;
    total: string;
    estado: string;
    motivoDeAnulacion: string | null;
  }>[];
  siguiente: string | null;
}>;

type FilaDeListaDeNotasArmada = Readonly<{
  id: string;
  /** «Proveedor · A 0003-00000077». */
  titulo: string;
  /** «27/11/2026 · Factura que corrige A 0001-00000010 · $ 100,00». */
  segunda: string;
  anulada: boolean;
  /** «Anulada» y, si se la dio, el motivo; `null` en una nota vigente. */
  anulacion: Readonly<{ texto: string; motivo: string | null }> | null;
  /** «Notas de la factura» de la factura que corrige; `null` si la nota no la tiene. */
  href: string | null;
  nombreAccesible: string;
}>;

export type ListaDeNotasArmada = Readonly<{
  filas: readonly FilaDeListaDeNotasArmada[];
  vacio: string | null;
  paginaSiguiente: EnlaceDePaginaSiguiente;
}>;

export function armarLaListaDeNotas(
  lista: ListaDeNotasParaLaLista,
  textos: TextosDeNotas,
): ListaDeNotasArmada {
  const filas = lista.notas.map((n): FilaDeListaDeNotasArmada => {
    const numeroDeLaNota = nombreDelComprobante(n.tipo, n.puntoDeVenta, n.numero);
    const numeroDeLaFactura = nombreDelComprobante(
      n.facturaTipo,
      n.facturaPuntoDeVenta,
      n.facturaNumero,
    );
    const titulo = `${n.proveedor ?? SIN_DATO} · ${numeroDeLaNota === "" ? SIN_DATO : numeroDeLaNota}`;
    const segunda = [
      formatearFecha(n.fechaNegocio),
      `${textos.facturaQueCorrige} ${numeroDeLaFactura === "" ? SIN_DATO : numeroDeLaFactura}`,
      formatearImporte(n.total),
    ].join(" · ");
    const anulada = n.estado === ESTADO_ANULADO;
    const anulacion = anulada ? { texto: textos.anulada, motivo: n.motivoDeAnulacion } : null;
    return {
      id: n.comprobanteId,
      titulo,
      segunda,
      anulada,
      anulacion,
      href: n.facturaId === null ? null : rutaDeLasNotas(n.facturaId),
      nombreAccesible: [
        titulo,
        segunda,
        ...(anulacion === null ? [] : [anulacion.texto, anulacion.motivo ?? SIN_DATO]),
      ].join(", "),
    };
  });
  return {
    filas,
    vacio: filas.length === 0 ? textos.sinNotas : null,
    paginaSiguiente: paginaSiguienteDe(
      lista.siguiente,
      textos.paginaSiguiente,
      direccionDeLaListaDeNotas,
    ),
  };
}
