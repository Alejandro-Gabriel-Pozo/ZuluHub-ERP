import type { ReglasDeEmpresa } from "../capacidades/permisos/empresa";
import type { MotivoDeRechazo } from "../capacidades/permisos/guard";
import type { TxDeConsultasDeCompras } from "../modulos/compras/publico";
import type { LecturaDeSaldos, TxDeSaldos } from "../modulos/saldos_de_partes/publico";
import type { ErrorDePersistencia, Transacciones } from "../puertos/transacciones";

/**
 * Los tipos de las lecturas de la cuenta de los proveedores (Compras CP-5), separados de `lecturas-de-cuentas-de-proveedores.ts` para no pasar del tope de líneas por archivo. Los importes salen como texto decimal en pesos.
 */
export type ErrorDeLecturaDeCuentas =
  | MotivoDeRechazo
  | ErrorDePersistencia
  | "IDENTIFICADOR_INVALIDO"
  | "ORDEN_INVALIDO"
  | "FECHA_INVALIDA"
  | "SUCURSAL_FUERA_DE_ALCANCE";

export type TxDeLecturasDeCuentas = TxDeConsultasDeCompras &
  LecturaDeSaldos &
  Pick<TxDeSaldos, "asientos">;

export type DependenciasDeLecturasDeCuentas = Readonly<{
  transacciones: Transacciones<TxDeLecturasDeCuentas>;
  reglas: ReglasDeEmpresa;
}>;

/** Por qué se ordena la lista: lo que se debe (de más a menos), la cantidad de facturas vencidas o el nombre. */
export const ORDENES_DE_PROVEEDORES_CON_SALDO = ["SALDO", "VENCIDAS", "NOMBRE"] as const;
export type OrdenDeProveedoresConSaldo = (typeof ORDENES_DE_PROVEEDORES_CON_SALDO)[number];

export type EntradaDeProveedoresConSaldo = Readonly<{
  /** Por defecto, `SALDO`. Los empates se rompen por nombre y, al final, por id: el orden es el mismo en cada lectura. */
  orden?: OrdenDeProveedoresConSaldo | undefined;
  /** Solo los que tienen alguna factura vencida. */
  soloConVencidas?: boolean | undefined;
}>;

export type ProveedorConSaldo = Readonly<{
  proveedorId: string;
  nombre: string | null;
  /** Lo que se le debe: la suma de lo pendiente de sus cargos abiertos (nunca negativo). */
  aPagar: string;
  /** Lo que queda a favor de la empresa (nunca negativo). Siempre `aPagar − saldo`. */
  aFavor: string;
  /** El saldo del libro: positivo se debe, negativo es a favor. */
  saldo: string;
  /** La suma de lo pendiente de sus cargos ya vencidos. */
  vencido: string;
  /** Cuántos de sus cargos abiertos están vencidos. */
  vencidas: number;
}>;

export type ListaDeProveedoresConSaldo = Readonly<{
  /** El día (Argentina, `AAAA-MM-DD`) al que se calcularon «vencida» y «vencido». */
  alDia: string;
  proveedores: readonly ProveedorConSaldo[];
  /** `true`: la empresa tiene más proveedores de los que la lista admite y esta no es toda; quien la muestra no la da por completa. */
  incompleta: boolean;
}>;

export type EntradaDeEstadoDeCuenta = Readonly<{
  proveedorId: string;
  /** Fecha de negocio `AAAA-MM-DD`, inclusive. Recorta las líneas, no el saldo corrido. */
  desde?: string | undefined;
  hasta?: string | undefined;
}>;

export type MovimientoDeLaCuenta = Readonly<{
  asientoId: string;
  clase: string;
  naturaleza: "ORIGINAL" | "ANULACION";
  /** Con su signo: positivo suma lo que se debe, negativo lo resta. */
  importe: string;
  /** El saldo real a ese momento (el recorte por fechas no lo cambia). */
  saldoAcumulado: string;
  fechaNegocio: string;
  /** Cuándo se registró (instante real de inserción, ISO 8601 en UTC). */
  registradoEn: string;
  /** El mismo instante en hora de Argentina (UTC-3), `AAAA-MM-DDTHH:MM:SS-03:00`: el día de Argentina de un registro de las 23:30 es el suyo, no el siguiente en UTC. */
  registradoEnArgentina: string;
  /** Quién lo registró (el id de la persona; la pantalla lo muestra con la lectura de personas, nunca el id). */
  registradoPor: string;
  /** El motivo, en un ajuste y en su anulación; `null` en el resto. */
  detalle: string | null;
  /** `true` SOLO en el movimiento original que ya tiene su anulación; el registro que anula (el espejo) nunca lleva la marca. */
  anulado: boolean;
  /** Si es el registro que anula a otro movimiento, el movimiento que anula (su tipo, importe y cuándo se registró); `null` en el resto. */
  anula: Readonly<{
    asientoId: string;
    clase: string;
    importe: string;
    registradoEn: string;
    registradoEnArgentina: string;
  }> | null;
  venceEl: string | null;
  origenTipo: string;
  origenId: string;
}>;

export type EstadoDeCuentaDelProveedor = Readonly<{
  proveedorId: string;
  movimientos: readonly MovimientoDeLaCuenta[];
  /** Cuántos movimientos había en el rango: si pasa del máximo, `movimientos` trae los MÁS RECIENTES y el saldo de cada uno sigue siendo el real. */
  total: number;
  recortado: boolean;
}>;

export type FacturaAPagar = Readonly<{
  comprobanteId: string;
  tipo: string | null;
  puntoDeVenta: number | null;
  numero: number | null;
  /** `AAAA-MM-DD`; `null` si no vence. */
  venceEl: string | null;
  total: string;
  pendiente: string;
  /** Vencida a hoy (día de Argentina): se marca y no bloquea nada. */
  vencida: boolean;
}>;

export type FacturasAPagarDelProveedor = Readonly<{
  alDia: string;
  /** Las facturas, gastos y notas de débito con algo pendiente, de la que vence primero a la última (las sin vencimiento al final). */
  facturas: readonly FacturaAPagar[];
  /** Lo pendiente de los cargos que no son un comprobante (un ajuste «Debemos más»): con las facturas suma lo que se le debe. */
  otrosCargos: string;
  /** Lo que se le debe en total: `Σ facturas + otrosCargos`. */
  aPagar: string;
}>;

export type SaldoPorSucursal = Readonly<{
  /** `null` = «sin sucursal». */
  sucursalId: string | null;
  /** Con signo: positivo se debe; negativo es a favor en esa sucursal. */
  saldo: string;
}>;

export type SaldoPorSucursalDelProveedor = Readonly<{
  proveedorId: string;
  saldo: string;
  /** Sucursal ascendente y «sin sucursal» al final; su suma es EXACTAMENTE `saldo`. */
  sucursales: readonly SaldoPorSucursal[];
}>;
