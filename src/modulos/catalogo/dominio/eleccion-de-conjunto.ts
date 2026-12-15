import { precioUnitarioDesdeTexto } from "../../../primitivas/dinero/precio-unitario";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ComponenteDeConjunto } from "./conjuntos";
import type { OpcionId } from "./identificadores";

/**
 * Lo que pide quien toma el pedido de un combo, contra el contenido de la versión vigente (E8 §3.4 y §11.2). Funciones PURAS: qué unidad corresponde a cada
 * `(posición, unidad)`, la alícuota única de la línea (restricción B, DEC-VEN-110) y si hay con qué repartir el precio. Lo que exige la base (que el elegido exista,
 * se venda, tenga precio, no esté oculto) lo mira el caso de uso con `elegiblesDeLugar` y la cotización de cada unidad.
 * Previene: una línea de combo con un lugar sin elegir, con dos elecciones para la misma unidad o con un plato que la promoción no incluye.
 */

/** Una elección de la pantalla: una por cada `(posición, unidad)` del contenido. En un lugar fijo no se manda producto. */
export type EleccionPedida = Readonly<{
  posicion: number;
  unidad: number;
  productoId: string | null;
  /** Las opciones que elige el cliente (nunca la medida: la fija la promoción). */
  opcionIds: readonly string[];
}>;

/** Una unidad del combo ya resuelta contra el contenido: el producto, la medida fija y las opciones predefinidas por la promoción. */
export type UnidadPedida = Readonly<{
  posicion: number;
  unidad: number;
  lugar: ComponenteDeConjunto;
  productoId: string;
  varianteOpcionId: OpcionId | null;
  predefinidas: readonly OpcionId[];
  opcionIds: readonly string[];
}>;

export type ErrorDeEleccion =
  | Readonly<{ error: "CONJUNTO_SIN_CONTENIDO" }>
  | Readonly<{ error: "ELECCION_INCOMPLETA"; posicion: number; unidad: number }>
  | Readonly<{ error: "ELECCION_INVALIDA"; posicion: number; unidad: number }>;

const clave = (posicion: number, unidad: number) => `${posicion}:${unidad}`;

/**
 * Cada `(posición, unidad)` del contenido (posición = lugar en la lista desde 1; unidad de 1 a la cantidad del lugar) con su elección, en ese orden. Falta una:
 * `ELECCION_INCOMPLETA`; una que no corresponde a ninguna unidad, repetida, con producto en un lugar fijo o con un plato fuera de la lista: `ELECCION_INVALIDA`.
 */
export function resolverElecciones(
  componentes: readonly ComponenteDeConjunto[],
  elecciones: readonly EleccionPedida[],
): Resultado<UnidadPedida[], ErrorDeEleccion> {
  if (componentes.length === 0) return err({ error: "CONJUNTO_SIN_CONTENIDO" });
  const porClave = new Map<string, EleccionPedida>();
  for (const e of elecciones) {
    const k = clave(e.posicion, e.unidad);
    const lugar = componentes[e.posicion - 1];
    // Una posición que no es un entero no indexa ningún lugar (`lugar` sale `undefined`); la unidad sí se mira: «1,5» cabe entre 1 y 2.
    const fuera =
      !Number.isInteger(e.unidad) ||
      lugar === undefined ||
      e.unidad < 1 ||
      e.unidad > lugar.cantidad;
    if (fuera || porClave.has(k)) {
      return err({ error: "ELECCION_INVALIDA", posicion: e.posicion, unidad: e.unidad });
    }
    porClave.set(k, e);
  }
  const unidades: UnidadPedida[] = [];
  for (const [i, lugar] of componentes.entries()) {
    const posicion = i + 1;
    for (let unidad = 1; unidad <= lugar.cantidad; unidad++) {
      const e = porClave.get(clave(posicion, unidad));
      const invalida = err({ error: "ELECCION_INVALIDA" as const, posicion, unidad });
      if (e === undefined) return err({ error: "ELECCION_INCOMPLETA", posicion, unidad });
      if (lugar.tipo === "FIJO") {
        if (e.productoId !== null) return invalida;
        unidades.push({
          posicion,
          unidad,
          lugar,
          productoId: lugar.productoId,
          varianteOpcionId: lugar.varianteOpcionId,
          predefinidas: [],
          opcionIds: e.opcionIds,
        });
        continue;
      }
      if (e.productoId === null) return err({ error: "ELECCION_INCOMPLETA", posicion, unidad });
      const plato =
        lugar.platos.length === 0
          ? { varianteOpcionId: null, opcionIds: [] }
          : lugar.platos.find((p) => p.productoId === e.productoId);
      if (plato === undefined) return invalida;
      unidades.push({
        posicion,
        unidad,
        lugar,
        productoId: e.productoId,
        varianteOpcionId: plato.varianteOpcionId,
        predefinidas: plato.opcionIds,
        opcionIds: e.opcionIds,
      });
    }
  }
  return ok(unidades);
}

/** Lo que de cada unidad cotizada decide la línea: su alícuota y su precio de lista (el peso del reparto; `"0"` si no tiene precio). */
export type UnidadParaLaLinea = Readonly<{ alicuota: string; precioDeLista: string }>;

export type ErrorDeLineaDeConjunto =
  "CONJUNTO_CON_ALICUOTAS_DISTINTAS" | "CONJUNTO_SIN_PRECIOS_DE_REFERENCIA";

/**
 * La alícuota de la línea del combo: la de TODAS sus unidades (restricción B, DEC-VEN-110: mientras el contador no confirme el reparto por alícuota, PP-1); dos
 * distintas: `CONJUNTO_CON_ALICUOTAS_DISTINTAS`. Con un precio del combo mayor que cero y ninguna unidad con precio de lista no hay con qué repartirlo (§3.2):
 * `CONJUNTO_SIN_PRECIOS_DE_REFERENCIA`. Previene: facturar un combo con una alícuota que no es la de lo que lleva, o uno que nadie puede repartir.
 */
export function alicuotaDeLaLinea(
  precioDelCombo: string,
  unidades: readonly UnidadParaLaLinea[],
): Resultado<string, ErrorDeLineaDeConjunto> {
  const [primera] = unidades;
  if (primera === undefined) return err("CONJUNTO_SIN_PRECIOS_DE_REFERENCIA");
  if (unidades.some((u) => u.alicuota !== primera.alicuota)) {
    return err("CONJUNTO_CON_ALICUOTAS_DISTINTAS");
  }
  const cero = (texto: string) => precioUnitarioDesdeTexto(texto).unidades === 0n;
  if (!cero(precioDelCombo) && unidades.every((u) => cero(u.precioDeLista))) {
    return err("CONJUNTO_SIN_PRECIOS_DE_REFERENCIA");
  }
  return ok(primera.alicuota);
}

/** Una unidad ya sellada en la línea: el producto y TODAS sus opciones (las predefinidas por la promoción y las del cliente). */
export type UnidadSelladaParaHuella = Readonly<{
  posicion: number;
  unidad: number;
  productoId: string;
  opcionIds: readonly string[];
}>;

/**
 * Lo que pidió quien tomó el pedido, reconstruido de una línea ya sellada y del contenido de SU versión (de solo inserción): en un lugar fijo no hay producto
 * pedido, y las opciones del cliente son las selladas menos las que predefine la promoción para ese plato. Con esto y `huellaDeLineaDeConjunto` se decide si un
 * reintento es la misma línea. Un lugar que la versión no tiene no se inventa: devuelve `null` (la línea no es de esa versión).
 */
export function eleccionesDeUnaLineaSellada(
  componentes: readonly ComponenteDeConjunto[],
  unidades: readonly UnidadSelladaParaHuella[],
): EleccionPedida[] | null {
  const salida: EleccionPedida[] = [];
  for (const u of unidades) {
    const lugar = componentes[u.posicion - 1];
    if (lugar === undefined) return null;
    // Un lugar fijo no tiene platos ni opciones predefinidas; un plato que la lista no nombra, tampoco.
    const predefinidas: readonly string[] | undefined =
      lugar.tipo === "FIJO"
        ? undefined
        : lugar.platos.find((p) => p.productoId === u.productoId)?.opcionIds;
    salida.push({
      posicion: u.posicion,
      unidad: u.unidad,
      productoId: lugar.tipo === "FIJO" ? null : u.productoId,
      opcionIds: u.opcionIds.filter((o) => predefinidas?.includes(o) !== true),
    });
  }
  return salida;
}
