import type { ErrorPublico } from "../../../../../../src/capacidades/experiencia/respuesta";
import { formatearImporte } from "../../../patrones/formato-fiscal";
import { periodoParaElServidor } from "../modelo-de-periodo";
import {
  PERCEPCIONES_VACIAS,
  faltaLaDescripcion,
  percepcionesParaElServidor,
  type PercepcionesEscritas,
} from "../modelo-de-percepciones";
import {
  MOTIVO_VACIO,
  huellaDelContenido,
  motivoQueSale,
  type MotivoEscrito,
} from "../modelo-del-motivo-de-la-diferencia";
import { discriminaIva, type FacturaCotizada } from "../nueva/modelo-de-factura";

/**
 * El modelo de «Nuevo gasto» (Compras GS-2): lo que la persona escribe y el pedido que sale al servidor. Puro: sin React ni servidor. NO calcula ningún importe (neto de línea, IVA, total calculado, si coincide: todo lo
 * hace el servidor con la función del alta, `cotizarGasto`); tampoco valida ninguna regla (que los porcentajes sumen 100, que el rubro esté activo, que el punto de venta esté declarado): eso lo decide el servidor y
 * la base. Solo arma el pedido y decide cuándo está completo para mandar (el botón se apaga mientras falta algo). Cada renglón se cotiza como una línea de cantidad 1 con el neto como precio.
 */

export type RenglonDeGastoEscrito = Readonly<{
  id: number;
  rubroId: string;
  neto: string;
  alicuota: string;
}>;

/** Lo escrito en la pantalla. `porcentajes` va por sucursal (el id) o `SIN_SUCURSAL`: una fila por sucursal, sin botón de «agregar sucursal». */
export type GastoEscrito = Readonly<{
  tipo: string;
  puntoDeVenta: string;
  numero: string;
  fecha: string;
  vencimientoDePago: string;
  periodo: string;
  /** La persona tocó el período a mano: un cambio de fecha ya no lo pisa (`PeriodoEscrito`). */
  periodoTocado: boolean;
  percepciones: PercepcionesEscritas;
  totalSegunFactura: string;
  cuit: string;
  /** El motivo de la diferencia con el total del papel (COM-02b): solo se ve y sale cuando el servidor lo pide. */
  motivo: MotivoEscrito;
  renglones: readonly RenglonDeGastoEscrito[];
  porcentajes: Readonly<Record<string, string>>;
}>;

export const SIN_SUCURSAL = "sin-sucursal";
const ALICUOTA_INICIAL = "21";

export const renglonDeGastoNuevo = (id: number): RenglonDeGastoEscrito => ({
  id,
  rubroId: "",
  neto: "",
  alicuota: ALICUOTA_INICIAL,
});

export const GASTO_VACIO: GastoEscrito = {
  tipo: "",
  puntoDeVenta: "",
  numero: "",
  fecha: "",
  vencimientoDePago: "",
  periodo: "",
  periodoTocado: false,
  percepciones: PERCEPCIONES_VACIAS,
  totalSegunFactura: "",
  cuit: "",
  motivo: MOTIVO_VACIO,
  renglones: [renglonDeGastoNuevo(1)],
  porcentajes: {},
};

export const conRenglon = (
  gasto: GastoEscrito,
  id: number,
  cambios: Partial<Omit<RenglonDeGastoEscrito, "id">>,
): GastoEscrito => ({
  ...gasto,
  renglones: gasto.renglones.map((r) => (r.id === id ? { ...r, ...cambios } : r)),
});

export const idSiguienteDeRenglon = (renglones: readonly RenglonDeGastoEscrito[]): number =>
  renglones.reduce((mayor, r) => Math.max(mayor, r.id), 0) + 1;

const aLaAlicuota = (gasto: GastoEscrito, r: RenglonDeGastoEscrito): string | null =>
  discriminaIva(gasto.tipo) ? r.alicuota : null;

/** Las partes del reparto: cada sucursal (o «sin sucursal») con un porcentaje escrito; las que se dejaron en blanco no entran. */
const imputacionesEscritas = (gasto: GastoEscrito) =>
  Object.entries(gasto.porcentajes)
    .filter(([, porcentaje]) => porcentaje !== "")
    .map(([clave, porcentaje]) => ({
      sucursalId: clave === SIN_SUCURSAL ? null : clave,
      porcentaje,
    }));

/** Lo que se manda a `cotizarGasto`; `null` mientras falta algo (nada que mostrar todavía). Las percepciones sin importe no salen. */
export function gastoParaCotizar(gasto: GastoEscrito) {
  if (
    gasto.tipo === "" ||
    gasto.totalSegunFactura === "" ||
    gasto.renglones.length === 0 ||
    gasto.renglones.some((r) => r.neto === "")
  ) {
    return null;
  }
  return {
    tipo: gasto.tipo,
    lineas: gasto.renglones.map((r) => ({
      cantidadFacturada: "1",
      precioNeto: r.neto,
      alicuota: aLaAlicuota(gasto, r),
    })),
    percepciones: percepcionesParaElServidor(gasto.percepciones),
    totalSegunFactura: gasto.totalSegunFactura,
    // Solo cuando se reparte: el servidor contesta entonces si la diferencia se puede guardar así.
    ...(imputacionesEscritas(gasto).length > 1 ? { seReparte: true } : {}),
  };
}

/** La huella de lo que entra en la cuenta del gasto (lo mismo que se cotiza): con otro contenido el motivo de la diferencia ya no vale. */
export const huellaDelGasto = (gasto: GastoEscrito): string =>
  // Cómo se reparte no cambia la diferencia: el motivo escrito sigue valiendo.
  huellaDelContenido(gastoParaCotizar({ ...gasto, porcentajes: {} }));

export type PedidoDeGasto = Readonly<{ proveedorId: string; gasto: unknown }>;

/**
 * El pedido de «Nuevo gasto»: la factura completa con un renglón por rubro y la imputación (cada sucursal con un porcentaje escrito; las que se dejaron en blanco no entran). `null` si falta algo (el botón queda
 * apagado): tipo, punto de venta, número, fecha, total, cada renglón con rubro y neto, el CUIT si el proveedor no tiene y AL MENOS un porcentaje. Un opcional en blanco es «no hay»; el servidor valida todo.
 */
export function armarElPedidoDelGasto(
  proveedorId: string,
  gasto: GastoEscrito,
  pideCuit: boolean,
  /** Lo que cotizó el servidor (`null` si no se cotizó): su estado de la diferencia decide si el motivo sale. */
  cuentas?: Pick<FacturaCotizada, "diferenciaDelTotal" | "rechazo"> | null,
): PedidoDeGasto | null {
  const cotizable = gastoParaCotizar(gasto);
  const imputaciones = imputacionesEscritas(gasto);
  if (
    cotizable === null ||
    gasto.puntoDeVenta === "" ||
    gasto.numero === "" ||
    gasto.fecha === "" ||
    gasto.renglones.some((r) => r.rubroId === "") ||
    (pideCuit && gasto.cuit === "") ||
    faltaLaDescripcion(gasto.percepciones) ||
    imputaciones.length === 0
  ) {
    return null;
  }
  // Con el rechazo por repartir, el motivo no sirve: no se manda.
  const motivo = cuentas?.rechazo
    ? null
    : motivoQueSale(
        gasto.motivo,
        huellaDelGasto(gasto),
        cuentas?.diferenciaDelTotal.estado ?? null,
      );
  return {
    proveedorId,
    gasto: {
      tipo: gasto.tipo,
      puntoDeVenta: gasto.puntoDeVenta,
      numero: gasto.numero,
      fecha: gasto.fecha,
      vencimientoDePago: gasto.vencimientoDePago === "" ? null : gasto.vencimientoDePago,
      periodo: periodoParaElServidor(gasto.periodo),
      renglones: gasto.renglones.map((r) => ({
        rubroId: r.rubroId,
        neto: r.neto,
        alicuota: aLaAlicuota(gasto, r),
      })),
      percepciones: percepcionesParaElServidor(gasto.percepciones),
      totalSegunFactura: gasto.totalSegunFactura,
      cuitDelProveedor: pideCuit ? gasto.cuit : null,
      ...(motivo === null ? {} : { motivoDeLaDiferencia: motivo }),
      imputaciones,
    },
  };
}

/** El importe de un rechazo llega como texto decimal («1234.50»; DEC-COM-232): se muestra «1.234,50», sin símbolo porque el texto ya lo trae. Sin importe, el error queda igual. */
export function conElImporteEnPesos(error: ErrorPublico): ErrorPublico {
  const importe = error.parametros?.["importe"];
  return importe === undefined
    ? error
    : {
        ...error,
        parametros: {
          ...error.parametros,
          importe: formatearImporte(importe).slice("$ ".length),
        },
      };
}
