import type { ErrorDeFacturaACuenta } from "./factura-a-cuenta";
import type { ErrorDeAlcance } from "../../../capacidades/permisos/alcance";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { EmpresaNoOpera } from "../../../contexto/estados";
import { cantidadATexto } from "../../../primitivas/cantidad/cantidad";
import { porcentajeATexto } from "../../../primitivas/cantidad/porcentaje";
import { importeATexto, type Importe } from "../../../primitivas/dinero/importe";
import { precioUnitarioATexto } from "../../../primitivas/dinero/precio-unitario";
import type { SucursalId } from "../../../primitivas/identificadores/marca";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import type { ModoDePrecio } from "../dominio/calculo-de-renglones";
import {
  admiteServicioOpcional,
  type OrigenDeComprobante,
  type TipoDeComprobante,
} from "../dominio/comprobante-emitido";
import type {
  Concepto,
  ErrorDeComprobanteNuevo,
  PeriodoDeServicio,
  RenglonAFacturar,
} from "../dominio/comprobante-nuevo";
import type { EstadoDeComprobanteArca } from "../dominio/estados-de-comprobante";
import type { ComprobanteId, PuntoDeVentaId } from "../dominio/identificadores";
import type { NotaQueSupera } from "../dominio/acreditacion";
import type { ErrorDeNota } from "../dominio/nota-asociada";
import type { Receptor } from "../dominio/receptor";
import type { ErrorDeSucursalCerrada } from "../dominio/sucursales-de-la-emision";
import { condicionesDeVentaValidas } from "../dominio/condicion-de-venta";
import { huellaDe } from "./llamadas-a-arca";

/**
 * Lo que entra y sale de emitir (a mano o desde un documento de otro módulo) y la huella del pedido. Vive aparte de `emitir-comprobante.ts`
 * (el cuerpo de la transacción) para que ese archivo quede bajo el tope de líneas; se reexporta desde allí.
 */

export type EntradaDeComprobanteManual = Readonly<{
  /** La clave de idempotencia que generó la pantalla (uuid); es también el id del comprobante. */
  clave: string;
  puntoDeVentaId: PuntoDeVentaId;
  concepto: Concepto;
  servicio: PeriodoDeServicio | null;
  modoDePrecio: ModoDePrecio;
  receptor: Receptor;
  /** El cliente del directorio al que se le emite, si es uno: queda en el comprobante y no se cambia después. Se valida que sea de la empresa. */
  receptorParteId?: string;
  /** Lo que va a la cuenta corriente si es menos que el total (`dominio/importe-a-cuenta.ts`); sin declarar, el total. */
  importeACuenta?: Importe;
  renglones: readonly RenglonAFacturar[];
  /** Los códigos tildados (DEC-FIS-045); el dominio los valida y los deja en el orden canónico. */
  condicionDeVenta: readonly string[];
}>;

export type EntradaDeNotaManual = Readonly<{
  clave: string;
  /** El comprobante `AUTORIZADO` que la nota corrige (crédito) o aumenta (débito). */
  comprobanteAsociadoId: ComprobanteId;
  /** Por defecto (`null`), el punto de venta del asociado. */
  puntoDeVentaId: PuntoDeVentaId | null;
  concepto: Concepto;
  servicio: PeriodoDeServicio | null;
  modoDePrecio: ModoDePrecio;
  renglones: readonly RenglonAFacturar[];
  motivo: string | null;
  /** La de la nota (se elige, no se hereda del asociado: DEC-FIS-045). */
  condicionDeVenta: readonly string[];
}>;

export type SalidaDeEmitir = Readonly<{
  comprobanteId: ComprobanteId;
  estado: EstadoDeComprobanteArca;
  tipo: TipoDeComprobante;
  /** Texto decimal (ADR-006). */
  total: string;
  /** `true`: la misma clave con el mismo pedido ya lo había creado; no se escribió nada. */
  yaExistia: boolean;
}>;

export type ErrorPropioAlEmitir =
  | "CLAVE_INVALIDA"
  | "CLAVE_REUTILIZADA"
  | "PUNTO_DE_VENTA_NO_ENCONTRADO"
  | "RECEPTOR_NO_ENCONTRADO"
  | "IMPORTE_A_CUENTA_INVALIDO"
  | ErrorDeFacturaACuenta
  | "PUNTO_DE_VENTA_INACTIVO"
  | ErrorDeSucursalCerrada
  | ErrorDeAlcance
  | "EMISOR_INACTIVO"
  | "SIN_DATOS_FISCALES_VIGENTES"
  | "INGRESOS_BRUTOS_SIN_DECLARAR"
  | "SIN_CERTIFICADO_VIGENTE"
  /** Una factura a consumidor final sin identificar cuyo total llega al tope: hay que cargar documento y nombre (RG 5700/2025, control 10015). Sin escribir nada. */
  | "CONSUMIDOR_FINAL_SOBRE_EL_TOPE"
  /** No hay una versión del tope vigente a la fecha: se cierra (no se asume «sin tope») y se rechaza solo la emisión sin identificar. */
  | "TOPE_DE_CONSUMIDOR_FINAL_NO_DISPONIBLE"
  | "COMPROBANTE_ASOCIADO_NO_ENCONTRADO"
  | "COMPROBANTE_ALTA_INVALIDA"
  | "COMPROBANTE_ASOCIADO_INVALIDO"
  | ErrorDeComprobanteNuevo
  | ErrorDeNota
  | NotaQueSupera;

export type ErrorAlEmitir =
  ErrorPropioAlEmitir | MotivoDeRechazo | EmpresaNoOpera | ErrorDePersistencia;

/** Lo que se emite: una factura, o una nota sobre un asociado. */
export type Pedido =
  | Readonly<{ clase: "FACTURA"; entrada: EntradaDeComprobanteManual }>
  | Readonly<{ clase: "NOTA_CREDITO" | "NOTA_DEBITO"; entrada: EntradaDeNotaManual }>;

/**
 * El renglón como entra a la huella. La unidad se suma SOLO si no es `null`: si se sumara siempre, cambiaría la huella de todos los
 * pedidos manuales ya guardados (no llevan unidad) y repetir uno después del despliegue daría `CLAVE_REUTILIZADA` en vez de `yaExistia`.
 * El código del producto (0203) NO entra a la huella: es lo que dice el catálogo en el momento de emitir y no cambia lo que se factura; si entrara, repetir un pedido después de
 * editar el código del producto daría `CLAVE_REUTILIZADA` en vez de `yaExistia`. El primero que se guardó es el que queda congelado.
 * Chequeo: `test/integracion/facturacion-huella-de-origen.test.ts` (la huella de un pedido manual no cambió) y los debilitamientos.
 */
const renglonCanonico = (r: RenglonAFacturar) => ({
  descripcion: r.descripcion,
  cantidad: cantidadATexto(r.cantidad),
  precioUnitario: precioUnitarioATexto(r.precioUnitario),
  descuento: r.descuento === null ? null : porcentajeATexto(r.descuento),
  alicuota: r.alicuota,
  ...(r.unidad === null ? {} : { unidad: r.unidad }),
});

/**
 * La condición de venta como entra a la huella (DEC-FIS-045): la canónica (orden de la lista) si es válida, así tildar lo mismo en otro orden es el
 * mismo pedido; si no lo es, tal cual (el dominio la rechaza después). Con `conCondicion: false` no entra: es la fórmula de ANTES de 0188, con la
 * que se comparan los comprobantes guardados sin condición (P9: repetir un pedido de antes del cambio da `yaExistia`, no `CLAVE_REUTILIZADA`).
 */
const condicionParaLaHuella = (
  elegidas: readonly string[],
  conCondicion: boolean,
): Readonly<{ condicionDeVenta?: readonly string[] }> => {
  if (!conCondicion) return {};
  const validas = condicionesDeVentaValidas(elegidas);
  return { condicionDeVenta: validas.ok ? validas.valor : elegidas };
};

/** El cliente y el importe a cuenta entran a la huella SOLO si vienen (los pedidos ya guardados no cambian): la misma clave con otro cliente u otro importe no es el mismo pedido. */
const conElCliente = (e: Readonly<{ receptorParteId?: string; importeACuenta?: Importe }>) => ({
  ...(e.receptorParteId === undefined ? {} : { receptorParteId: e.receptorParteId }),
  ...(e.importeACuenta === undefined ? {} : { importeACuenta: importeATexto(e.importeACuenta) }),
});

/**
 * La huella del pedido canónico (§B.4.1): SHA-256 de lo que la persona pidió (clase, punto de venta, concepto y
 * fechas, modo, receptor o asociado, renglones, motivo y condición de venta), con cantidades y precios como texto exacto.
 */
export function huellaDelPedido(pedido: Pedido, conCondicion = true): string {
  const { entrada } = pedido;
  const comun = {
    clase: pedido.clase,
    puntoDeVentaId: entrada.puntoDeVentaId,
    concepto: entrada.concepto,
    servicio: entrada.servicio,
    modoDePrecio: entrada.modoDePrecio,
    renglones: entrada.renglones.map(renglonCanonico),
    ...condicionParaLaHuella(entrada.condicionDeVenta, conCondicion),
  };
  return pedido.clase === "FACTURA"
    ? huellaDe({ ...comun, receptor: pedido.entrada.receptor, ...conElCliente(pedido.entrada) })
    : huellaDe({
        ...comun,
        asociado: pedido.entrada.comprobanteAsociadoId,
        motivo: pedido.entrada.motivo,
      });
}

/**
 * La huella de una factura que nace de un origen (`emitirFacturaDeOrigenEnTx`): la del pedido manual más el origen (tipo e id), que es lo que
 * la identifica. Lo que no cambia el contenido del comprobante (la sucursal y el total esperados, que solo se verifican) no entra.
 */
export function huellaDeLaFacturaDeOrigen(
  origen: OrigenDeComprobante,
  entrada: EntradaDeComprobanteManual,
  conCondicion = true,
): string {
  const { renglones, puntoDeVentaId, concepto, modoDePrecio, receptor } = entrada;
  // Con servicio opcional (0426) el vencimiento de pago es el día en que se emite: no es parte de lo pedido y repetir al día siguiente es el mismo pedido.
  const servicio =
    admiteServicioOpcional(origen.tipo) && entrada.servicio !== null
      ? { desde: entrada.servicio.desde, hasta: entrada.servicio.hasta }
      : entrada.servicio;
  return huellaDe({
    clase: "FACTURA",
    puntoDeVentaId,
    concepto,
    servicio,
    modoDePrecio,
    renglones: renglones.map(renglonCanonico),
    ...condicionParaLaHuella(entrada.condicionDeVenta, conCondicion),
    receptor,
    ...conElCliente(entrada),
    origen: { tipo: origen.tipo, id: origen.id },
  });
}

/**
 * Lo que cambia cuando la factura no es un pedido manual sino un documento de otro módulo (`emitirFacturaDeOrigenEnTx`): el origen (que da la
 * identidad y la repetición), el id que eligió quien llama (estable entre reintentos), la sucursal a la que tiene que pertenecer el punto de
 * venta y el total que se cobró, que el cálculo de fiscal tiene que igualar al centavo.
 */
export type DeOrigen = Readonly<{
  origen: OrigenDeComprobante;
  comprobanteId: ComprobanteId;
  huella: string;
  /** La misma huella sin la condición de venta: la de un comprobante del mismo origen guardado antes de 0188 (P9). */
  huellaSinCondicion: string;
  sucursalEsperadaId: SucursalId;
  totalEsperado: Importe;
  totalDeLaOperacion: Importe;
  clienteExentoONoAlcanzado: boolean;
}>;

/** Lo que solo puede dar una factura de origen. */
export type ErrorDeOrigen = "PUNTO_DE_VENTA_DE_OTRA_SUCURSAL" | "TOTAL_NO_COINCIDE";
