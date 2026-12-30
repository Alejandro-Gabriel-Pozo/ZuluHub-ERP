import {
  eleccionDeTicketsDesde,
  type EleccionDeTickets,
} from "../../../primitivas/cuentas/eleccion-de-tickets";
import { esNumeroDeComprobanteValido } from "../../../primitivas/comprobante-fiscal/tipos-de-comprobante";
import {
  esTipoDeCargaManual,
  FICHA_DE_TIPO_DE_VENTA_CARGADA,
  type LetraDeVentaCargada,
  type TipoDeCargaManual,
} from "../../../primitivas/comprobante-fiscal/tipos-de-venta-cargada";
import { cuitDesdeTexto } from "../../../primitivas/identificacion-fiscal/cuit";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { fechaCivilDesdeTexto } from "../../../primitivas/tiempo/fecha-civil";
import { fechaCivilHastaHoyDesdeTexto } from "../../../primitivas/tiempo/fecha-civil-hasta-hoy";
import { textoDeUnaLineaDesdeTexto } from "../../../primitivas/texto/texto-de-una-linea";
import {
  calcularDesglose,
  centavosDeUnImporte,
  importeATextoDeCentavos,
  type Desglose,
  type LineaPedida,
} from "../dominio/desglose";
import { huellaDelPedido } from "../dominio/huella";
import type { ErrorDeVentaSinEmision } from "./errores";
import { validarCobros, type CobroAVincular } from "./vinculos-en-tx";

export const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FORMA_DEL_CAE = /^[0-9]{14}$/;

/** Cómo se cobró lo que dice el papel: con un medio de pago, o «a cuenta» (se muestra «Pendiente de cobro», DEC-CVC-015). Nunca crea ni mueve un cobro (DEC-CVC-001). */
export type CobroPedido =
  | Readonly<{ tipo: "MEDIO"; medioDePagoId: string }>
  | Readonly<{ tipo: "A_CUENTA" }>
  /** El medio se DERIVA de los cobros de caja vinculados (DEC-CVC-001 y 008): el comprobante y sus vínculos entran en la misma transacción. */
  | Readonly<{ tipo: "COBROS"; cobros: readonly CobroAVincular[] }>
  /** Solo al corregir: el comprobante nuevo conserva el cobro del anterior (sus mismos cobros vinculados con los mismos importes, o su mismo medio, o «a cuenta»); cargar y completar lo rechazan. */
  | Readonly<{ tipo: "CONSERVAR" }>;

/** El cobro del pedido: un medio de pago con identificador válido, «a cuenta», o los cobros de caja que lo derivan (de 1 a 50, con su importe cubierto). Cualquier otra cosa se rechaza. */
export function validarElCobro(cobro: CobroPedido): Resultado<CobroPedido, ErrorDeVentaSinEmision> {
  if (cobro.tipo === "A_CUENTA" || cobro.tipo === "CONSERVAR") return ok(cobro);
  if (cobro.tipo === "MEDIO") {
    return ES_UUID.test(cobro.medioDePagoId) ? ok(cobro) : err("COBRO_INVALIDO");
  }
  if (cobro.tipo === "COBROS") {
    const cobros = validarCobros(cobro.cobros);
    return cobros.ok ? ok({ tipo: "COBROS", cobros: cobros.valor }) : cobros;
  }
  return err("COBRO_INVALIDO");
}

/** Lo que dice el papel de un comprobante de venta hecho afuera (CVC-2c). La sucursal es la del punto; la moneda, siempre ARS. */
export type DatosDelComprobante = Readonly<{
  puntoId: string;
  tipo: string;
  numero: number;
  /** `YYYY-MM-DD`, no posterior al día de hoy en Argentina. */
  fecha: string;
  clienteId?: string | null | undefined;
  receptorDocumento?: string | null | undefined;
  receptorNombre?: string | null | undefined;
  /** Obligatoria en la nota de crédito; opcional en la de débito; no se admite en la factura. */
  facturaAsociadaId?: string | null | undefined;
  lineas: readonly LineaPedida[];
  /** El total que dice el papel: el servidor lo compara con el que sale de las líneas. */
  total: string;
  cobro: CobroPedido;
  referencia?: string | null | undefined;
  cae?: string | null | undefined;
  caeVencimiento?: string | null | undefined;
  fechaDeServicioDesde?: string | null | undefined;
  fechaDeServicioHasta?: string | null | undefined;
  fechaDeVencimientoDePago?: string | null | undefined;
  /** Solo en una factura «a cuenta»: qué se eligió sobre los tickets sin facturar del cliente. */
  tickets?: EleccionDeTickets | null | undefined;
}>;

export type PedidoValido = Readonly<{
  puntoId: string;
  tipo: TipoDeCargaManual;
  clase: string;
  letra: LetraDeVentaCargada | null;
  numero: number;
  fecha: string;
  clienteId: string | null;
  receptorDocumento: string | null;
  receptorNombre: string | null;
  facturaAsociadaId: string | null;
  /** En la factura T, `totalEnCentavos` es el del papel: las líneas menos `reintegroEnCentavos`. */
  desglose: Desglose;
  /** El IVA devuelto al turista: solo en la factura T y solo si lo hay (se DERIVA, líneas − total, como en el importador). */
  reintegroEnCentavos: bigint | null;
  cobro: CobroPedido;
  referencia: string | null;
  cae: string | null;
  caeVencimiento: string | null;
  fechaDeServicioDesde: string | null;
  fechaDeServicioHasta: string | null;
  fechaDeVencimientoDePago: string | null;
  tickets: EleccionDeTickets | null;
  /** Identificado = con cliente o con documento del receptor: el tope de consumidor final no lo mide. */
  identificado: boolean;
}>;

/** Un identificador opcional: `null` si no vino, `undefined` si vino y no tiene la forma de un id (se distingue para rechazarlo). */
const idONulo = (v: string | null | undefined): string | null | undefined => {
  if (v === null || v === undefined) return null;
  return ES_UUID.test(v) ? v : undefined;
};

const fechaOpcional = (
  v: string | null | undefined,
): Resultado<string | null, "FECHA_INVALIDA"> => {
  if (v === null || v === undefined) return ok(null);
  const f = fechaCivilDesdeTexto(v);
  return f.ok ? ok(f.valor) : err("FECHA_INVALIDA");
};

/**
 * Valida y normaliza lo que dice el papel SIN tocar la base (todo lo que se puede decidir con el pedido solo): clase y letra del tipo, número, fecha, desglose recalculado en centavos
 * (y su total contra el del papel), nota con su factura, receptor (la letra A exige CUIT: control 10013 de ARCA), cobro, CAE y fechas de servicio. El primer error corta.
 */
export function validarPedido(
  datos: DatosDelComprobante,
  ahora: Date,
): Resultado<PedidoValido, ErrorDeVentaSinEmision> {
  if (!ES_UUID.test(datos.puntoId)) return err("IDENTIFICADOR_INVALIDO");
  if (!esTipoDeCargaManual(datos.tipo)) return err("TIPO_INVALIDO");
  const tipo = datos.tipo;
  if (!Number.isInteger(datos.numero) || !esNumeroDeComprobanteValido(datos.numero)) {
    return err("NUMERO_DE_COMPROBANTE_INVALIDO");
  }
  const fecha = fechaCivilHastaHoyDesdeTexto(datos.fecha, ahora);
  if (!fecha.ok)
    return err(fecha.error === "FECHA_FUERA_DE_RANGO" ? "FECHA_FUERA_DE_RANGO" : "FECHA_INVALIDA");
  const clienteId = idONulo(datos.clienteId);
  const facturaAsociadaId = idONulo(datos.facturaAsociadaId);
  if (clienteId === undefined || facturaAsociadaId === undefined)
    return err("IDENTIFICADOR_INVALIDO");
  const { clase, letra } = FICHA_DE_TIPO_DE_VENTA_CARGADA[tipo];
  if (clase === "NOTA_DE_CREDITO" && facturaAsociadaId === null)
    return err("FACTURA_ASOCIADA_REQUERIDA");
  if (clase === "FACTURA" && facturaAsociadaId !== null) return err("FACTURA_ASOCIADA_NO_ADMITIDA");

  const desglose = calcularDesglose(tipo, datos.lineas);
  if (!desglose.ok) return err(desglose.error);
  const totalDelPapel = centavosDeUnImporte(datos.total);
  if (totalDelPapel === null) return err("IMPORTE_INVALIDO");
  const reintegro = desglose.valor.totalEnCentavos - totalDelPapel;
  // Solo la factura T puede decir menos que sus líneas, y nunca menos que el IVA que traen.
  const maximoReintegro = tipo === "FACTURA_T" ? desglose.valor.ivaEnCentavos : 0n;
  if (reintegro < 0n || reintegro > maximoReintegro) return err("TOTAL_NO_CUADRA");
  for (const linea of datos.lineas) {
    if (!ES_UUID.test(linea.conceptoId)) return err("IDENTIFICADOR_INVALIDO");
  }

  let receptorDocumento: string | null = null;
  if (datos.receptorDocumento !== null && datos.receptorDocumento !== undefined) {
    const cuit = cuitDesdeTexto(datos.receptorDocumento);
    if (cuit.ok) receptorDocumento = cuit.valor;
    else {
      const texto = textoDeUnaLineaDesdeTexto(datos.receptorDocumento, {
        maximo: 40,
        exigirUnaLetra: false,
      });
      if (!texto.ok) return err("RECEPTOR_INVALIDO");
      receptorDocumento = texto.valor;
    }
  }
  if (letra === "A" && (receptorDocumento === null || !cuitDesdeTexto(receptorDocumento).ok)) {
    return err("RECEPTOR_SIN_CUIT");
  }
  let receptorNombre: string | null = null;
  if (datos.receptorNombre !== null && datos.receptorNombre !== undefined) {
    const nombre = textoDeUnaLineaDesdeTexto(datos.receptorNombre, {
      maximo: 200,
      exigirUnaLetra: true,
    });
    if (!nombre.ok) return err("RECEPTOR_INVALIDO");
    receptorNombre = nombre.valor;
  }
  const cobro = validarElCobro(datos.cobro);
  if (!cobro.ok) return cobro;
  const tickets = eleccionDeTicketsDesde(datos.tickets);
  if (tickets === undefined) return err("TICKET_NO_DISPONIBLE");
  let referencia: string | null = null;
  if (datos.referencia !== null && datos.referencia !== undefined) {
    const texto = textoDeUnaLineaDesdeTexto(datos.referencia, {
      maximo: 200,
      exigirUnaLetra: false,
    });
    if (!texto.ok) return err("REFERENCIA_INVALIDA");
    referencia = texto.valor;
  }
  const cae = datos.cae ?? null;
  if (cae !== null && !FORMA_DEL_CAE.test(cae)) return err("CAE_INVALIDO");
  const caeVencimiento = fechaOpcional(datos.caeVencimiento);
  if (!caeVencimiento.ok) return err("CAE_INVALIDO");
  if (caeVencimiento.valor !== null && cae === null) return err("CAE_INVALIDO");
  const desde = fechaOpcional(datos.fechaDeServicioDesde);
  const hasta = fechaOpcional(datos.fechaDeServicioHasta);
  const vencimiento = fechaOpcional(datos.fechaDeVencimientoDePago);
  if (!desde.ok || !hasta.ok || !vencimiento.ok) return err("FECHA_INVALIDA");
  if (desde.valor !== null && hasta.valor !== null && desde.valor > hasta.valor) {
    return err("PERIODO_DE_SERVICIO_INVALIDO");
  }
  return ok({
    puntoId: datos.puntoId,
    tipo,
    clase,
    letra,
    numero: datos.numero,
    fecha: fecha.valor,
    clienteId,
    receptorDocumento,
    receptorNombre,
    facturaAsociadaId,
    desglose: { ...desglose.valor, totalEnCentavos: totalDelPapel },
    reintegroEnCentavos: reintegro === 0n ? null : reintegro,
    cobro: cobro.valor,
    referencia,
    cae,
    caeVencimiento: caeVencimiento.valor,
    fechaDeServicioDesde: desde.valor,
    fechaDeServicioHasta: hasta.valor,
    fechaDeVencimientoDePago: vencimiento.valor,
    tickets,
    identificado: clienteId !== null || receptorDocumento !== null,
  });
}

/** La huella del pedido (sin la clave): con el reemplazo cuando es una corrección, para que la misma clave con otro contenido sea una clave reutilizada. */
export function huellaDeUnPedido(pedido: PedidoValido, reemplazaA: string | null): string {
  return huellaDelPedido([
    pedido.puntoId,
    pedido.tipo,
    pedido.numero,
    pedido.fecha,
    pedido.clienteId,
    pedido.receptorDocumento,
    pedido.receptorNombre,
    pedido.facturaAsociadaId,
    reemplazaA,
    importeATextoDeCentavos(pedido.desglose.totalEnCentavos),
    pedido.cobro.tipo,
    pedido.cobro.tipo === "MEDIO" ? pedido.cobro.medioDePagoId : null,
    pedido.cobro.tipo === "COBROS"
      ? pedido.cobro.cobros.map((c) => [c.cobroId, c.importeCubierto])
      : null,
    pedido.referencia,
    pedido.cae,
    pedido.caeVencimiento,
    pedido.fechaDeServicioDesde,
    pedido.fechaDeServicioHasta,
    pedido.fechaDeVencimientoDePago,
    pedido.desglose.lineas.map((l) => [
      l.numero,
      l.conceptoId,
      l.alicuota,
      importeATextoDeCentavos(l.netoEnCentavos),
    ]),
    // Solo si hubo elección: las huellas ya guardadas no cambian.
    ...(pedido.tickets === null
      ? []
      : [
          pedido.tickets.eleccion,
          pedido.tickets.eleccion === "INCLUYE" ? pedido.tickets.ticketIds : null,
        ]),
  ]);
}
