import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { formatearCantidad } from "../../patrones/formato-fiscal";
import { costoRedondeado } from "../produccion/modelo-de-orden";
import { costoODiferencia } from "./modelo-de-formulario-de-receta";

/**
 * El modelo de vista de «Según lo que elija el cliente» en la ficha de la receta (DEC-PRO-114): de lo que entrega la consulta, lo que se ve y NADA más. Puro: sin React ni servidor. Dinero y porcentajes son
 * TEXTO decimal (nada pasa por `Number`, ADR-006).
 */

/** El precio sin IVA, el food cost y el margen como los entrega la composición (texto decimal ya redondeado por el servidor; `null` si no se pudo calcular). */
export type VentaDeLaFicha = Readonly<{
  precioSinIva: string | null;
  foodCost: string | null;
  margen: string | null;
  margenPorcentaje: string | null;
}>;

/** Una opción elegible como la entrega la composición: lo que cuesta, lo que se cobra de más y el plato completo con ella (texto decimal; `null` si no se sabe). */
type OpcionDeLaFicha = Readonly<{
  opcionId: string;
  nombre: string;
  recargo: string | null;
  costo: string | null;
  costoDelPlato: string | null;
  venta: VentaDeLaFicha;
}>;

export type GrupoDeLaFicha = Readonly<{
  grupoId: string;
  nombre: string;
  esObligatorio: boolean;
  admiteVarias: boolean;
  opciones: readonly OpcionDeLaFicha[];
}>;

/** Una opción elegible armada: nombre, lo que se cobra de más (si algo) y cuatro valores ya escritos («Sin costo» o «Sin dato» donde no se sabe). */
type OpcionArmada = Readonly<{
  clave: string;
  nombre: string;
  /** «Se cobra $ 1.210,00 de más»; `null` si no se cobra nada aparte. */
  recargo: string | null;
  costo: string;
  plato: string;
  foodCost: string;
  margen: string;
}>;

/** «Según lo que elija el cliente»: un bloque por grupo, cada opción contra la parte fija sola (sin combinaciones entre grupos). */
export type EleccionesArmadas = Readonly<{
  titulo: string;
  /** Los rótulos de lo que dice cada opción (los mismos para todas). */
  columnas: Readonly<{
    costo: string;
    plato: string;
    foodCost: string;
    margen: string;
  }>;
  grupos: readonly Readonly<{
    clave: string;
    nombre: string;
    /** «Obligatorio · Se puede elegir más de una», solo lo que corresponde; `null` si el grupo no es ni lo uno ni lo otro. */
    reglas: string | null;
    filas: readonly OpcionArmada[];
  }>[];
}>;

/** Un porcentaje con signo y un decimal («38.5», «-3.5») a «38,5 %»; sin signo de más ni ceros de más (como la merma). */
export const porcentajeEscrito = (porcentaje: string): string =>
  `${formatearCantidad(porcentaje)} %`;

/**
 * «Según lo que elija el cliente»: por cada grupo, cada opción con su costo y el plato completo (parte fija + opción, contra el precio con su recargo; DEC-PRO-114). Lo que no se sabe se dice («Sin costo» en la
 * opción, «Sin dato» en el plato, el food cost y el margen) y nunca se muestra como cero. «Obligatorio» y «Se puede elegir más de una» salen de cómo está armado el grupo; ni «Opcional» ni «Elige una» se escriben.
 */
export function armarLasElecciones(
  grupos: readonly GrupoDeLaFicha[],
  d: DiccionarioResuelto,
): EleccionesArmadas | null {
  if (grupos.length === 0) return null;
  const sinDato = texto(d, "receta.ficha.sin_dato");
  const sinCosto = texto(d, "stock.accion.sin_costo");
  return {
    titulo: texto(d, "receta.ficha.segun_lo_que_elija_el_cliente"),
    columnas: {
      costo: texto(d, "receta.ficha.costo"),
      plato: texto(d, "receta.ficha.plato_con_la_opcion"),
      foodCost: texto(d, "receta.ficha.food_cost"),
      margen: texto(d, "receta.ficha.margen"),
    },
    grupos: grupos.map((g) => {
      const reglas = [
        g.esObligatorio ? texto(d, "catalogo.opciones.obligatorio") : null,
        g.admiteVarias ? texto(d, "catalogo.opciones.varias") : null,
      ].filter((r): r is string => r !== null);
      return {
        clave: g.grupoId,
        nombre: g.nombre,
        reglas: reglas.length === 0 ? null : reglas.join(" · "),
        filas: g.opciones.map((o) => ({
          clave: o.opcionId,
          nombre: o.nombre,
          recargo:
            o.recargo === null
              ? null
              : texto(d, "receta.ficha.se_cobra_de_mas", { importe: costoRedondeado(o.recargo) }),
          costo: costoODiferencia(o.costo, sinCosto),
          plato: costoODiferencia(o.costoDelPlato, sinDato),
          foodCost: o.venta.foodCost === null ? sinDato : porcentajeEscrito(o.venta.foodCost),
          margen:
            o.venta.margen === null || o.venta.margenPorcentaje === null
              ? sinDato
              : `${costoODiferencia(o.venta.margen, sinDato)} · ${porcentajeEscrito(o.venta.margenPorcentaje)}`,
        })),
      };
    }),
  };
}
