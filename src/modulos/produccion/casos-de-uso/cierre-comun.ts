import type { ClaveAccion } from "../../../capacidades/modulos/catalogo";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { PersonaId } from "../../../primitivas/identificadores/marca";
import { cantidadATexto, type Cantidad } from "../../../primitivas/cantidad/cantidad";
import { cantidadConSignoDesdeTexto } from "../../../primitivas/cantidad/con-signo";
import {
  formatearDecimalFijo,
  parsearDecimalFijo,
} from "../../../primitivas/cantidad/decimal-fijo";
import { precioUnitarioDesdeTexto } from "../../../primitivas/dinero/precio-unitario";
import { ok, type Resultado } from "../../../primitivas/resultado/resultado";
import {
  llaveDeSaldo,
  MOTIVO_CONSUMO_DE_TRANSFORMACION,
  MOTIVO_PRODUCTO_DE_TRANSFORMACION,
  ORIGEN_TRANSFORMACION,
  registrarMovimientoEnTx,
  sePideLote,
  type ControlDeStock,
  type LoteDeEntrada,
} from "../../stock/publico";
import { costearOrden } from "../dominio/costo-de-orden";
import { mermaDeLote } from "../dominio/esperados";
import type { OrdenGuardada } from "../persistencia/modelo";
import type { TxDeProduccion } from "./contrato";
import type { ErrorDeProduccion } from "./errores";

export type ConsumoRealDeEntrada = Readonly<{
  productoId: string;
  /** Texto decimal exacto, de cero en adelante (cero: no se usó), en `unidadId`. */
  cantidadReal: string;
  unidadId: string;
}>;

export type EntradaDeCerrarOrden = Readonly<{
  ordenId: string;
  /** La clave de la pantalla (UUID, D136): con la misma huella es el mismo cierre. */
  clave: string;
  /** Lo que realmente se obtuvo (texto decimal exacto, mayor que cero), en `unidadId`. */
  obtenido: string;
  unidadId: string;
  /** El vencimiento del lote del producto (`AAAA-MM-DD`); lo exige un artículo con control `LOTE_Y_VENCIMIENTO`. */
  vence?: string | null | undefined;
  /** Lo real de cada ingrediente de la orden (los que no vienen valen cero). */
  consumos: readonly ConsumoRealDeEntrada[];
  confirmaciones?: readonly string[] | undefined;
}>;

export type SalidaDeCerrarOrden = Readonly<{
  /** El código del lote del producto (`OP-<número>`), o `null` si el artículo no lleva control de lote. */
  lote: string | null;
  /** Costo congelado por unidad (6 decimales), o `null` si algún ingrediente no tenía costo. */
  costoUnitario: string | null;
  costoEstado: "SIN_COSTO" | "DEFINITIVO";
  /** `esperado − obtenido`, texto decimal (negativo si se obtuvo de más). */
  mermaDeLote: string;
  /** Los ingredientes que quedaron en negativo porque el control lo permitió (cada uno auditado en el libro). */
  excepciones: readonly Readonly<{ productoId: string; existenciaResultante: string }>[];
  yaExistia: boolean;
}>;

/** Auxiliares del cierre de una orden (cuentas de cantidades y la salida), aparte para que `cerrar-orden.ts` quede bajo el tope de líneas. */

/** El código del lote que fabrica una orden (la identidad del lote es el código: una orden, un lote). */
export const codigoDeLoteDeOrden = (numero: number): string => `OP-${numero}`;

export function mermaYSalida(
  orden: OrdenGuardada,
  lote: string | null,
  excepciones: SalidaDeCerrarOrden["excepciones"],
  yaExistia: boolean,
): SalidaDeCerrarOrden {
  const esperado = cantidadConSignoDesdeTexto(orden.cantidadEsperada);
  const obtenido = cantidadConSignoDesdeTexto(orden.cantidadObtenida ?? "0");
  if (!esperado.ok || !obtenido.ok)
    throw new RangeError("producción: cantidad de la orden inválida");
  return {
    lote,
    costoUnitario: orden.costoUnitario,
    costoEstado: orden.costoEstado ?? "SIN_COSTO",
    mermaDeLote: formatearDecimalFijo(
      mermaDeLote(esperado.valor.unidades, obtenido.valor.unidades),
      4,
    ),
    excepciones,
    yaExistia,
  };
}

/** Una cantidad con signo positiva (la entrada suma) desde unidades mínimas. */
export function positiva(unidades: bigint) {
  const c = cantidadConSignoDesdeTexto(formatearDecimalFijo(unidades, 4));
  if (!c.ok) throw new RangeError("producción: cantidad del producto inválida");
  return c.valor;
}

/** Una cantidad con signo (la salida resta) desde unidades mínimas: por el texto, que es como la entiende la primitiva. */
export function negada(unidades: bigint) {
  const c = cantidadConSignoDesdeTexto(`-${formatearDecimalFijo(unidades, 4)}`);
  if (!c.ok) throw new RangeError("producción: cantidad de consumo inválida");
  return c.valor;
}

const ESCALA_DEL_COSTO = 6;

/** Lo que necesitan los pasos que descuentan, producen y cierran una orden: lo comparten cerrar (con lo real que carga la persona) y abrir (con lo esperado de la receta). */
export type PedidoDeLosPasosDelCierre = Readonly<{
  /** La orden ABIERTA que se va a cerrar (con su número ya asignado por la base). */
  orden: OrdenGuardada;
  /** El permiso con el que la persona hizo esto: queda en el libro de stock (`transformaciones.cerrar` o `transformaciones.abrir`). El caso de uso ya lo autorizó. */
  accion: ClaveAccion;
  /** La persona que cierra (`cerradaPor`). */
  persona: PersonaId;
  clave: string;
  huellaDelConsumo: string;
  huellaDelProducto: string;
  /** Lo que se descuenta, en la unidad de stock de cada insumo (mayor que cero). */
  aConsumir: readonly Readonly<{ articuloId: string; unidades: bigint }>[];
  confirmaciones: readonly ControlDeStock[];
  /** Lo obtenido, en la unidad de stock del producto (mayor que cero). */
  obtenidoEnStock: Cantidad;
  vence: string | null;
  /** Lo real de cada renglón guardado de la orden, por su número. */
  reales: readonly Readonly<{ numero: number; unidades: bigint }>[];
}>;

export type ResultadoDeLosPasosDelCierre = Readonly<{
  cerrada: OrdenGuardada;
  /** El código del lote del producto (`OP-<número>`), o `null` si el artículo no lleva control de lote. */
  lote: string | null;
  excepciones: readonly Readonly<{ productoId: string; existenciaResultante: string }>[];
}>;

/**
 * Los pasos comunes de una orden que entra al stock (E6 §3.2 y §3.3), dentro de la transacción del llamador: 1) el consumo (`SALIDA CONSUMO_DE_TRANSFORMACION`, origen
 * `TRANSFORMACION:<orden>`, FEFO, control de existencia negativa bajo el bloqueo del saldo); 2) el costo = Σ lo consumido × el costo del libro de ese consumo ÷ lo obtenido,
 * redondeado UNA vez (`SIN_COSTO` si algún insumo no tenía); 3) el producto (`ENTRADA PRODUCTO_DE_TRANSFORMACION`, destino, lote `OP-<número>` con el vencimiento, el costo declarado);
 * 4) lo real de cada renglón y 5) la orden pasa a `CERRADA` (la base exige los dos movimientos en la misma transacción). NO autoriza ni audita: lo hace quien llama.
 * Una regla, un lugar: la usan `cerrarOrden` y `abrirOrden` (DEC-PRO-107).
 */
export async function pasosDelCierre(
  tx: TxDeProduccion,
  contexto: ContextoOperativo,
  p: PedidoDeLosPasosDelCierre,
): Promise<Resultado<ResultadoDeLosPasosDelCierre, ErrorDeProduccion>> {
  const { empresaId } = contexto;
  const { orden } = p;
  // ---- 1) el consumo ----
  const consumo = await registrarMovimientoEnTx(tx, contexto, {
    clase: "SALIDA",
    motivo: MOTIVO_CONSUMO_DE_TRANSFORMACION,
    detalle: null,
    origen: { tipo: ORIGEN_TRANSFORMACION, id: orden.id },
    depositoId: orden.depositoId,
    accion: p.accion,
    anulaA: null,
    conteoId: null,
    clave: p.clave,
    huella: p.huellaDelConsumo,
    hechoEn: contexto.ahora,
    fechaDeNegocio: null,
    renglones: p.aConsumir.map((r) => ({
      depositoId: orden.depositoId,
      articuloId: r.articuloId,
      composicionId: null,
      cantidad: negada(r.unidades),
    })),
    confirmaciones: p.confirmaciones,
  });
  if (!consumo.ok) return consumo;
  if (consumo.valor.yaExistia)
    throw new Error("producción: el consumo de una orden abierta ya existe");

  // ---- 2) el costo congelado ----
  const renglonesDelLibro = await tx.movimientosDeStock.renglonesDe(
    empresaId,
    consumo.valor.movimiento.id,
  );
  const costosDelLibro = await tx.costosDeStock.costosDeRenglones(
    empresaId,
    consumo.valor.movimiento.id,
  );
  const costeados = renglonesDelLibro.map((r) => {
    const u = cantidadConSignoDesdeTexto(r.cantidad);
    if (!u.ok) throw new RangeError("producción: cantidad del libro inválida");
    const costo = costosDelLibro.get(r.numero);
    return {
      unidades: -u.valor.unidades,
      costoUnitario:
        costo?.estado === "DEFINITIVO" && costo.costoUnitario !== null
          ? parsearDecimalFijo(costo.costoUnitario, ESCALA_DEL_COSTO, "costo")
          : null,
    };
  });
  const costo = costearOrden(costeados, p.obtenidoEnStock.unidades);
  // Un costo en cero no se declara (la entrada exige costo mayor que cero): el producto nace sin costo, nunca con cero.
  const costoTexto =
    costo.estado === "DEFINITIVO" && costo.costoUnitario > 0n
      ? formatearDecimalFijo(costo.costoUnitario, ESCALA_DEL_COSTO)
      : null;

  // ---- 3) el producto, con su lote ----
  const control = (await tx.lotesDeStock.controlesDe(empresaId, [orden.articuloId])).get(
    orden.articuloId,
  );
  // Con la función de lotes apagada no se pide lote ni vencimiento: la tanda entra al «sin asignar» (DEC-STK-043).
  const llevaLote = control?.activo === true && (await sePideLote(tx, contexto));
  const lotes: readonly LoteDeEntrada[] | undefined = llevaLote
    ? [
        {
          codigo: codigoDeLoteDeOrden(orden.numero),
          ...(p.vence === null ? {} : { fechaDeVencimiento: p.vence }),
          cantidad: cantidadATexto(p.obtenidoEnStock),
        },
      ]
    : undefined;
  const producto = await registrarMovimientoEnTx(tx, contexto, {
    clase: "ENTRADA",
    motivo: MOTIVO_PRODUCTO_DE_TRANSFORMACION,
    detalle: null,
    origen: { tipo: ORIGEN_TRANSFORMACION, id: orden.id },
    depositoId: orden.depositoDestinoId,
    accion: p.accion,
    anulaA: null,
    conteoId: null,
    clave: `${p.clave}-producto`,
    huella: p.huellaDelProducto,
    hechoEn: contexto.ahora,
    fechaDeNegocio: null,
    renglones: [
      {
        depositoId: orden.depositoDestinoId,
        articuloId: orden.articuloId,
        composicionId: null,
        cantidad: positiva(p.obtenidoEnStock.unidades),
      },
    ],
    confirmaciones: [],
    costos:
      costoTexto === null
        ? new Map()
        : new Map([
            [
              llaveDeSaldo(orden.depositoDestinoId, orden.articuloId),
              precioUnitarioDesdeTexto(costoTexto),
            ],
          ]),
    ...(lotes === undefined
      ? {}
      : {
          lotes: {
            entradas: new Map([[llaveDeSaldo(orden.depositoDestinoId, orden.articuloId), lotes]]),
          },
        }),
  });
  if (!producto.ok) return producto;
  const loteDelProducto =
    lotes === undefined
      ? null
      : ((await tx.lotesDeStock.renglonesDeLoteDe(empresaId, producto.valor.movimiento.id))[0]
          ?.loteId ?? null);

  // ---- 4) y 5) lo real de cada renglón y, recién ahora, la orden ----
  for (const r of p.reales) {
    await tx.ordenesDeProduccion.cargarReal(
      empresaId,
      orden.id,
      r.numero,
      formatearDecimalFijo(r.unidades, 4),
    );
  }
  const cerrada = await tx.ordenesDeProduccion.cerrar(empresaId, orden.id, {
    cantidadObtenida: cantidadATexto(p.obtenidoEnStock),
    loteId: loteDelProducto,
    vence: p.vence,
    costoUnitario: costoTexto,
    costoEstado: costoTexto === null ? "SIN_COSTO" : "DEFINITIVO",
    movimientoDeConsumoId: consumo.valor.movimiento.id,
    movimientoDeProductoId: producto.valor.movimiento.id,
    cerradaPor: p.persona,
    cerradaEn: contexto.ahora,
  });
  return ok({
    cerrada,
    lote: lotes === undefined ? null : codigoDeLoteDeOrden(orden.numero),
    excepciones: consumo.valor.excepciones.map((e) => ({
      productoId: e.productoId,
      existenciaResultante: e.existenciaResultante,
    })),
  });
}
