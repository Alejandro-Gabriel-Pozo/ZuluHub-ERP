import type { CodigoFiscal } from "../capacidades/experiencia/respuesta-fiscal";
import {
  errorDeCodigo,
  clasificarError,
  type Respuesta,
} from "../capacidades/experiencia/respuesta";
import type { CodigoDeCaja } from "../capacidades/experiencia/respuesta-de-caja";
import type { CodigoDeStock } from "../capacidades/experiencia/respuesta-de-stock";
import { codigoDeJornada } from "../capacidades/experiencia/respuesta-de-cierre";
import type { CodigoDeVentas } from "../capacidades/experiencia/respuesta-de-ventas";
import type { Resultado } from "../primitivas/resultado/resultado";
import {
  aRespuesta,
  aRespuestaDeExcepcion,
  errDelRechazo,
  type DependenciasDeRespuesta,
} from "./a-respuesta";
import type { ErrorDeEntrada } from "./entradas-de-facturacion-lectura";
import { rechazoDeCortesia } from "./rechazo-de-cortesia";

/**
 * De un error de cobrar o anular en el mostrador al código público que sale a la pantalla (ADR-016). Regla del dueño (2026-10-30, «mensaje genérico antes
 * que uno por acción»): hoy NINGÚN error de negocio de cobrar tiene texto aprobado, así que todos salen como el genérico ya aprobado «Esta acción no está
 * permitida» (`CAJA_ACCION_NO_PERMITIDA`): el precio que cambió, el cobro que no cuadra, la caja sin sesión o en cierre, el ticket ya cobrado, un dato
 * del cobro mal escrito, la clave reutilizada con otro pedido… Con UNA excepción que sí tiene texto aprobado (DDD:171 c): anular un ticket con factura
 * vigente (`TICKET_CON_COMPROBANTE_VIGENTE`) sale como `VENTAS_TICKET_CON_FACTURA_VIGENTE` («Primero acreditá la factura con una nota de crédito») y el
 * `comprobanteId` no sale. Tres cosas NO se vuelven genéricas, porque ya tienen su respuesta y
 * esconderlas empeoraría el diagnóstico: los motivos del guard y la empresa que no opera (código público propio) y lo inesperado de la base o del propio
 * módulo (`INVARIANTE_DE_VENTAS`, `ERROR_DE_LA_BASE_NO_TRADUCIDO` y los `ErrorDePersistencia`), que salen con su referencia `PD-…` y el detalle al
 * registro. Falla cerrado: un error de ventas nuevo que no se nombró acá sale genérico, nunca crudo.
 * Textos específicos que la pantalla va a necesitar (PRECIO_CAMBIO con el total nuevo, COBRO_NO_CUADRA, SIN_SESION_ABIERTA…): preguntas pendientes
 * (ver el informe del PR); cuando se aprueben, se suman con su código y su fuente.
 * Previene: que un error de ventas o de caja salga crudo a la pantalla, o que se invente un texto por cada regla del dominio.
 */

const INESPERADOS_DEL_MODULO: ReadonlySet<string> = new Set([
  "INVARIANTE_DE_VENTAS",
  "ERROR_DE_LA_BASE_NO_TRADUCIDO",
]);

const TIPOS_DE_PERSISTENCIA: ReadonlySet<string> = new Set([
  "Unicidad",
  "Superposicion",
  "Referencia",
  "Check",
  "AccesoDenegado",
  "ConcurrenciaAgotada",
  "Inesperado",
]);

const GENERICO = { codigo: "CAJA_ACCION_NO_PERMITIDA" satisfies CodigoDeCaja } as const;

const CON_FACTURA_VIGENTE = {
  codigo: "VENTAS_TICKET_CON_FACTURA_VIGENTE" satisfies CodigoDeVentas,
} as const;

/** La factura ya tiene nota de crédito por una parte: el texto dice cómo seguir (dueño, 28/12/2026). */
const CON_NOTA_PARCIAL = {
  codigo: "VENTAS_TICKET_CON_NOTA_PARCIAL" satisfies CodigoDeVentas,
} as const;

/** Los motivos de cobrar o anular que la persona puede corregir y su código público (DEC-PAN-122). Lista de permitidos: solo estos nombres. */
const CODIGO_DE_COBRO_CORREGIBLE = {
  SIN_SESION_ABIERTA: "VENTAS_CAJA_CERRADA",
  CAJA_EN_CIERRE: "VENTAS_CAJA_EN_CIERRE",
  TICKET_ANULADO: "VENTAS_TICKET_YA_ANULADO",
  // Anular un cobrado con parte devuelta por un medio que no se cobró: no se adivina el resto, se dice cómo seguir.
  DEVOLUCION_PREVIA_POR_OTRO_MEDIO: "VENTAS_DEVOLUCION_PREVIA_POR_OTRO_MEDIO",
  CUENTA_MOSTRADA_CON_IMPORTE: "VENTAS_CUENTA_MOSTRADA_CON_IMPORTE",
  TICKET_EN_FACTURA_CARGADA: "VENTAS_TICKET_EN_FACTURA_CARGADA",
  VENTA_CON_PAGOS_EN_CUENTA: "VENTAS_VENTA_CON_PAGOS_EN_CUENTA",
  // El informe de anulaciones: los filtros que la persona puede corregir.
  FECHA_DESDE_INVALIDA: "VENTAS_FECHA_DESDE_INVALIDA",
  FECHA_HASTA_INVALIDA: "VENTAS_FECHA_HASTA_INVALIDA",
  PERIODO_INVERTIDO: "VENTAS_PERIODO_INVERTIDO",
  PERIODO_DEMASIADO_LARGO: "VENTAS_PERIODO_DEMASIADO_LARGO",
  DEMASIADAS_ANULACIONES: "VENTAS_DEMASIADAS_ANULACIONES",
  DEMASIADAS_CORTESIAS: "VENTAS_DEMASIADAS_CORTESIAS",
  ANULACION_DE_VENTA_COMPENSADA: "VENTAS_VENTA_COMPENSADA",
  // «Cobrar deuda»: lo marcado ya no está, o lo que se quiere cobrar supera lo que hoy se debe (la pantalla no deja pasarse: si llega, la deuda cambió).
  DEUDA_CAMBIO: "VENTAS_DEUDA_CAMBIO",
  IMPORTE_SUPERA_LO_ADEUDADO: "VENTAS_DEUDA_CAMBIO",
} as const satisfies Readonly<Record<string, CodigoDeVentas>>;

function motivoDeCobroCorregible(error: unknown): CodigoDeVentas | null {
  const nombre =
    typeof error === "string"
      ? error
      : typeof error === "object" && error !== null
        ? (error as { codigo?: unknown }).codigo
        : undefined;
  return typeof nombre === "string" && Object.hasOwn(CODIGO_DE_COBRO_CORREGIBLE, nombre)
    ? CODIGO_DE_COBRO_CORREGIBLE[nombre as keyof typeof CODIGO_DE_COBRO_CORREGIBLE]
    : null;
}
/**
 * DEC-STK-011: vender sin existencias con el control en `AVISAR` no es un fallo, es un pedido de confirmación: sale como el aviso ya aprobado
 * `STOCK_CONTROL_AVISA` («Va a quedar en negativo. ¿Confirmás?», el mismo de los movimientos de stock y las órdenes de producción). El detalle de los artículos no sale.
 */
const PIDE_CONFIRMAR_EL_NEGATIVO = {
  codigo: "STOCK_CONTROL_AVISA" satisfies CodigoDeStock,
} as const;

const SUPERA_EL_LIMITE = {
  codigo: "VENTAS_SUPERA_EL_LIMITE" satisfies CodigoDeVentas,
} as const;

/** El error tal como lo entiende `aRespuesta`: lo ya público o inesperado pasa igual; el resto del negocio, el genérico. */
export function traducirErrorDeCobrar(error: unknown): unknown {
  if (clasificarError(error).tipo === "PUBLICO") return error;
  // Con el día en cierre o cerrado: los dos avisos aprobados (CD-4), no el genérico.
  const delDia = codigoDeJornada(error);
  if (delDia !== null) return { codigo: delDia };
  // Pasa el límite (sin confirmar ese exceso, o sin la aprobación que pide el límite cero): la hoja vuelve a pedir el cliente y lo dice una sola vez, sin el genérico al lado.
  if (error === "LIMITE_SIN_CONFIRMAR" || error === "EXCEDE_EL_LIMITE") return SUPERA_EL_LIMITE;
  if (error === "SIN_PERMISO_DE_CORTESIA") return rechazoDeCortesia();
  // La caja sin abrir o en cierre al cobrar, y el ticket ya anulado (DEC-PAN-122): cada uno dice qué hacer. El `cajaId` y la sesión del error no salen.
  const delCobro = motivoDeCobroCorregible(error);
  if (delCobro !== null) return { codigo: delCobro };
  if (
    typeof error === "object" &&
    error !== null &&
    (error as { error?: unknown }).error === "EXISTENCIA_NEGATIVA_SIN_CONFIRMAR"
  ) {
    return PIDE_CONFIRMAR_EL_NEGATIVO;
  }
  // Lista blanca de UN error de negocio con texto propio: el comprobante no sale a la pantalla.
  if (
    typeof error === "object" &&
    error !== null &&
    (error as { error?: unknown }).error === "TICKET_CON_COMPROBANTE_VIGENTE"
  ) {
    // Lo que falta ya está en trámite en ARCA: se dice cuánto, no se pide otra nota (dueño, 29/12/2026).
    const restoEnTramite = (error as { restoEnTramite?: unknown }).restoEnTramite;
    if (typeof restoEnTramite === "string") {
      return {
        codigo: "FISCAL_NOTA_EN_TRAMITE" satisfies CodigoFiscal,
        parametros: { importe: restoEnTramite },
      };
    }
    return (error as { acreditadoEnParte?: unknown }).acreditadoEnParte === true
      ? CON_NOTA_PARCIAL
      : CON_FACTURA_VIGENTE;
  }
  // El consumo de habitación que ya está en la factura de la estadía: el mismo aviso aprobado (DEC-CAJ-153).
  if (error === "CONSUMO_FACTURADO") return CON_FACTURA_VIGENTE;
  if (typeof error === "string" && INESPERADOS_DEL_MODULO.has(error)) return error;
  if (
    typeof error === "object" &&
    error !== null &&
    TIPOS_DE_PERSISTENCIA.has(String((error as { tipo?: unknown }).tipo))
  ) {
    return error;
  }
  return GENERICO;
}

/**
 * Lo que tienen en común las acciones de cobrar y anular: leer el pedido, correr el caso de uso o la consulta con el contexto del servidor y traducir el
 * resultado. Un pedido sin la forma pedida es el genérico (no hay un texto por campo); una excepción sale sin detalle y con referencia.
 */
export async function accionDeCobrar<E, S, D>(
  respuesta: DependenciasDeRespuesta,
  crudo: unknown,
  leer: (crudo: unknown) => Resultado<E, ErrorDeEntrada>,
  correr: (entrada: E) => Promise<Resultado<S, unknown>>,
  presentar: (salida: S) => D,
): Promise<Respuesta<D>> {
  const entrada = leer(crudo);
  if (!entrada.ok) return { ok: false, error: errorDeCodigo("CAJA_ACCION_NO_PERMITIDA") };
  try {
    const resultado = await correr(entrada.valor);
    return aRespuesta(
      resultado.ok
        ? resultado
        : errDelRechazo(respuesta, "cobrar", resultado.error, traducirErrorDeCobrar),
      respuesta,
      presentar,
    );
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, respuesta);
  }
}
