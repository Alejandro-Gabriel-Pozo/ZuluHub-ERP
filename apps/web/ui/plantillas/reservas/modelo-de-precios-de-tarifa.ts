import type { ClaveDeOcupacion } from "../../../../../src/modulos/tarifas/publico";
import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { importeDesdeTexto } from "../../../../../src/primitivas/dinero/importe";
import { ARS } from "../../../../../src/primitivas/dinero/moneda";
import { formatearImporte } from "../../patrones/formato-fiscal";

/**
 * El modelo de la grilla de precios de una temporada (maqueta aprobada, DEC-RES-077): por concepto y por tipo de habitación, una casilla por cada precio que se pide. Puro. Solo viajan las
 * casillas que CAMBIARON: lo que no se tocó no se manda, y vaciar una con precio la retira. Chequeo: `test/web/modelo-de-precios-de-tarifa.test.ts`.
 */
export type CasillaDeLaFicha = Readonly<{
  categoriaId: string;
  tipo: string;
  productoId: string;
  clave: ClaveDeOcupacion;
  adultos: number | null;
  armadoId: string | null;
  armado: string | null;
}>;

export type CambioDePrecio = Readonly<{
  categoriaId: string;
  productoId: string;
  clave: ClaveDeOcupacion;
  adultos: number | null;
  armadoId: string | null;
  /** `null` = retirar el precio. */
  importe: string | null;
}>;

export type Celda = Readonly<{
  /** La clave de la casilla (la misma del dominio). */
  id: string;
  etiqueta: string;
  /** El precio que rige, como texto decimal; `""` sin precio. */
  importe: string;
  /** «$ 70.000», «Sin cargo» o «Sin precio». */
  muestra: string;
  cambio: Omit<CambioDePrecio, "importe">;
}>;

export type PreciosDeUnConcepto = Readonly<{
  productoId: string;
  producto: string;
  tipos: readonly Readonly<{ categoriaId: string; nombre: string; celdas: readonly Celda[] }>[];
}>;

export type TextosDeLaGrilla = Readonly<{
  titulo: string;
  concepto: string;
  sinPrecio: string;
  sinCargo: string;
}>;

export const textosDeLaGrilla = (d: DiccionarioResuelto = {}): TextosDeLaGrilla => ({
  titulo: texto(d, "reservas.tarifas.precios"),
  concepto: texto(d, "reservas.tarifas.concepto"),
  sinPrecio: texto(d, "reservas.tarifas.sin_precio"),
  sinCargo: texto(d, "reservas.tarifas.sin_cargo"),
});

/** Un precio 0 es «sin cargo», no es falta de precio. */
export const esSinCargo = (importe: string): boolean =>
  importe !== "" && importeDesdeTexto(ARS, importe).unidades === 0n;

/** Dos textos de importe dicen lo mismo (`"70000"` y `"70000.00"`); vacío solo es igual a vacío. */
const mismoImporte = (a: string, b: string): boolean =>
  a === "" || b === ""
    ? a === b
    : importeDesdeTexto(ARS, a).unidades === importeDesdeTexto(ARS, b).unidades;

function etiquetaDe(c: CasillaDeLaFicha, d: DiccionarioResuelto): string {
  if (c.clave === "ARMADO") return c.armado as string;
  if (c.clave === "ADULTO") return texto(d, "reservas.tarifas.cobro.por_persona");
  if (c.clave === "MENOR") return texto(d, "reservas.tarifas.cobro.por_menor");
  return c.adultos === 1
    ? texto(d, "reservas.capacidad.resumen.adulto")
    : texto(d, "reservas.capacidad.resumen.adultos", { n: String(c.adultos) });
}

function muestraDe(importe: string, d: DiccionarioResuelto): string {
  if (importe === "") return texto(d, "reservas.tarifas.sin_precio");
  if (esSinCargo(importe)) return texto(d, "reservas.tarifas.sin_cargo");
  return formatearImporte(importe);
}

/** La grilla de una temporada, agrupada por concepto (en el orden de los conceptos) y por tipo. `precios`: el que rige en cada casilla cargada. */
export function armarLosPrecios(
  casillas: readonly CasillaDeLaFicha[],
  precios: Readonly<Record<string, string>>,
  conceptos: readonly Readonly<{ productoId: string; producto: string }>[],
  claveDe: (c: CasillaDeLaFicha) => string,
  d: DiccionarioResuelto = {},
): readonly PreciosDeUnConcepto[] {
  return conceptos.flatMap(({ productoId, producto }) => {
    const suyas = casillas.filter((c) => c.productoId === productoId);
    const tipos = [...new Map(suyas.map((c) => [c.categoriaId, c.tipo])).entries()];
    if (tipos.length === 0) return [];
    return [
      {
        productoId,
        producto,
        tipos: tipos.map(([categoriaId, nombre]) => ({
          categoriaId,
          nombre,
          celdas: suyas
            .filter((c) => c.categoriaId === categoriaId)
            .map((c) => {
              const id = claveDe(c);
              const importe = precios[id] ?? "";
              const { clave, adultos, armadoId } = c;
              return {
                id,
                etiqueta: etiquetaDe(c, d),
                importe,
                muestra: muestraDe(importe, d),
                cambio: { categoriaId, productoId, clave, adultos, armadoId },
              };
            }),
        })),
      },
    ];
  });
}

/** Lo que se manda a guardar: las casillas cuyo importe escrito ya no dice lo mismo que el que rige. `escritos`: solo las que la persona tocó. */
export function cambiosDe(
  conceptos: readonly PreciosDeUnConcepto[],
  escritos: Readonly<Record<string, string>>,
): readonly CambioDePrecio[] {
  return conceptos.flatMap((c) =>
    c.tipos.flatMap((t) =>
      t.celdas.flatMap((celda) => {
        const escrito = escritos[celda.id];
        if (escrito === undefined || mismoImporte(escrito, celda.importe)) return [];
        return [{ ...celda.cambio, importe: escrito === "" ? null : escrito }];
      }),
    ),
  );
}
