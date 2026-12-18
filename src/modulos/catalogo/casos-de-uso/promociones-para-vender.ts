import type { EmpresaId, SucursalId } from "../../../primitivas/identificadores/marca";
import { ocultoPor } from "../dominio/carta-publica";
import {
  elegiblesDeLugar,
  type CandidatoDeLugar,
  type ComponenteDeConjunto,
  type PlatoDeLista,
} from "../dominio/conjuntos";
import { filaConPrecio } from "../dominio/fila-con-precio";
import type { LecturasDeCatalogo } from "./contrato";
import { candidato } from "./cotizar-conjunto";

/**
 * Las promociones que se pueden VENDER hoy en una sucursal, con lo que quien vende tiene que elegir (E8-T10, PR-E1; DEC-CAT-073): lo que el cobro de una promoción va a pedir (`resolverElecciones`),
 * dicho antes para que la hoja de venta ofrezca solo lo que el servidor va a aceptar. UNA sola regla: los elegibles salen de `elegiblesDeLugar` y del mismo `candidato` que usa `cotizarConjunto`
 * (activo, se vende, no oculto en la sucursal, con precio); la pantalla no la repite. Una promoción con un lugar sin nada que ofrecer no se puede vender hoy y no sale. Lectura pura: no escribe.
 */

export type OpcionParaElegir = Readonly<{ id: string; nombre: string }>;

/** Un grupo de opciones INCLUIDAS que la promoción no dejó decidido y quien vende tiene que elegir (obligatorio) o puede elegir. */
export type GrupoParaElegir = Readonly<{
  id: string;
  nombre: string;
  obligatorio: boolean;
  admiteVarias: boolean;
  opciones: readonly OpcionParaElegir[];
}>;

/** Un plato que se puede poner en un lugar: con las medidas entre las que se elige (vacía si no hay que elegir) y los grupos por decidir. */
export type ElegibleParaVender = Readonly<{
  productoId: string;
  nombre: string;
  medidas: readonly OpcionParaElegir[];
  grupos: readonly GrupoParaElegir[];
}>;

/** Un lugar de la promoción: `fijo` si lleva un solo plato (nada que elegir salvo sus opciones) o `a elegir` entre varios. */
export type LugarParaVender = Readonly<{
  cantidad: number;
  fijo: boolean;
  elegibles: readonly ElegibleParaVender[];
}>;

export type PromocionParaVender = Readonly<{
  id: string;
  nombre: string;
  /** Texto decimal exacto, ARS; es el del combo, sin recargos. */
  precio: string;
  lugares: readonly LugarParaVender[];
}>;

export type EntradaDePromocionesParaVender = Readonly<{
  empresaId: EmpresaId;
  sucursalId: SucursalId;
  ahora: Date;
}>;

/** Hasta cuántos combos se miran por carga: más que eso no se arma una lista que parezca completa. */
export const MAXIMO_DE_PROMOCIONES_PARA_VENDER = 200;

export type LecturaDePromocionesParaVender = Readonly<{
  promociones: readonly PromocionParaVender[];
  incompleta: boolean;
}>;

/** El nombre y las opciones por decidir de un producto: sus grupos INCLUIDOS activos que ninguna opción predefinida cubre. */
async function opcionesPorDecidir(
  tx: LecturasDeCatalogo,
  entrada: EntradaDePromocionesParaVender,
  productoId: string,
  predefinidas: readonly string[],
): Promise<Readonly<{ nombre: string; grupos: readonly GrupoParaElegir[] }> | null> {
  const producto = await tx.productos.obtener(entrada.empresaId, productoId);
  if (producto === null) return null;
  const grupos = await tx.opciones.gruposDelProducto(entrada.empresaId, productoId);
  return {
    nombre: producto.nombre,
    grupos: grupos
      .filter(
        (g) =>
          g.grupo.clase === "INCLUIDA" &&
          g.grupo.activo &&
          !g.opciones.some((o) => predefinidas.includes(o.id)),
      )
      .map((g) => ({
        id: g.grupo.id,
        nombre: g.grupo.nombre,
        obligatorio: g.grupo.esObligatorio,
        admiteVarias: g.grupo.admiteVarias,
        opciones: g.opciones.filter((o) => o.activa).map((o) => ({ id: o.id, nombre: o.nombre })),
      })),
  };
}

/** Los platos que se pueden poner en el lugar (sin armar todavía lo que cada uno pide), o `[]` si hoy no hay con qué. */
async function platosDelLugar(
  tx: LecturasDeCatalogo,
  entrada: EntradaDePromocionesParaVender,
  lugar: ComponenteDeConjunto,
): Promise<readonly Readonly<{ plato: PlatoDeLista; medidas: readonly string[] }>[]> {
  const sinLista = lugar.tipo === "ELECCION_EN_SECCION" && lugar.platos.length === 0;
  if (lugar.tipo === "FIJO") {
    const c = await candidato(
      tx,
      { ...entrada, productoId: lugar.productoId, elecciones: [] },
      lugar.productoId,
    );
    const entra =
      c !== null &&
      c.activo &&
      c.seVende &&
      !c.oculto &&
      (c.tieneMedidas
        ? lugar.varianteOpcionId !== null && c.medidasConPrecio.includes(lugar.varianteOpcionId)
        : lugar.varianteOpcionId === null && c.conPrecioVigente);
    return entra
      ? [
          {
            plato: {
              productoId: lugar.productoId,
              varianteOpcionId: lugar.varianteOpcionId,
              opcionIds: [],
              medidas: [],
            },
            medidas: [],
          },
        ]
      : [];
  }
  const platos: readonly PlatoDeLista[] = sinLista
    ? (
        await tx.productos.listar(entrada.empresaId, {
          seccionId: lugar.seccionDeCartaId,
          activo: true,
          limite: MAXIMO_DE_PROMOCIONES_PARA_VENDER,
        })
      ).map((p) => ({
        productoId: p.producto.id,
        varianteOpcionId: null,
        opcionIds: [],
        medidas: [],
      }))
    : lugar.platos;
  const candidatos: CandidatoDeLugar[] = [];
  for (const plato of platos) {
    const c = await candidato(
      tx,
      { ...entrada, productoId: plato.productoId, elecciones: [] },
      plato.productoId,
    );
    if (c !== null) candidatos.push(c);
  }
  const elegibles = elegiblesDeLugar(
    lugar.tipo === "ELECCION_EN_SECCION" ? lugar.seccionDeCartaId : null,
    sinLista ? [] : platos,
    candidatos,
  );
  return platos.flatMap((plato) => {
    const suyos = elegibles.filter((e) => e.productoId === plato.productoId);
    return suyos.length === 0
      ? []
      : [
          {
            plato,
            medidas:
              plato.medidas.length > 0
                ? suyos.flatMap((e) => (e.varianteOpcionId === null ? [] : [e.varianteOpcionId]))
                : [],
          },
        ];
  });
}

/** Los nombres de las medidas de un producto (la de su variante activa), por id. */
async function nombresDeMedidas(
  tx: LecturasDeCatalogo,
  empresaId: EmpresaId,
  productoId: string,
): Promise<ReadonlyMap<string, string>> {
  const grupos = await tx.opciones.gruposDelProducto(empresaId, productoId);
  const variante = grupos.find((g) => g.grupo.clase === "VARIANTE" && g.grupo.activo);
  return new Map((variante?.opciones ?? []).map((o) => [o.id, o.nombre]));
}

async function armarLugar(
  tx: LecturasDeCatalogo,
  entrada: EntradaDePromocionesParaVender,
  lugar: ComponenteDeConjunto,
): Promise<LugarParaVender | null> {
  const platos = await platosDelLugar(tx, entrada, lugar);
  const elegibles: ElegibleParaVender[] = [];
  for (const { plato, medidas } of platos) {
    const detalle = await opcionesPorDecidir(tx, entrada, plato.productoId, plato.opcionIds);
    if (detalle === null) continue;
    const nombres =
      medidas.length === 0
        ? new Map<string, string>()
        : await nombresDeMedidas(tx, entrada.empresaId, plato.productoId);
    elegibles.push({
      productoId: plato.productoId,
      nombre: detalle.nombre,
      medidas: medidas.map((id) => ({ id, nombre: nombres.get(id) ?? "" })),
      grupos: detalle.grupos,
    });
  }
  return elegibles.length === 0
    ? null
    : { cantidad: lugar.cantidad, fijo: lugar.tipo === "FIJO", elegibles };
}

/** Las promociones activas de la empresa que hoy se pueden vender en la sucursal, por nombre. */
export async function promocionesParaVender(
  tx: LecturasDeCatalogo,
  entrada: EntradaDePromocionesParaVender,
): Promise<LecturaDePromocionesParaVender> {
  const { empresaId, sucursalId, ahora } = entrada;
  const combos = await tx.conjuntos.listar(empresaId, {
    limite: MAXIMO_DE_PROMOCIONES_PARA_VENDER + 1,
  });
  const promociones: PromocionParaVender[] = [];
  for (const combo of combos.slice(0, MAXIMO_DE_PROMOCIONES_PARA_VENDER)) {
    if (!combo.activo) continue;
    const alcance = await tx.disponibilidadDeProductos.queAlcanzanAlLocal(
      empresaId,
      combo.id,
      sucursalId,
    );
    if (ocultoPor(alcance, sucursalId) !== null) continue;
    const precio = await tx.precios.vigente(empresaId, combo.id, null, sucursalId, ahora);
    if (!filaConPrecio(precio)) continue;
    const version = await tx.conjuntos.ultimaVersion(empresaId, combo.id);
    if (version === null) continue;
    const lugares: LugarParaVender[] = [];
    for (const componente of version.componentes) {
      const lugar = await armarLugar(tx, entrada, componente);
      if (lugar === null) break;
      lugares.push(lugar);
    }
    if (lugares.length === version.componentes.length) {
      promociones.push({ id: combo.id, nombre: combo.nombre, precio: precio.precio, lugares });
    }
  }
  return { promociones, incompleta: combos.length > MAXIMO_DE_PROMOCIONES_PARA_VENDER };
}
