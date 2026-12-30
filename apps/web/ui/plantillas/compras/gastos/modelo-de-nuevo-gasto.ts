import {
  EN_DOLARES_VACIO,
  enDolaresParaElServidor,
  faltaUnoDeLosDos,
  type EnDolaresEscrito,
} from "../modelo-en-dolares";
import {
  alicuotasConIva,
  IVA_IMPRESO_VACIO,
  ivaImpresoParaElServidor,
  type IvaImpresoEscrito,
} from "../modelo-de-iva-impreso";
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
  /** Solo «por porcentaje»: su parte del neto a repartir. */
  porcentaje: string;
  alicuota: string;
}>;

export type FormaDeReparto = "IMPORTE" | "PORCENTAJE";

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
  /** El IVA tal como está impreso, si la persona lo escribe (A-68). */
  ivaImpreso: IvaImpresoEscrito;
  /** El período del gasto para los informes (una fecha; solo importa el mes); vacío = el del IVA. */
  periodoDelGasto: string;
  enDolares: EnDolaresEscrito;
  /** Cómo se reparte entre rubros: el neto de cada uno, o un neto y el porcentaje de cada uno (A-117). */
  forma: FormaDeReparto;
  netoARepartir: string;
  /** La alícuota del neto a repartir (una sola para todos los rubros). */
  alicuotaARepartir: string;
  renglones: readonly RenglonDeGastoEscrito[];
  porcentajes: Readonly<Record<string, string>>;
}>;

export const SIN_SUCURSAL = "sin-sucursal";
const ALICUOTA_INICIAL = "21";

export const renglonDeGastoNuevo = (id: number): RenglonDeGastoEscrito => ({
  id,
  rubroId: "",
  neto: "",
  porcentaje: "",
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
  ivaImpreso: IVA_IMPRESO_VACIO,
  periodoDelGasto: "",
  enDolares: EN_DOLARES_VACIO,
  forma: "IMPORTE",
  netoARepartir: "",
  alicuotaARepartir: ALICUOTA_INICIAL,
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

const aLaAlicuota = (gasto: GastoEscrito, r: RenglonDeGastoEscrito): string | null => {
  if (!discriminaIva(gasto.tipo)) return null;
  return gasto.forma === "PORCENTAJE" ? gasto.alicuotaARepartir : r.alicuota;
};

/** Lo que dice cada renglón de su neto: el escrito o su porcentaje del neto a repartir (el importe lo calcula el servidor). */
const delRenglon = (
  gasto: GastoEscrito,
  r: RenglonDeGastoEscrito,
  campoDelNeto: "neto" | "precioNeto",
) => (gasto.forma === "PORCENTAJE" ? { porcentaje: r.porcentaje } : { [campoDelNeto]: r.neto });

const delReparto = (gasto: GastoEscrito) =>
  gasto.forma === "PORCENTAJE" ? { netoARepartir: gasto.netoARepartir } : {};

const faltaElNeto = (gasto: GastoEscrito): boolean =>
  gasto.forma === "PORCENTAJE"
    ? gasto.netoARepartir === "" || gasto.renglones.some((r) => r.porcentaje === "")
    : gasto.renglones.some((r) => r.neto === "");

/** Las partes del reparto: cada sucursal (o «sin sucursal») con un porcentaje escrito; las que se dejaron en blanco no entran. */
const imputacionesEscritas = (gasto: GastoEscrito) =>
  Object.entries(gasto.porcentajes)
    .filter(([, porcentaje]) => porcentaje !== "")
    .map(([clave, porcentaje]) => ({
      sucursalId: clave === SIN_SUCURSAL ? null : clave,
      porcentaje,
    }));

/** Las alícuotas con IVA de los renglones del gasto. */
export const alicuotasDelGasto = (gasto: GastoEscrito): readonly string[] =>
  alicuotasConIva(gasto.renglones.map((r) => aLaAlicuota(gasto, r)));

const ivaImpresoDelGasto = (gasto: GastoEscrito) =>
  ivaImpresoParaElServidor(gasto.ivaImpreso, alicuotasDelGasto(gasto));

/** Lo que se manda a `cotizarGasto`; `null` mientras falta algo (nada que mostrar todavía). Las percepciones sin importe no salen. */
export function gastoParaCotizar(gasto: GastoEscrito) {
  if (
    gasto.tipo === "" ||
    gasto.totalSegunFactura === "" ||
    gasto.renglones.length === 0 ||
    faltaElNeto(gasto)
  ) {
    return null;
  }
  return {
    tipo: gasto.tipo,
    ...delReparto(gasto),
    lineas: gasto.renglones.map((r) => ({
      cantidadFacturada: "1",
      ...delRenglon(gasto, r, "precioNeto"),
      alicuota: aLaAlicuota(gasto, r),
    })),
    percepciones: percepcionesParaElServidor(gasto.percepciones),
    totalSegunFactura: gasto.totalSegunFactura,
    ...ivaImpresoDelGasto(gasto),
  };
}

/** La huella de lo que entra en la cuenta del gasto (lo mismo que se cotiza): con otro contenido el motivo de la diferencia ya no vale. */
export const huellaDelGasto = (gasto: GastoEscrito): string =>
  huellaDelContenido(gastoParaCotizar(gasto));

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
    imputaciones.length === 0 ||
    faltaUnoDeLosDos(gasto.enDolares)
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
      ...delReparto(gasto),
      renglones: gasto.renglones.map((r) => ({
        rubroId: r.rubroId,
        ...delRenglon(gasto, r, "neto"),
        alicuota: aLaAlicuota(gasto, r),
      })),
      percepciones: percepcionesParaElServidor(gasto.percepciones),
      totalSegunFactura: gasto.totalSegunFactura,
      cuitDelProveedor: pideCuit ? gasto.cuit : null,
      ...ivaImpresoDelGasto(gasto),
      ...enDolaresParaElServidor(gasto.enDolares),
      ...(gasto.periodoDelGasto === ""
        ? {}
        : { periodoDelGasto: periodoParaElServidor(gasto.periodoDelGasto) }),
      ...(motivo === null ? {} : { motivoDeLaDiferencia: motivo }),
      imputaciones,
    },
  };
}
