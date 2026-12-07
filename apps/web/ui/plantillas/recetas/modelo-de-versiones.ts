import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { formatearCantidad } from "../../patrones/formato-fiscal";
import { cantidadConUnidad } from "../produccion/modelo-de-ordenes";
import { fechaYHoraParaMostrar } from "../../../../../src/primitivas/tiempo/instante-para-mostrar";
import { rutaDeCompararLasVersiones } from "./filtros-de-recetas";
import { costoODiferencia } from "./modelo-de-formulario-de-receta";

/**
 * El modelo de vista de las versiones de una receta y de su comparación (maqueta aprobada `receta.html`, 09/11/2026, funciones `vVersiones` y `vComparar`; decisión 99): de lo que entrega la
 * composición, lo que se ve y NADA más. Puro: sin React ni servidor. Las versiones son las de la receta de la CENTRAL, de la más nueva a la más vieja («Versión N · vigente» la primera), con su
 * costo por unidad (solo con `costos.ver`: sin él la composición no lo trae; «Sin costo» si no se sabe, nunca cero), cuándo (hora de Argentina, DD/MM/AAAA HH:MM) y quién la guardó (si se sabe), y
 * «Comparar» con la anterior desde la segunda. Comparar dice qué ingredientes se agregaron, se quitaron o cambiaron, con cómo estaba cada uno antes y cómo está ahora (bruto y merma; «—» del lado donde no estaba) y, con `costos.ver`, el costo antes, ahora y la diferencia (con los precios de hoy en las dos versiones);
 * si falta el costo de algún componente en alguna de las dos, los tres dicen «Sin costo». Los costos son TEXTO decimal: nada pasa por `Number` (ADR-006). Los textos salen del catálogo.
 */

/** Una versión como la entrega la composición. */
type VersionDeLaLista = Readonly<{
  version: number;
  creadaPorNombre: string | null;
  creadaEn: Date;
  costoPorUnidad?: string | null | undefined;
  moneda?: string | undefined;
}>;

type ProductoDeLaPantalla = Readonly<{ id: string; nombre: string }>;

type FilaDeVersion = Readonly<{
  clave: string;
  /** «Versión 3 · vigente» o «Versión 2». */
  rotulo: string;
  /** El costo de una unidad con los precios de hoy; `null` si el usuario no ve costos. */
  costo: string | null;
  /** «02/12/2026 09:14 · ana@ejemplo.test» (sin el nombre si no se sabe). */
  detalle: string;
  /** «Comparar» con la anterior; `null` en la primera versión. */
  comparar: Readonly<{ href: string; texto: string }> | null;
}>;

export type VersionesArmadas = Readonly<{ titulo: string; filas: readonly FilaDeVersion[] }>;

export function armarLasVersiones(
  producto: ProductoDeLaPantalla,
  versiones: readonly VersionDeLaLista[],
  d: DiccionarioResuelto = {},
): VersionesArmadas {
  const etiquetaDeVersion = texto(d, "receta.ficha.version");
  return {
    titulo: producto.nombre,
    filas: versiones.map((v, indice) => {
      const fecha = fechaYHoraParaMostrar(v.creadaEn.toISOString());
      return {
        clave: String(v.version),
        rotulo:
          indice === 0
            ? `${etiquetaDeVersion} ${String(v.version)} · ${texto(d, "receta.ficha.vigente")}`
            : `${etiquetaDeVersion} ${String(v.version)}`,
        costo:
          v.moneda === undefined
            ? null
            : costoODiferencia(v.costoPorUnidad ?? null, texto(d, "stock.accion.sin_costo")),
        detalle: v.creadaPorNombre === null ? fecha : `${fecha} · ${v.creadaPorNombre}`,
        // La versión 1 no tiene anterior que comparar.
        comparar:
          v.version <= 1
            ? null
            : {
                href: rutaDeCompararLasVersiones(producto.id, v.version - 1, v.version),
                texto: texto(d, "receta.edicion.comparar"),
              },
      };
    }),
  };
}

/** La comparación como la entrega la composición. */
/** Un ingrediente en una de las dos versiones, como lo entrega la composición. */
type LadoDeUnCambio = Readonly<{ bruto: string; unidadId: string; merma: string }>;

export type ComparacionDeLaPantalla = Readonly<{
  desde: number;
  hasta: number;
  cambios: readonly Readonly<{
    productoId: string;
    nombre: string;
    tipo: "AGREGADO" | "QUITADO" | "CAMBIADO";
    antes: LadoDeUnCambio | null;
    ahora: LadoDeUnCambio | null;
  }>[];
  costos?:
    | Readonly<{
        porUnidadDesde: string;
        porUnidadHasta: string;
        diferencia: string | null;
        incompleto: boolean;
      }>
    | undefined;
}>;

export type ComparacionArmada = Readonly<{
  titulo: string;
  /** «Versión 2 → 3». */
  encabezado: string;
  cambios: readonly Readonly<{
    clave: string;
    nombre: string;
    marca: string;
    /** «Antes Bruto 0,1 Kilogramo · Merma 5 % → ahora Bruto 0,2 Kilogramo · Merma 5 %»; el lado donde no estaba lleva «—» en cada dato. */
    detalle: string;
  }>[];
  /** «No hay cambios.» si ningún ingrediente cambió; `null` si hay cambios. */
  sinCambios: string | null;
  /** Costo antes, ahora y diferencia; vacío sin `costos.ver`. */
  costos: readonly Readonly<{ rotulo: string; valor: string; fuerte: boolean }>[];
}>;

/** «Bruto 0,1 Kilogramo · Merma 5 %»; si el ingrediente no estaba de ese lado, «Bruto — · Merma —». */
function ladoEscrito(lado: LadoDeUnCambio | null, d: DiccionarioResuelto): string {
  const bruto = texto(d, "receta.ficha.bruto");
  const merma = texto(d, "receta.ficha.merma");
  return lado === null
    ? `${bruto} — · ${merma} —`
    : `${bruto} ${cantidadConUnidad(lado.bruto, lado.unidadId, d)} · ${merma} ${formatearCantidad(lado.merma)} %`;
}

export function armarLaComparacion(
  producto: ProductoDeLaPantalla,
  comparacion: ComparacionDeLaPantalla,
  d: DiccionarioResuelto = {},
): ComparacionArmada {
  const marcas = {
    AGREGADO: texto(d, "receta.comparar.agregado"),
    QUITADO: texto(d, "receta.comparar.quitado"),
    CAMBIADO: texto(d, "receta.comparar.cambio"),
  } as const;
  const sinCosto = texto(d, "stock.accion.sin_costo");
  const c = comparacion.costos;
  return {
    titulo: producto.nombre,
    encabezado: `${texto(d, "receta.ficha.version")} ${String(comparacion.desde)} → ${String(comparacion.hasta)}`,
    cambios: comparacion.cambios.map((cambio) => ({
      clave: `${cambio.tipo}-${cambio.productoId}`,
      nombre: cambio.nombre,
      marca: marcas[cambio.tipo],
      detalle: `${texto(d, "receta.comparar.antes")} ${ladoEscrito(cambio.antes, d)} → ${texto(d, "receta.comparar.ahora")} ${ladoEscrito(cambio.ahora, d)}`,
    })),
    sinCambios: comparacion.cambios.length === 0 ? texto(d, "receta.comparar.sin_cambios") : null,
    costos:
      c === undefined
        ? []
        : [
            {
              rotulo: texto(d, "receta.edicion.costo_antes"),
              valor: c.incompleto ? sinCosto : costoODiferencia(c.porUnidadDesde, sinCosto),
              fuerte: false,
            },
            {
              rotulo: texto(d, "receta.edicion.costo_ahora"),
              valor: c.incompleto ? sinCosto : costoODiferencia(c.porUnidadHasta, sinCosto),
              fuerte: true,
            },
            {
              rotulo: texto(d, "receta.edicion.diferencia"),
              valor: c.incompleto ? sinCosto : costoODiferencia(c.diferencia, sinCosto),
              fuerte: false,
            },
          ],
  };
}
