import type { ClaveAccion } from "../../../capacidades/modulos/catalogo";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { fichaDeFacturaSeparadaDentro } from "./lectura-de-factura";
import { alcanzaParaVerElGasto } from "../dominio/alcance-del-gasto";
import type { ObjetivoDeAdjunto } from "../persistencia/repositorio-de-adjuntos";
import { esUuid } from "../dominio/identificadores";
import { autorizar, exigirAlcanceDelComprobante } from "./comun";
import { DECLARACIONES_DE_ADJUNTOS } from "./declaraciones-de-adjuntos";
import type { DependenciasDeCompras, TxDeCompras, TxDeConsultasDeCompras } from "./contrato";
import type { ErrorDeCompras } from "./errores";
import { alcanceDelPagoExistente } from "./pago-a-cuenta-comun";

/**
 * LA GUARDA DE LOS ADJUNTOS: el ÚNICO lugar donde se decide quién puede adjuntar, anular y ver los archivos de una factura o de un pago (dueño, 16/12/2026, «aprobó mi propuesta»; DEC-COM-192). Cambiar la regla es cambiar este archivo.
 *  · ADJUNTAR o ANULAR un adjunto de una FACTURA: quien tiene el permiso de cargar esa factura y el mismo alcance (una factura común: `comprobantes_de_proveedor.registrar` y las sucursales de su recepción; un GASTO:
 *    además `gastos.registrar` y todas las sucursales de su imputación, como operarlo). Sin permiso nuevo de escritura.
 *  · ADJUNTAR o ANULAR un adjunto de un PAGO: quien declara el pago (`comprobantes_de_proveedor.pagar`) y el alcance de los centros de costo del pago (el mismo con que se anula).
 *  · VER (la lista y bajar el archivo): como ver la factura. Una factura común: `comprobantes_de_proveedor.ver` y sus sucursales; una factura de la empresa (sin recepción), quien ya ve su detalle (DEC-COM-203). Un GASTO repartido: `gastos.ver` y la regla de DEC-COM-177 (la administración y el
 *    encargado de cada sucursal incluida; el recepcionista no, porque el permiso no es suyo). Un PAGO: `comprobantes_de_proveedor.pagar` y alcance sobre TODAS las sucursales (SUPUESTO (DEC-COM-195), como el resto de las lecturas de
 *    pagos de Compras: falla cerrado; si hace falta el alcance por centros de costo también al leer, es agregar la lectura del libro a las consultas).
 * Falla cerrado: un objetivo que no existe en la empresa es «no encontrado», nunca un permiso concedido. Nada viene del navegador: ni el permiso, ni la sucursal, ni de qué empresa es el objetivo.
 */

type R<S> = Resultado<S, ErrorDeCompras>;

/** Las acciones que se suman a la declarada del caso de uso, según el objetivo y qué se hace con él. Una sola tabla. */
function accionesSumadas(
  objetivo: ObjetivoDeAdjunto,
  esGasto: boolean,
  modo: "ESCRIBIR" | "VER",
): readonly ClaveAccion[] {
  if (objetivo.tipo === "PAGO") return ["comprobantes_de_proveedor.pagar"];
  if (esGasto) return [modo === "ESCRIBIR" ? "gastos.registrar" : "gastos.ver"];
  return [];
}

/**
 * El permiso y el alcance para ESCRIBIR (adjuntar o anular) sobre un objetivo. `autorizar` ya corrió con la acción declarada del caso de uso; esto suma las del objetivo y mira el alcance. Devuelve el objetivo (con su
 * identificador validado) o por qué no.
 */
export async function exigirAccesoParaEscribir(
  tx: TxDeCompras,
  contexto: ContextoOperativo,
  dependencias: DependenciasDeCompras,
  objetivo: ObjetivoDeAdjunto,
): Promise<R<null>> {
  const { empresaId } = contexto;
  if (!esUuid(objetivo.id)) return err("IDENTIFICADOR_INVALIDO");
  if (objetivo.tipo === "PAGO") {
    const pago = await tx.pagosACuentaDeProveedor.obtener(empresaId, objetivo.id);
    if (pago === null || pago.anulaA !== null) return err("PAGO_NO_ENCONTRADO");
    const permiso = await autorizar(tx, contexto, dependencias.reglas, [
      "comprobantes_de_proveedor.pagar",
    ]);
    if (!permiso.ok) return permiso;
    if ((await tx.pagosACuentaDeProveedor.espejoDe(empresaId, pago.id)) !== null)
      return err("PAGO_YA_ANULADO");
    return alcanceDelPagoExistente(tx, contexto, dependencias, pago.id);
  }
  const comprobante = await tx.comprobantesDeProveedor.obtener(empresaId, objetivo.id);
  if (comprobante === null) return err("COMPROBANTE_NO_ENCONTRADO");
  return exigirEscrituraSobreFactura(tx, contexto, comprobante, (acciones) =>
    autorizar(tx, contexto, dependencias.reglas, acciones),
  );
}

type Exigir = (
  acciones: readonly [ClaveAccion, ...ClaveAccion[]],
) => Promise<Resultado<null, ErrorDeCompras>>;

/** Lo que se le pide a una factura que YA existe para escribir sus adjuntos. Una sola regla: la usan la escritura y la lectura que decide si se muestran «Subir archivo» y «Anular». */
async function exigirEscrituraSobreFactura(
  tx: Pick<TxDeCompras, "autorizacion" | "comprobantesDeProveedor" | "recepciones" | "gastos">,
  contexto: ContextoOperativo,
  comprobante: Readonly<{ id: string; estado: string }>,
  exigir: Exigir,
): Promise<R<null>> {
  if (comprobante.estado === "ANULADO") return err("COMPROBANTE_ANULADO");
  const esGasto = (await tx.gastos.periodoDe(contexto.empresaId, comprobante.id)) !== null;
  const [primera, ...resto] = accionesSumadas(
    { tipo: "COMPROBANTE", id: comprobante.id },
    esGasto,
    "ESCRIBIR",
  );
  if (primera !== undefined) {
    const permiso = await exigir([primera, ...resto]);
    if (!permiso.ok) return permiso;
  }
  const alcance = await exigirAlcanceDelComprobante(tx, contexto, comprobante.id);
  return alcance.ok ? ok(null) : alcance;
}

/** Lo que las consultas necesitan de la transacción y del guard para decidir si se VE un objetivo. */
export type LecturaDeObjetivo = Readonly<{
  tx: TxDeConsultasDeCompras;
  contexto: ContextoOperativo;
  /** Pide al guard esas acciones SUMADAS a la declarada (la consulta ya pidió la suya al abrir la transacción). */
  exigir: (
    acciones: readonly [ClaveAccion, ...ClaveAccion[]],
  ) => Promise<Resultado<null, ErrorDeCompras>>;
}>;

/**
 * Si quien mira puede subir y anular en esta FACTURA, con la misma regla de la escritura (no autoriza nada: la escritura la vuelve a exigir). Un pago da `false`: hoy no tiene pantalla de adjuntos (deny by default).
 * SUPUESTO (Padre, 24/12/2026; DEC-COM-245): una factura sin recepción exige todas las sucursales; el Empleado solo ve y baja.
 */
export async function puedeEscribirEnLaFactura(
  lectura: LecturaDeObjetivo,
  objetivo: ObjetivoDeAdjunto,
): Promise<boolean> {
  const { tx, contexto, exigir } = lectura;
  if (objetivo.tipo !== "COMPROBANTE" || !esUuid(objetivo.id)) return false;
  const comprobante = await tx.comprobantesDeProveedor.obtener(contexto.empresaId, objetivo.id);
  if (comprobante === null) return false;
  const declarada = await exigir([DECLARACIONES_DE_ADJUNTOS.pedirSubidaDeAdjunto.accion]);
  if (!declarada.ok) return false;
  return (await exigirEscrituraSobreFactura(tx, contexto, comprobante, exigir)).ok;
}

/** El permiso y el alcance para VER (listar y bajar) los adjuntos de un objetivo. Las consultas la llaman dentro de su transacción de solo lectura. */
export async function exigirAccesoParaVer(
  lectura: LecturaDeObjetivo,
  objetivo: ObjetivoDeAdjunto,
): Promise<R<null>> {
  const { tx, contexto, exigir } = lectura;
  const { empresaId } = contexto;
  if (!esUuid(objetivo.id)) return err("IDENTIFICADOR_INVALIDO");
  if (objetivo.tipo === "PAGO") {
    const pago = await tx.pagosACuentaDeProveedor.obtener(empresaId, objetivo.id);
    if (pago === null || pago.anulaA !== null) return err("PAGO_NO_ENCONTRADO");
    const permiso = await exigir(["comprobantes_de_proveedor.pagar"]);
    if (!permiso.ok) return permiso;
    return (await tx.autorizacion.sucursalesDelActor(contexto)) === "TODAS"
      ? ok(null)
      : err("SUCURSAL_FUERA_DE_ALCANCE");
  }
  const comprobante = await tx.comprobantesDeProveedor.obtener(empresaId, objetivo.id);
  if (comprobante === null) return err("COMPROBANTE_NO_ENCONTRADO");
  const esGasto = (await tx.gastos.periodoDe(empresaId, comprobante.id)) !== null;
  const sumadas = accionesSumadas(objetivo, esGasto, "VER");
  const [primera, ...resto] = sumadas;
  if (primera !== undefined) {
    const permiso = await exigir([primera, ...resto]);
    if (!permiso.ok) return permiso;
  }
  const alcance = await tx.autorizacion.sucursalesDelActor(contexto);
  if (esGasto) {
    const vigente = await tx.gastos.imputacionVigenteDe(empresaId, comprobante.id);
    return alcanzaParaVerElGasto(alcance, vigente.filas)
      ? ok(null)
      : err("SUCURSAL_FUERA_DE_ALCANCE");
  }
  const recepcionId = await tx.comprobantesDeProveedor.recepcionIdDe(empresaId, comprobante.id);
  if (alcance === "TODAS") return ok(null);
  if (recepcionId === null) {
    // Una factura «de la empresa» (recepción separada) no tiene sucursal: la ve quien ya la ve en su pantalla (la misma regla del detalle: la cargó, o recibió lo de ella en su alcance) (DEC-COM-203). Cualquier otra sin recepción queda cerrada.
    const ficha = await fichaDeFacturaSeparadaDentro(tx, contexto, {
      comprobanteId: comprobante.id,
    });
    return ficha.ok && ficha.valor !== null ? ok(null) : err("SUCURSAL_FUERA_DE_ALCANCE");
  }
  const recepcion = await tx.recepciones.obtener(empresaId, recepcionId);
  return recepcion !== null && alcance.some((id) => id === recepcion.sucursalId)
    ? ok(null)
    : err("SUCURSAL_FUERA_DE_ALCANCE");
}
