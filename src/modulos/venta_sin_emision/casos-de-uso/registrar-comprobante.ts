import type { ContextoOperativo } from "../../../contexto/contexto";
import {
  claseDeTipoDeComprobante,
  esNumeroDeComprobanteValido,
  esTipoDeComprobanteFiscal,
  FICHA_DE_TIPO_DE_COMPROBANTE,
  type LetraDeComprobante,
  type TipoDeComprobanteFiscal,
} from "../../../primitivas/comprobante-fiscal/tipos-de-comprobante";
import { cuitDesdeTexto } from "../../../primitivas/identificacion-fiscal/cuit";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { fechaCivilDesdeTexto } from "../../../primitivas/tiempo/fecha-civil";
import { fechaCivilHastaHoyDesdeTexto } from "../../../primitivas/tiempo/fecha-civil-hasta-hoy";
import { textoDeUnaLineaDesdeTexto } from "../../../primitivas/texto/texto-de-una-linea";
import type { PersonaId } from "../../../primitivas/identificadores/marca";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import {
  calcularDesglose,
  centavosDeUnImporte,
  importeATextoDeCentavos,
  type Desglose,
  type LineaPedida,
} from "../dominio/desglose";
import { huellaDelPedido } from "../dominio/huella";
import type {
  ComprobanteCargado,
  ImporteGuardado,
  LineaGuardada,
} from "../persistencia/repositorio-de-comprobantes";
import { dejarConstancia, exigirLaSucursal, FORMA_DE_LA_CLAVE } from "./comun";
import { validarCobros, vincularEnLaTransaccion, type CobroAVincular } from "./vinculos-en-tx";
import type { TxDeVentaSinEmision } from "./contrato";
import type { ErrorDeVentaSinEmision } from "./errores";

export type R<S> = Resultado<S, ErrorDeVentaSinEmision | ErrorDePersistencia>;

export const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FORMA_DEL_CAE = /^[0-9]{14}$/;

/** Cómo se cobró lo que dice el papel: con un medio de pago, o «a cuenta» (se muestra «Pendiente de cobro», DEC-CVC-015). Nunca crea ni mueve un cobro (DEC-CVC-001). */
export type CobroPedido =
  | Readonly<{ tipo: "MEDIO"; medioDePagoId: string }>
  | Readonly<{ tipo: "A_CUENTA" }>
  /** El medio se DERIVA de los cobros de caja vinculados (DEC-CVC-001 y 008): el comprobante y sus vínculos entran en la misma transacción. */
  | Readonly<{ tipo: "COBROS"; cobros: readonly CobroAVincular[] }>;

/** El cobro del pedido: un medio de pago con identificador válido, «a cuenta», o los cobros de caja que lo derivan (de 1 a 50, con su importe cubierto). Cualquier otra cosa se rechaza. */
export function validarElCobro(cobro: CobroPedido): Resultado<CobroPedido, ErrorDeVentaSinEmision> {
  if (cobro.tipo === "A_CUENTA") return ok(cobro);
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
}>;

export type PedidoValido = Readonly<{
  puntoId: string;
  tipo: TipoDeComprobanteFiscal;
  clase: string;
  letra: LetraDeComprobante;
  numero: number;
  fecha: string;
  clienteId: string | null;
  receptorDocumento: string | null;
  receptorNombre: string | null;
  facturaAsociadaId: string | null;
  desglose: Desglose;
  cobro: CobroPedido;
  referencia: string | null;
  cae: string | null;
  caeVencimiento: string | null;
  fechaDeServicioDesde: string | null;
  fechaDeServicioHasta: string | null;
  fechaDeVencimientoDePago: string | null;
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
  if (!esTipoDeComprobanteFiscal(datos.tipo)) return err("TIPO_INVALIDO");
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
  const clase = claseDeTipoDeComprobante(tipo);
  if (clase === "NOTA_DE_CREDITO" && facturaAsociadaId === null)
    return err("FACTURA_ASOCIADA_REQUERIDA");
  if (clase === "FACTURA" && facturaAsociadaId !== null) return err("FACTURA_ASOCIADA_NO_ADMITIDA");

  const desglose = calcularDesglose(tipo, datos.lineas);
  if (!desglose.ok) return err(desglose.error);
  const totalDelPapel = centavosDeUnImporte(datos.total);
  if (totalDelPapel === null) return err("IMPORTE_INVALIDO");
  if (totalDelPapel !== desglose.valor.totalEnCentavos) return err("TOTAL_NO_CUADRA");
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
  const letra = FICHA_DE_TIPO_DE_COMPROBANTE[tipo].letra;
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
    desglose: desglose.valor,
    cobro: cobro.valor,
    referencia,
    cae,
    caeVencimiento: caeVencimiento.valor,
    fechaDeServicioDesde: desde.valor,
    fechaDeServicioHasta: hasta.valor,
    fechaDeVencimientoDePago: vencimiento.valor,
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
  ]);
}

export type ComprobanteConDetalle = Readonly<{
  comprobante: ComprobanteCargado;
  lineas: readonly LineaGuardada[];
  importes: readonly ImporteGuardado[];
}>;

export type SalidaDeCargarComprobante = ComprobanteConDetalle & Readonly<{ yaExistia: boolean }>;

async function conDetalle(
  tx: TxDeVentaSinEmision,
  contexto: ContextoOperativo,
  comprobante: ComprobanteCargado,
): Promise<ComprobanteConDetalle> {
  return {
    comprobante,
    lineas: await tx.comprobantesCargados.lineas(contexto.empresaId, comprobante.id),
    importes: await tx.comprobantesCargados.importes(contexto.empresaId, comprobante.id),
  };
}

export const detalleDe = conDetalle;

/** ¿Ya se cargó este pedido con esta clave? Misma huella: lo hecho (`yaExistia`); otra: `CLAVE_REUTILIZADA`; ninguno: `null`. */
export async function yaCargado(
  tx: TxDeVentaSinEmision,
  contexto: ContextoOperativo,
  clave: string,
  huella: string,
): Promise<R<SalidaDeCargarComprobante> | null> {
  const existente = await tx.comprobantesCargados.porClave(contexto.empresaId, clave);
  if (existente === null) return null;
  if (existente.huella !== huella) return err("CLAVE_REUTILIZADA");
  return ok({ ...(await conDetalle(tx, contexto, existente)), yaExistia: true });
}

export function claveValida(clave: string): boolean {
  return FORMA_DE_LA_CLAVE.test(clave);
}

/**
 * Lo que dice la base y no el pedido, y la alta del comprobante con sus líneas y sus importes por alícuota y la auditoría, todo en la transacción del llamador. Antes de escribir mira
 * (en este orden): el punto existe, está ACTIVO y su sucursal está en el alcance; la repetición por clave; la letra contra la condición del emisor a la fecha del comprobante; el tope de
 * consumidor final de una factura sin identificar; y los conceptos (existen en la empresa y están activos, tomados `FOR SHARE`). El punto no se bloquea: cargar no serializa a quienes cargan
 * en el mismo punto (la base lo toma `FOR SHARE` al insertar). `reemplazaA` solo lo pasa la corrección, que ya anuló el comprobante anterior en esta misma transacción.
 */
export async function registrarComprobante(
  tx: TxDeVentaSinEmision,
  contexto: ContextoOperativo,
  persona: PersonaId,
  clave: string,
  pedido: PedidoValido,
  reemplazaA: string | null,
): Promise<R<SalidaDeCargarComprobante>> {
  const { empresaId } = contexto;
  const punto = await tx.puntosExternos.porId(empresaId, pedido.puntoId);
  if (punto === null) return err("PUNTO_NO_ENCONTRADO");
  const alcance = await exigirLaSucursal(tx, contexto, punto.sucursalId);
  if (!alcance.ok) return alcance;
  const huella = huellaDeUnPedido(pedido, reemplazaA);
  const repetido = await yaCargado(tx, contexto, clave, huella);
  if (repetido !== null) return repetido;
  if (punto.estado !== "ACTIVO") return err("PUNTO_INACTIVO");

  const letras = await tx.letrasDelEmisor.letrasPermitidas(empresaId, punto.emisorId, pedido.fecha);
  if (letras === null) return err("LETRA_NO_VERIFICABLE");
  if (!letras.includes(pedido.letra)) return err("LETRA_NO_PERMITIDA");

  if (pedido.clase === "FACTURA" && !pedido.identificado) {
    const tope = await tx.controlDelTope.evaluar(pedido.fecha, pedido.desglose.totalEnCentavos);
    if (tope === "SIN_TOPE") return err("TOPE_NO_DISPONIBLE");
    if (tope === "HAY_QUE_IDENTIFICAR") return err("CONSUMIDOR_FINAL_SOBRE_EL_TOPE");
  }

  const conceptos = await tx.conceptosDeVentaCargada.tomarParaUsar(
    empresaId,
    pedido.desglose.lineas.map((l) => l.conceptoId),
  );
  const porId = new Map(conceptos.map((c) => [c.id, c]));
  const lineas: LineaGuardada[] = [];
  for (const linea of pedido.desglose.lineas) {
    const concepto = porId.get(linea.conceptoId);
    if (concepto === undefined) return err("CONCEPTO_NO_ENCONTRADO");
    if (!concepto.activo) return err("CONCEPTO_INACTIVO");
    lineas.push({
      numero: linea.numero,
      conceptoId: concepto.id,
      conceptoNombre: concepto.nombre,
      alicuota: linea.alicuota,
      neto: importeATextoDeCentavos(linea.netoEnCentavos),
      iva: importeATextoDeCentavos(linea.ivaEnCentavos),
    });
  }
  const importes: ImporteGuardado[] = pedido.desglose.porAlicuota.map((i) => ({
    alicuota: i.alicuota,
    neto: importeATextoDeCentavos(i.netoEnCentavos),
    iva: importeATextoDeCentavos(i.ivaEnCentavos),
  }));

  const creado = await tx.comprobantesCargados.insertar(empresaId, {
    puntoId: punto.id,
    sucursalId: punto.sucursalId,
    clase: pedido.clase,
    tipo: pedido.tipo,
    numero: pedido.numero,
    fechaDelComprobante: pedido.fecha,
    fechaDeServicioDesde: pedido.fechaDeServicioDesde,
    fechaDeServicioHasta: pedido.fechaDeServicioHasta,
    fechaDeVencimientoDePago: pedido.fechaDeVencimientoDePago,
    clienteId: pedido.clienteId,
    receptorDocumento: pedido.receptorDocumento,
    receptorNombre: pedido.receptorNombre,
    facturaAsociadaId: pedido.facturaAsociadaId,
    reemplazaA,
    netoGravado: importeATextoDeCentavos(pedido.desglose.netoGravadoEnCentavos),
    noGravado: importeATextoDeCentavos(pedido.desglose.noGravadoEnCentavos),
    exento: importeATextoDeCentavos(pedido.desglose.exentoEnCentavos),
    iva: importeATextoDeCentavos(pedido.desglose.ivaEnCentavos),
    total: importeATextoDeCentavos(pedido.desglose.totalEnCentavos),
    medioDePagoId: pedido.cobro.tipo === "MEDIO" ? pedido.cobro.medioDePagoId : null,
    aCuenta: pedido.cobro.tipo === "A_CUENTA",
    referencia: pedido.referencia,
    cae: pedido.cae,
    caeVencimiento: pedido.caeVencimiento,
    claveDeIdempotencia: clave,
    huella,
    registradoPor: persona,
  });
  if (creado === undefined) {
    // No escribió: la otra carga con esa clave ganó (se lee lo hecho) o el número ya lo tiene un comprobante vigente del punto.
    const ganado = await yaCargado(tx, contexto, clave, huella);
    return ganado ?? err("NUMERO_YA_CARGADO");
  }
  await tx.comprobantesCargados.insertarLineas(empresaId, creado.id, lineas);
  await tx.comprobantesCargados.insertarImportes(empresaId, creado.id, importes);
  if (pedido.cobro.tipo === "COBROS") {
    const vinculados = await vincularEnLaTransaccion(
      tx,
      empresaId,
      persona,
      creado.id,
      pedido.cobro.cobros,
    );
    if (!vinculados.ok) return vinculados;
  }
  await dejarConstancia(tx, contexto, persona, {
    accion: "COMPROBANTE_DE_VENTA_CARGADO_CREADO",
    entidad: "comprobante_de_venta_cargado",
    entidadId: creado.id,
    despues: {
      tipo: pedido.tipo,
      numero: pedido.numero,
      puntoId: punto.id,
      total: importeATextoDeCentavos(pedido.desglose.totalEnCentavos),
      cobro: pedido.cobro.tipo,
      cobros: pedido.cobro.tipo === "COBROS" ? pedido.cobro.cobros.map((c) => c.cobroId) : [],
      reemplazaA,
    },
  });
  return ok({ comprobante: creado, lineas, importes, yaExistia: false });
}
