import { formatearDecimalFijo } from "../../../primitivas/cantidad/decimal-fijo";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { convertirCantidad } from "../../../primitivas/unidades/convertir-cantidad";
import { UNIDADES, type CodigoDeUnidad } from "../../../primitivas/unidades/unidades";
import {
  llaveDeSaldo,
  leerCantidad,
  loteParaElExcedente,
  ORIGEN_CONCILIACION_DE_TANDA,
  registrarMovimientoEnTx,
  saldoBajoCerradura,
  type LotesDelPedido,
} from "../../stock/publico";
import {
  claveDelAjusteDeConciliacion,
  conciliar,
  detalleDelAjusteDeConciliacion,
} from "../dominio/conciliacion";
import { huellaDeConciliarAlAbrir } from "../dominio/huella";
import type { ConciliacionGuardada, OrdenGuardada } from "../persistencia/modelo";
import type { RespuestaDeConciliacion } from "./abrir-tipos";
import { negada, positiva } from "./cierre-comun";
import type { TxDeProduccion } from "./contrato";
import type { ErrorDeProduccion } from "./errores";

type R<S> = Resultado<S, ErrorDeProduccion>;

const texto = (unidades: bigint): string => formatearDecimalFijo(unidades, 4);

/**
 * La respuesta leída y llevada a la unidad de stock del producto: `null` es «No sé» (también la respuesta ausente). Lista de permitidos: solo `{ tipo: "NO_SE" }` o `{ tipo: "CONTADO", cantidad, unidadId }` con la cantidad en texto
 * decimal exacto de cero en adelante y una unidad conocida; cualquier otra forma es `CONCILIACION_INVALIDA`, y una unidad de otra dimensión, `UNIDAD_DE_LA_CONCILIACION` (g↔kg se convierte, unidad↔gramo no).
 */
export function leerLaRespuesta(
  valor: unknown,
  unidadDeStock: CodigoDeUnidad,
): R<Readonly<{ contado: bigint | null }>> {
  if (valor === undefined || valor === null) return ok({ contado: null });
  if (typeof valor !== "object" || Array.isArray(valor)) return err("CONCILIACION_INVALIDA");
  const dato = valor as Readonly<Record<string, unknown>>;
  if (dato["tipo"] === "NO_SE") return ok({ contado: null });
  if (dato["tipo"] !== "CONTADO") return err("CONCILIACION_INVALIDA");
  const cantidad = leerCantidad(dato["cantidad"], true);
  const unidad = dato["unidadId"];
  if (!cantidad.ok || typeof unidad !== "string" || !Object.hasOwn(UNIDADES, unidad)) {
    return err("CONCILIACION_INVALIDA");
  }
  const enStock = convertirCantidad(cantidad.valor, unidad as CodigoDeUnidad, unidadDeStock);
  if (!enStock.ok) {
    return err(
      enStock.error === "DIMENSION_DISTINTA"
        ? "UNIDAD_DE_LA_CONCILIACION"
        : "CONCILIACION_INVALIDA",
    );
  }
  return ok({ contado: enStock.valor.unidades });
}

/** Una repetición de la apertura (mismo `id`): si ya hay conciliación guardada, la respuesta de ahora tiene que ser la misma; otra respuesta con el mismo `id` es `ID_REUTILIZADO` (no se pisa nada). */
export async function repiteLaConciliacion(
  tx: Pick<TxDeProduccion, "conciliacionesDeTanda">,
  contexto: Pick<ContextoOperativo, "empresaId">,
  ordenId: string,
  respuesta: RespuestaDeConciliacion | undefined,
  unidadDeStock: CodigoDeUnidad,
): Promise<R<null>> {
  const leida = leerLaRespuesta(respuesta, unidadDeStock);
  if (!leida.ok) return leida;
  const guardada = await tx.conciliacionesDeTanda.porOrden(contexto.empresaId, ordenId);
  if (guardada === null) return ok(null);
  const antes =
    guardada.cantidadContada === null ? null : BigInt(guardada.cantidadContada.replace(".", ""));
  return antes === leida.valor.contado ? ok(null) : err("ID_REUTILIZADO");
}

export type ConciliacionHecha = Readonly<{ conciliacion: ConciliacionGuardada }>;

/**
 * Conciliar al reponer (PRO-1), PRIMER paso de abrir una orden NUEVA, dentro de su misma transacción (todo o nada: si algo falla no queda ni la orden, ni la conciliación, ni el ajuste). Orden de las cosas, que importa:
 *  1. se valida la respuesta (antes de tocar nada);
 *  2. se lee el saldo del producto en el depósito de destino BLOQUEÁNDOLO (`FOR UPDATE`): el teórico se calcula DESPUÉS de tomar la cerradura, así dos aperturas del mismo producto a la vez se serializan y la segunda ve
 *     el ajuste de la primera. Con un teórico que no es mayor que cero NO se pregunta ni se guarda nada;
 *  3. la diferencia (teórico − contado) sale del stock (de los lotes de vencimiento MÁS LEJANO primero: el remanente conserva el más cercano) o, si sobra, entra al lote de vencimiento más próximo que exista (nunca se crea un
 *     lote ni una fecha: sin lote donde entrar queda registrada como inconsistencia, sin tocar el stock); «No sé» no mueve nada;
 *  4. se guarda la conciliación (una por orden), con la FOTO del teórico, quién y cuándo.
 * El ajuste NO pasa por `ajustar` (que pide `stock.ajustar`): lo hace el sistema con el permiso de quien abre, acotado a esta conciliación, y la persona nunca lo llama aparte. La tanda nueva se suma DESPUÉS, sobre lo contado.
 */
export async function conciliarAlAbrir(
  tx: TxDeProduccion,
  contexto: ContextoOperativo,
  datos: Readonly<{
    orden: OrdenGuardada;
    unidadDeStock: CodigoDeUnidad;
    respuesta: RespuestaDeConciliacion | undefined;
  }>,
): Promise<R<ConciliacionHecha | null>> {
  const { empresaId } = contexto;
  const { orden } = datos;
  const persona = contexto.personaId;
  if (persona === null) return err("SIN_PERMISO");
  const leida = leerLaRespuesta(datos.respuesta, datos.unidadDeStock);
  if (!leida.ok) return leida;

  const par = { depositoId: orden.depositoDestinoId, articuloId: orden.articuloId };
  const teorico = (await saldoBajoCerradura(tx, contexto, par)).unidades;
  if (teorico <= 0n) return ok(null);

  const c = conciliar(teorico, leida.valor.contado);
  const mover = async (
    cantidad: ReturnType<typeof negada>,
    lotes: LotesDelPedido | undefined,
  ): Promise<R<string>> => {
    if (c.movimiento === "NINGUNO") throw new Error("producción: no hay nada que mover");
    const ajuste = await registrarMovimientoEnTx(tx, contexto, {
      clase: "AJUSTE",
      motivo: "CORRECCION",
      detalle: detalleDelAjusteDeConciliacion(c.movimiento),
      origen: { tipo: ORIGEN_CONCILIACION_DE_TANDA, id: orden.id },
      depositoId: par.depositoId,
      accion: "transformaciones.abrir",
      anulaA: null,
      conteoId: null,
      clave: claveDelAjusteDeConciliacion(orden.id),
      huella: huellaDeConciliarAlAbrir(
        orden.id,
        texto(teorico),
        c.contado === null ? null : texto(c.contado),
      ),
      hechoEn: contexto.ahora,
      fechaDeNegocio: null,
      renglones: [{ ...par, composicionId: null, cantidad }],
      confirmaciones: [],
      lotes,
    });
    if (!ajuste.ok) return ajuste;
    if (ajuste.valor.yaExistia) {
      throw new Error("producción: el ajuste de la conciliación de una orden nueva ya existe");
    }
    return ok(ajuste.valor.movimiento.id);
  };

  let movimientoId: string | null = null;
  if (c.movimiento === "BAJA" && c.diferencia !== null) {
    // La diferencia sale de los lotes de vencimiento más lejano primero: el remanente conserva el más cercano.
    const hecho = await mover(negada(c.diferencia), { sentidoDeLaResta: "LEJANO_PRIMERO" });
    if (!hecho.ok) return hecho;
    movimientoId = hecho.valor;
  } else if (c.movimiento === "ALTA" && c.diferencia !== null) {
    const excedente = positiva(-c.diferencia);
    const destino = await loteParaElExcedente(tx, contexto, par);
    // Sin control de lote el ajuste es por existencia total; con control, entra al lote de vencimiento más próximo, y si no hay ninguno NO se ajusta hacia arriba (queda la inconsistencia registrada).
    if (!destino.conLotes || destino.loteId !== null) {
      const lotes =
        destino.loteId === null
          ? undefined
          : {
              destinoDeLaSuma: new Map([
                [llaveDeSaldo(par.depositoId, par.articuloId), destino.loteId],
              ]),
            };
      const hecho = await mover(excedente, lotes);
      if (!hecho.ok) return hecho;
      movimientoId = hecho.valor;
    }
  }
  const guardada = await tx.conciliacionesDeTanda.insertar(empresaId, {
    ordenId: orden.id,
    productoId: orden.productoId,
    articuloId: orden.articuloId,
    composicionId: orden.composicionId,
    depositoId: par.depositoId,
    unidadId: datos.unidadDeStock,
    saldoTeorico: texto(teorico),
    respuesta: c.respuesta,
    cantidadContada: c.contado === null ? null : texto(c.contado),
    diferencia: c.diferencia === null ? null : texto(c.diferencia),
    estado:
      c.respuesta === "NO_SE" || (c.movimiento !== "NINGUNO" && movimientoId === null)
        ? "PENDIENTE"
        : "CONCILIADA",
    movimientoId,
    registradaPor: persona,
    registradaEn: contexto.ahora,
  });
  return ok({ conciliacion: guardada });
}
