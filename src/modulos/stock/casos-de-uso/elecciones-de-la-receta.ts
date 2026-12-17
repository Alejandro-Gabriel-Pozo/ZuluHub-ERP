import type { AlcanceDeSucursales } from "../../../capacidades/permisos/alcance";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { parsearDecimalFijo } from "../../../primitivas/cantidad/decimal-fijo";
import type { CostoDeReceta } from "../dominio/costo-de-receta";
import { platoConOpcion } from "../dominio/plato-con-opcion";
import type { TxDeConsultasDeStock } from "./contrato";
import { precioDeUnaUnidad, type VentaDeFicha } from "./ficha-de-venta";
import { costoATexto, ESCALA_DEL_COSTO, type Resuelto } from "./costo-de-componentes";

type Tx = TxDeConsultasDeStock;

/** Una opción elegible con lo que cuesta y con el plato completo (parte fija + esa opción). Todo dinero es texto decimal; `null` = no se sabe (nunca cero). */
export type OpcionCosteada = Readonly<{
  opcionId: string;
  nombre: string;
  /** Lo que se cobra de más por elegirla, con IVA, 6 decimales; `null` si no se cobra nada. */
  recargo: string | null;
  /** Lo que consume la opción por unidad vendida, 6 decimales; `null` si no tiene consumo cargado o le falta algún costo. */
  costo: string | null;
  /** Costo del plato con esta opción (parte fija + opción), 6 decimales; `null` si alguno de los dos no se sabe. */
  costoDelPlato: string | null;
  /** Precio sin IVA (con el recargo), food cost y margen del plato con esta opción; cada uno `null` si no se puede calcular. */
  venta: VentaDeFicha;
}>;

/** Un grupo de elecciones con consumo: cada opción se compara sola contra la parte fija (no hay combinaciones entre grupos). */
export type GrupoCosteado = Readonly<{
  grupoId: string;
  nombre: string;
  esObligatorio: boolean;
  admiteVarias: boolean;
  opciones: readonly OpcionCosteada[];
}>;

/** Todo sin dato: el plato con una opción cuyo costo o precio no se sabe (nunca un número inventado). */
const VENTA_SIN_DATO: VentaDeFicha = {
  precioSinIva: null,
  foodCost: null,
  margen: null,
  margenPorcentaje: null,
};

/**
 * Las elecciones del plato (guarniciones, salsas) con su costo y el del plato completo: por cada grupo que consume algo, cada opción se costea sola con la MISMA cuenta de la receta (`costearComponentes`,
 * incluido el elaborado anidado) y se junta con la parte fija (`platoConOpcion`). Una opción sin consumo cargado en un grupo que sí consume dice «sin costo» (nunca cero: puede ser que falte cargarlo); un grupo donde
 * ninguna opción consume (un punto de cocción) no se muestra. Cada opción se compara contra la parte fija sola, sin combinaciones entre grupos, y se costea al tamaño base (factor 1: `escalaConTamano` no multiplica).
 * Solo lectura; solo con `costos.ver` (lo decide quien la llama).
 */
export async function costearElecciones(
  tx: Tx,
  contexto: ContextoOperativo,
  alcance: AlcanceDeSucursales,
  productoId: string,
  costoFijo: string | null,
  sucursalId: string | null,
  /** La cuenta de la receta aplicada a lo que consume una opción (rinde 1): la misma que la de los ingredientes. */
  costear: (
    resueltos: readonly Resuelto[],
    memo: Map<string, bigint | null>,
  ) => Promise<CostoDeReceta>,
): Promise<readonly GrupoCosteado[]> {
  const empresa = contexto.empresaId;
  const grupos = await tx.productosParaStock.eleccionesDelProducto(
    empresa,
    productoId,
    sucursalId,
    contexto.ahora,
  );
  if (grupos.length === 0) return [];
  const consumos = await tx.productosParaStock.consumoDeVersiones(
    empresa,
    grupos.flatMap((g) => g.opciones.map((o) => o.versionId)),
  );
  const conConsumo = grupos.filter((g) =>
    g.opciones.some((o) => (consumos.get(o.versionId) ?? []).length > 0),
  );
  if (conConsumo.length === 0) return [];
  const idsDeInsumos = [
    ...new Set(
      conConsumo.flatMap((g) =>
        g.opciones.flatMap((o) => (consumos.get(o.versionId) ?? []).map((c) => c.insumoId)),
      ),
    ),
  ];
  const productos = new Map(
    (await tx.productosParaStock.porIds(empresa, idsDeInsumos)).map((p) => [p.id, p]),
  );
  const articulos = new Map(
    (await tx.articulosDeStock.porProductos(empresa, idsDeInsumos))
      .filter((a) => a.activo)
      .map((a) => [a.productoId, a]),
  );
  const precio = await precioDeUnaUnidad(tx, contexto, productoId, sucursalId);
  const memo = new Map<string, bigint | null>();
  const resultado: GrupoCosteado[] = [];
  for (const grupo of conConsumo) {
    const opciones: OpcionCosteada[] = [];
    for (const opcion of grupo.opciones) {
      const lineas = consumos.get(opcion.versionId) ?? [];
      let costo: string | null = null;
      if (lineas.length > 0) {
        const resueltos = lineas.map((c, indice): Resuelto => {
          const producto = productos.get(c.insumoId);
          // El consumo de una opción solo apunta a lo que existe (claves foráneas): lo que falta es una falla, no un dato.
          if (producto === undefined) {
            throw new RangeError("stock: una opción consume un producto que no existe");
          }
          const articulo = articulos.get(c.insumoId);
          const esElaborado = producto.claseDeUso === "ELABORADO";
          return {
            clave: c.insumoId,
            numero: indice + 1,
            productoId: c.insumoId,
            nombre: producto.nombre,
            tipo: esElaborado ? "ELABORADO" : "ARTICULO",
            clase: producto.claseDeUso,
            cantidad: c.cantidad,
            unidadId: producto.unidadBaseId,
            perdida: "0",
            unidadDeCosto: esElaborado
              ? producto.unidadBaseId
              : (articulo?.unidadDeStockId ?? producto.unidadBaseId),
            articuloId: esElaborado ? null : (articulo?.id ?? null),
          };
        });
        const costeada = await costear(resueltos, memo);
        costo = costeada.incompleto ? null : costoATexto(costeada.costoPorUnidad);
      }
      const plato = platoConOpcion({
        costoFijo,
        costoDeLaOpcion: costo,
        precioConIva: precio?.precioConIva ?? null,
        ivaEnPuntos: precio?.ivaEnPuntos ?? null,
        recargoConIva: opcion.recargoConIva,
      });
      opciones.push({
        opcionId: opcion.opcionId,
        nombre: opcion.nombre,
        recargo:
          parsearDecimalFijo(opcion.recargoConIva, ESCALA_DEL_COSTO, "recargo") === 0n
            ? null
            : opcion.recargoConIva,
        costo,
        costoDelPlato: plato.costo,
        venta: plato.venta ?? VENTA_SIN_DATO,
      });
    }
    resultado.push({
      grupoId: grupo.grupoId,
      nombre: grupo.nombre,
      esObligatorio: grupo.esObligatorio,
      admiteVarias: grupo.admiteVarias,
      opciones,
    });
  }
  return resultado;
}
