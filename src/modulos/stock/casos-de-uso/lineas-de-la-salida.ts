import type { ContextoOperativo } from "../../../contexto/contexto";
import { cantidadDesdeTexto } from "../../../primitivas/cantidad/cantidad";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { esUnidadConocida } from "../dominio/composicion";
import type { ConsumoDeOpcion, OpcionElegida, VarianteElegida } from "../dominio/explosion";
import type { ErrorDeStock } from "./errores";
import { soloUuids, unidadConocida } from "./lectura-de-venta";
import { MAXIMO_DE_RENGLONES, leerCantidad, leerId } from "./movimientos-comun";
import type { TxDeLecturaDeStock } from "./tipos-de-puertos";

type R<S> = Resultado<S, ErrorDeStock>;

export type LineaLeida = Readonly<{
  renglon?: string | undefined;
  posicion: number;
  productoId: string;
  cantidad: ReturnType<typeof cantidadDesdeTexto>;
  unidadDeVentaId: ReturnType<typeof unidadConocida>;
  varianteId: string | null;
  opcionIds: readonly string[];
}>;

/**
 * Las líneas del ticket con su forma comprobada: 1 a `MAXIMO_DE_RENGLONES`, posición entera desde 1 sin repetir, producto y versiones UUID,
 * cantidad mayor que cero, unidad conocida y ninguna opción repetida en la línea. `RENGLONES_INVALIDOS` si la lista o una posición no sirve.
 */
/** `<id de la línea de la cuenta>:<unidad>` (la unidad distingue las de un combo; una línea común es la 0). */
const esRenglon = (texto: string): boolean => {
  const [linea, unidad, ...resto] = texto.split(":");
  return resto.length === 0 && leerId(linea) !== null && /^[0-9]{1,4}$/.test(unidad ?? "");
};

export function leerLineas(valor: unknown): R<readonly LineaLeida[]> {
  if (!Array.isArray(valor) || valor.length === 0 || valor.length > MAXIMO_DE_RENGLONES) {
    return err("RENGLONES_INVALIDOS");
  }
  const posiciones = new Set<number>();
  const lineas: LineaLeida[] = [];
  for (const crudo of valor as unknown[]) {
    const linea = (typeof crudo === "object" && crudo !== null ? crudo : {}) as Record<
      string,
      unknown
    >;
    const posicion = linea["posicion"];
    if (
      typeof posicion !== "number" ||
      !Number.isSafeInteger(posicion) ||
      posicion < 1 ||
      posiciones.has(posicion)
    ) {
      return err("RENGLONES_INVALIDOS");
    }
    posiciones.add(posicion);
    const productoId = leerId(linea["productoId"]);
    if (productoId === null) return err("PRODUCTO_NO_ENCONTRADO");
    const cantidad = leerCantidad(linea["cantidad"]);
    if (!cantidad.ok) return cantidad;
    const unidad = linea["unidadDeVentaId"];
    if (typeof unidad !== "string" || !esUnidadConocida(unidad)) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    const varianteCruda = linea["varianteVersionDeOpcionId"];
    const varianteId =
      varianteCruda === undefined || varianteCruda === null ? null : leerId(varianteCruda);
    if (varianteCruda !== undefined && varianteCruda !== null && varianteId === null) {
      return err("VERSION_DE_OPCION_NO_ENCONTRADA");
    }
    const opciones = linea["opciones"];
    if (!Array.isArray(opciones)) return err("RENGLONES_INVALIDOS");
    const opcionIds: string[] = [];
    for (const opcion of opciones as unknown[]) {
      const id = leerId(
        typeof opcion === "object" && opcion !== null
          ? (opcion as Record<string, unknown>)["versionDeOpcionId"]
          : undefined,
      );
      if (id === null) return err("VERSION_DE_OPCION_NO_ENCONTRADA");
      opcionIds.push(id);
    }
    if (new Set(opcionIds).size !== opcionIds.length) return err("RENGLONES_INVALIDOS");
    const renglon = linea["renglon"];
    if (renglon !== undefined && (typeof renglon !== "string" || !esRenglon(renglon))) {
      return err("RENGLONES_INVALIDOS");
    }
    lineas.push({
      ...(renglon === undefined ? {} : { renglon }),
      posicion,
      productoId,
      cantidad: cantidad.valor,
      unidadDeVentaId: unidad,
      varianteId,
      opcionIds,
    });
  }
  return ok(lineas);
}

/** Lo que consumen las opciones y el factor de la variante, de las versiones SELLADAS de la venta; falla cerrado si una versión no existe. */
export async function opcionesParaExplotar(
  tx: TxDeLecturaDeStock,
  contexto: Pick<ContextoOperativo, "empresaId">,
  lineas: readonly LineaLeida[],
): Promise<
  R<
    Readonly<{
      opciones: ReadonlyMap<string, OpcionElegida>;
      variantes: ReadonlyMap<string, VarianteElegida>;
      /** Los insumos de las opciones que no tienen artículo activo: se les busca la receta (DEC-STK-024). */
      insumosSinArticulo: readonly string[];
      articulosDeInsumos: ReadonlyMap<
        string,
        Readonly<{
          articuloId: string;
          unidadDeStockId: ReturnType<typeof unidadConocida>;
          activo: boolean;
        }>
      >;
    }>
  >
> {
  const empresa = contexto.empresaId;
  const deOpciones = [...new Set(lineas.flatMap((l) => l.opcionIds))];
  const deVariantes = [
    ...new Set(lineas.flatMap((l) => (l.varianteId === null ? [] : [l.varianteId]))),
  ];
  const existentes = await tx.productosParaStock.factoresDeTamano(empresa, [
    ...deOpciones,
    ...deVariantes,
  ]);
  if ([...deOpciones, ...deVariantes].some((id) => !existentes.has(id))) {
    return err("VERSION_DE_OPCION_NO_ENCONTRADA");
  }
  const consumos = await tx.productosParaStock.consumoDeVersiones(empresa, deOpciones);
  const insumos = soloUuids([...consumos.values()].flatMap((l) => l.map((c) => c.insumoId)));
  const articulos = await tx.articulosDeStock.porProductos(empresa, insumos);
  const opciones = new Map<string, OpcionElegida>();
  for (const version of deOpciones) {
    const lineasDeConsumo: ConsumoDeOpcion[] = (consumos.get(version) ?? []).map((c) => ({
      insumoId: c.insumoId,
      cantidad: cantidadDesdeTexto(c.cantidad),
      escalaConTamano: c.escalaConTamano,
    }));
    opciones.set(version, { versionDeOpcionId: version, consumos: lineasDeConsumo });
  }
  const variantes = new Map<string, VarianteElegida>();
  for (const version of deVariantes) {
    variantes.set(version, {
      versionDeOpcionId: version,
      factorDeTamano: cantidadDesdeTexto(existentes.get(version) as string),
    });
  }
  const conArticuloActivo = new Set(articulos.filter((a) => a.activo).map((a) => a.productoId));
  return ok({
    opciones,
    variantes,
    insumosSinArticulo: insumos.filter((id) => !conArticuloActivo.has(id)),
    articulosDeInsumos: new Map(
      articulos.map((a) => [
        a.productoId,
        { articuloId: a.id, unidadDeStockId: unidadConocida(a.unidadDeStockId), activo: a.activo },
      ]),
    ),
  });
}
