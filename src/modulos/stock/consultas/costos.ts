import type { ContextoOperativo } from "../../../contexto/contexto";
import { cantidadDesdeTexto } from "../../../primitivas/cantidad/cantidad";
import { importeATexto, importeCero } from "../../../primitivas/dinero/importe";
import {
  exactoDeImporte,
  multiplicarPrecioPorCantidad,
  sumarExactos,
} from "../../../primitivas/dinero/monto-exacto";
import { ARS } from "../../../primitivas/dinero/moneda";
import { precioUnitarioDesdeTexto } from "../../../primitivas/dinero/precio-unitario";
import { POLITICA_VIGENTE, redondear } from "../../../primitivas/dinero/redondeo";
import { esUuid } from "../persistencia/filas";
import { LARGO_MAXIMO_DEL_NOMBRE_DE_PRODUCTO } from "../../../primitivas/texto/nombre-de-producto";
import { type Lector, type RDeConsulta } from "./comun";
import { DECLARACIONES_DE_CONSULTAS } from "./declaraciones";
import { TAMANO_DE_PAGINA, type CursorDeExistencias } from "./existencias";

export type EntradaDeExistenciaValorizada = Readonly<{
  /** Solo ese depósito; sin él, todos los del alcance de quien pide. */
  depositoId?: string | undefined;
}>;

/**
 * Las dos cifras juntas, nunca una sola (E5 §3.5): el valor de lo que TIENE costo y cuántos pares (depósito, artículo) tienen unidades que no
 * lo tienen (entradas sin precio). Sin la segunda, el valor parecería el de toda la existencia.
 */
export type ExistenciaValorizada = Readonly<{
  moneda: "ARS";
  /** Texto decimal con 2 decimales: la suma exacta de (costo × cantidad valorizada) de cada par, redondeada UNA vez (`MITAD_SUBE_SIMETRICA`). */
  valor: string;
  /** Pares con existencia mayor que su cantidad valorizada: lo que el valor no incluye. */
  paresConUnidadesSinCosto: number;
}>;

export type EntradaDeExistenciasValorizadas = Readonly<{
  /** Solo ese depósito; sin él, todos los del alcance de quien pide. */
  depositoId?: string | undefined;
  /** Dónde sigue la lista: el `siguiente` de la página anterior. */
  despuesDe?: CursorDeExistencias | undefined;
}>;

/**
 * Un par (depósito, artículo) valorizado. `valor` es el de las unidades que SÍ tienen costo (`costoUnitario` × lo valorizado, redondeado una vez por fila);
 * `null` si el par nunca tuvo costo, nunca cero. `cantidadSinCosto` son las unidades de más que ese costo no cubre: texto decimal, «0.0000» si no hay.
 */
export type FilaDeExistenciaValorizada = Readonly<{
  articuloId: string;
  nombre: string;
  unidadId: string;
  depositoId: string;
  existencia: string;
  costoUnitario: string | null;
  valor: string | null;
  cantidadSinCosto: string;
}>;

/**
 * El stock valorizado «hoy»: el total de TODOS los pares del filtro (no solo de la página) y una página del detalle. El total es la suma de los valores
 * ya redondeados de cada par, así lo que se ve suma exacto (puede diferir unos centavos de `existenciaValorizada`, que redondea una sola vez al final).
 * `paresConUnidadesSinCosto` cuenta los pares con unidades que el total no incluye.
 */
export type ExistenciasValorizadas = Readonly<{
  moneda: "ARS";
  valorTotal: string;
  paresConUnidadesSinCosto: number;
  filas: readonly FilaDeExistenciaValorizada[];
  /** Pasar como `despuesDe` para pedir la página siguiente; `null` si no hay más. */
  siguiente: CursorDeExistencias | null;
}>;

export type EntradaDeCostoDeRenglon = Readonly<{ movimientoId: string; numero: number }>;

/** El costo congelado de un renglón: `SIN_COSTO` es «no se sabe», no cero. El costo es por unidad de stock del artículo, en `ARS`. */
export type CostoCongeladoDeRenglon =
  | Readonly<{ estado: "SIN_COSTO" }>
  | Readonly<{ estado: "DEFINITIVO"; moneda: "ARS"; costoUnitario: string }>;

export type EntradaDeUltimoCostoDeCompra = Readonly<{ articuloId: string }>;

export type UltimoCostoDeCompra = Readonly<{
  articuloId: string;
  moneda: "ARS";
  /** Por unidad de stock del artículo, con 6 decimales. */
  costoUnitario: string;
  /** La entrada por compra de la que sale. */
  movimientoId: string;
  hechoEn: Date;
}>;

/**
 * Las consultas de costos (E5 §3.4 y §3.6, tramo TCO): todas exigen `costos.ver` (gerente y administrador; el operador no ve costos nunca) y
 * respetan el alcance de sucursales del actor. Sin pantalla aprobada todavía: devuelven datos exactos y cada pantalla decide cómo mostrarlos.
 * Un id mal formado da el resultado vacío (nada se adivina), igual que las demás consultas de stock.
 */
/** El valor de las unidades con costo de un par: costo unitario × cantidad valorizada, redondeado una sola vez (`MITAD_SUBE_SIMETRICA`). */
const valorDelPar = (costoUnitario: string, cantidadValorizada: string) =>
  redondear(
    multiplicarPrecioPorCantidad(
      ARS,
      precioUnitarioDesdeTexto(costoUnitario),
      cantidadDesdeTexto(cantidadValorizada),
    ),
    POLITICA_VIGENTE,
  );

const VACIO: ExistenciasValorizadas = {
  moneda: "ARS",
  valorTotal: importeATexto(importeCero(ARS)),
  paresConUnidadesSinCosto: 0,
  filas: [],
  siguiente: null,
};

const cursorValido = (c: CursorDeExistencias | undefined): boolean =>
  c === undefined ||
  (typeof c.nombreClave === "string" &&
    c.nombreClave.length <= 2 * LARGO_MAXIMO_DEL_NOMBRE_DE_PRODUCTO &&
    esUuid(c.articuloId) &&
    esUuid(c.depositoId));

export function armarConsultasDeCostos(leer: Lector) {
  return {
    /** El valor de lo que tiene costo y cuántos pares tienen unidades sin costo, en un depósito o en todos los del alcance. */
    existenciaValorizada: (
      contexto: ContextoOperativo,
      entrada: EntradaDeExistenciaValorizada = {},
    ): Promise<RDeConsulta<ExistenciaValorizada>> =>
      leer(
        contexto,
        DECLARACIONES_DE_CONSULTAS.existenciaValorizada.accion,
        async (tx, alcance) => {
          const resumen = await tx.costosDeStock.valorizacion(contexto.empresaId, {
            alcance,
            depositoId: entrada.depositoId,
          });
          const total = resumen.conCosto.reduce(
            (suma, par) =>
              sumarExactos(
                suma,
                multiplicarPrecioPorCantidad(
                  ARS,
                  precioUnitarioDesdeTexto(par.costoUnitario),
                  cantidadDesdeTexto(par.cantidadValorizada),
                ),
              ),
            exactoDeImporte(importeCero(ARS)),
          );
          return {
            moneda: "ARS",
            valor: importeATexto(redondear(total, POLITICA_VIGENTE)),
            paresConUnidadesSinCosto: resumen.paresConUnidadesSinCosto,
          };
        },
      ),
    /**
     * La pestaña «Valorizado»: el total del filtro y una página (50) del detalle por par (depósito, artículo), por nombre de producto. Guard `costos.ver`
     * y alcance de sucursales del actor: un depósito ajeno o mal formado da el resultado vacío, indistinguible de uno que no existe. Solo lectura.
     */
    existenciasValorizadas: (
      contexto: ContextoOperativo,
      entrada: EntradaDeExistenciasValorizadas = {},
    ): Promise<RDeConsulta<ExistenciasValorizadas>> =>
      leer(
        contexto,
        DECLARACIONES_DE_CONSULTAS.existenciasValorizadas.accion,
        async (tx, alcance) => {
          if (
            (entrada.depositoId !== undefined && !esUuid(entrada.depositoId)) ||
            !cursorValido(entrada.despuesDe)
          ) {
            return VACIO;
          }
          const resumen = await tx.costosDeStock.valorizacion(contexto.empresaId, {
            alcance,
            depositoId: entrada.depositoId,
          });
          const total = resumen.conCosto.reduce(
            (suma, par) =>
              sumarExactos(
                suma,
                exactoDeImporte(valorDelPar(par.costoUnitario, par.cantidadValorizada)),
              ),
            exactoDeImporte(importeCero(ARS)),
          );
          const filas = await tx.costosDeStock.detalleDeValorizacion(contexto.empresaId, {
            alcance,
            depositoId: entrada.depositoId,
            despuesDe: entrada.despuesDe,
            limite: TAMANO_DE_PAGINA + 1,
          });
          const pagina = filas.slice(0, TAMANO_DE_PAGINA);
          const ultima = pagina[pagina.length - 1];
          return {
            moneda: "ARS",
            valorTotal: importeATexto(redondear(total, POLITICA_VIGENTE)),
            paresConUnidadesSinCosto: resumen.paresConUnidadesSinCosto,
            filas: pagina.map((f) => ({
              articuloId: f.articuloId,
              nombre: f.nombre,
              unidadId: f.unidadId,
              depositoId: f.depositoId,
              existencia: f.existencia,
              costoUnitario: f.costoUnitario,
              valor:
                f.costoUnitario === null || f.cantidadValorizada === null
                  ? null
                  : importeATexto(valorDelPar(f.costoUnitario, f.cantidadValorizada)),
              cantidadSinCosto: f.cantidadSinCosto,
            })),
            siguiente:
              filas.length > TAMANO_DE_PAGINA && ultima !== undefined
                ? {
                    nombreClave: ultima.nombreClave,
                    articuloId: ultima.articuloId,
                    depositoId: ultima.depositoId,
                  }
                : null,
          };
        },
      ),
    /** El costo con que quedó congelado un renglón del libro; `null` si no existe, es de un depósito ajeno o es anterior al tramo de costos. */
    costoDeRenglon: (
      contexto: ContextoOperativo,
      entrada: EntradaDeCostoDeRenglon,
    ): Promise<RDeConsulta<CostoCongeladoDeRenglon | null>> =>
      leer(contexto, DECLARACIONES_DE_CONSULTAS.costoDeRenglon.accion, async (tx, alcance) => {
        const costo = await tx.costosDeStock.costoDeRenglon(
          contexto.empresaId,
          alcance,
          entrada.movimientoId,
          entrada.numero,
        );
        if (costo === null) return null;
        return costo.estado === "DEFINITIVO" && costo.costoUnitario !== null
          ? { estado: "DEFINITIVO", moneda: "ARS", costoUnitario: costo.costoUnitario }
          : { estado: "SIN_COSTO" };
      }),
    /** El costo de la compra más reciente de un artículo (alimenta el costo de la receta, D91); `null` si nunca se compró con costo. */
    ultimoCostoDeCompra: (
      contexto: ContextoOperativo,
      entrada: EntradaDeUltimoCostoDeCompra,
    ): Promise<RDeConsulta<UltimoCostoDeCompra | null>> =>
      leer(contexto, DECLARACIONES_DE_CONSULTAS.ultimoCostoDeCompra.accion, async (tx, alcance) => {
        if (typeof entrada.articuloId !== "string" || !esUuid(entrada.articuloId)) return null;
        const compra = await tx.costosDeStock.ultimaCompraConCosto(
          contexto.empresaId,
          alcance,
          entrada.articuloId,
        );
        return compra === null
          ? null
          : {
              articuloId: entrada.articuloId,
              moneda: "ARS",
              costoUnitario: compra.costoUnitario,
              movimientoId: compra.movimientoId,
              hechoEn: compra.hechoEn,
            };
      }),
  };
}
