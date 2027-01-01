import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { PersonaId } from "../../../primitivas/identificadores/marca";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { importeATextoDeCentavos } from "../dominio/desglose";
import type {
  ComprobanteCargado,
  ImporteGuardado,
  LineaGuardada,
} from "../persistencia/repositorio-de-comprobantes";
import { dejarConstancia, exigirLaSucursal, FORMA_DE_LA_CLAVE } from "./comun";
import { huellaDeUnPedido, type CobroPedido, type PedidoValido } from "./pedido-de-comprobante";
import { vincularEnLaTransaccion } from "./vinculos-en-tx";
import type { TxDeVentaSinEmision } from "./contrato";
import type { ErrorDeVentaSinEmision } from "./errores";

export type R<S> = Resultado<S, ErrorDeVentaSinEmision | ErrorDePersistencia>;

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
 * en el mismo punto (la base lo toma `FOR SHARE` al insertar). `reemplazaA` y `cobroResuelto` solo los pasa la corrección, que ya anuló el comprobante anterior en esta misma transacción: `cobroResuelto` es el
 * cobro concreto que reemplaza a «conservar el del anterior» (la huella se calcula con el pedido tal cual vino, así el reintento coincide).
 */
export async function registrarComprobante(
  tx: TxDeVentaSinEmision,
  contexto: ContextoOperativo,
  persona: PersonaId,
  clave: string,
  pedido: PedidoValido,
  reemplazaA: string | null,
  cobroResuelto: CobroPedido | null = null,
): Promise<R<SalidaDeCargarComprobante>> {
  const { empresaId } = contexto;
  const cobro = cobroResuelto ?? pedido.cobro;
  const punto = await tx.puntosExternos.porId(empresaId, pedido.puntoId);
  if (punto === null) return err("PUNTO_NO_ENCONTRADO");
  const alcance = await exigirLaSucursal(tx, contexto, punto.sucursalId);
  if (!alcance.ok) return alcance;
  const huella = huellaDeUnPedido(pedido, reemplazaA);
  const repetido = await yaCargado(tx, contexto, clave, huella);
  if (repetido !== null) return repetido;
  if (cobro.tipo === "CONSERVAR") return err("COBRO_INVALIDO");
  if (punto.estado !== "ACTIVO") return err("PUNTO_INACTIVO");

  // La factura T no se juzga contra la condición del emisor ni el tope de consumidor final: la emitió ARCA y acá solo se anota (DEC-CVC-053, como el importador).
  if (pedido.letra !== "T") {
    const letras = await tx.letrasDelEmisor.letrasPermitidas(
      empresaId,
      punto.emisorId,
      pedido.fecha,
    );
    if (letras === null) return err("LETRA_NO_VERIFICABLE");
    if (!letras.some((l) => l === pedido.letra)) return err("LETRA_NO_PERMITIDA");
  }

  if (pedido.clase === "FACTURA" && pedido.letra !== "T" && !pedido.identificado) {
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
    reintegro:
      pedido.reintegroEnCentavos === null
        ? null
        : importeATextoDeCentavos(pedido.reintegroEnCentavos),
    medioDePagoId: cobro.tipo === "MEDIO" ? cobro.medioDePagoId : null,
    aCuenta: cobro.tipo === "A_CUENTA",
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
  const cargado = await tx.cuentaDelComprobante.alQuedarRegistrado(
    contexto,
    creado,
    pedido.tickets,
  );
  if (!cargado.ok) return cargado;
  if (cobro.tipo === "COBROS") {
    const vinculados = await vincularEnLaTransaccion(
      tx,
      contexto,
      empresaId,
      persona,
      creado,
      cobro.cobros,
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
      cobro: cobro.tipo,
      cobros: cobro.tipo === "COBROS" ? cobro.cobros.map((c) => c.cobroId) : [],
      reemplazaA,
    },
  });
  return ok({ comprobante: creado, lineas, importes, yaExistia: false });
}
