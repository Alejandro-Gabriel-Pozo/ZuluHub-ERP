import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";

/**
 * Lo que la ficha de la mesa y la hoja de «Unir» necesitan de la capacidad operativa (dueño, 02/12/2026; DEC-SAL-011): los comensales de la cuenta, las sillas de la mesa y el aviso cuando hay más
 * comensales que sillas. Puro: sin React ni servidor. Los textos salen del catálogo (`salon.texto.capacidad_*`); no se arma ninguno nuevo. El aviso AVISA, nunca bloquea: lo que se guarda lo decide el servidor.
 * Chequeo: `test/web/modelo-de-la-capacidad.test.ts`.
 */

export type TextosDeLaCapacidad = Readonly<{
  sillas: string;
  comensales: string;
  hayMasComensalesQueSillas: string;
  guardar: string;
}>;

export type OcupacionDeLaMesa = Readonly<{
  comensales: number;
  sillas: number | null;
  excedeLasSillas: boolean;
  version: number;
}>;

/** Las sillas y los comensales de una mesa (nulos: sin cargar / sin cuenta). */
export type CapacidadDeUnaMesa = Readonly<{ sillas: number | null; comensales: number | null }>;

export type CapacidadDeLaMesa = Readonly<{
  textos: TextosDeLaCapacidad;
  /** Las sillas de ESTA mesa (`null` = sin cargar). */
  sillas: number | null;
  /** La ocupación de la cuenta abierta de esta mesa; `null` si no la tiene (cuenta anterior a la capacidad operativa): se carga al corregir. */
  ocupacion: OcupacionDeLaMesa | null;
  /** Lo que se sabe de cada mesa de la sucursal (por id) para proponer las sumas al unir. */
  deLasMesas: Readonly<Record<string, CapacidadDeUnaMesa>>;
}>;

export const textosDeLaCapacidad = (d: DiccionarioResuelto = {}): TextosDeLaCapacidad => ({
  sillas: texto(d, "salon.texto.capacidad_sillas"),
  comensales: texto(d, "salon.texto.capacidad_comensales"),
  hayMasComensalesQueSillas: texto(d, "salon.texto.capacidad_hay_mas_comensales_que_sillas"),
  guardar: texto(d, "salon.texto.admin_guardar"),
});

/** Uno o dos dígitos y no cero: la forma de un número de comensales o de sillas (el rango exacto lo decide el servidor). */
export const esCantidadDePersonas = (valor: string): boolean =>
  /^[0-9]{1,2}$/.test(valor) && Number(valor) >= 1;

/** ¿Hay más comensales que sillas con lo que se escribió? Sin sillas cargadas o con algo que no es un número, no se puede decir. */
export function pasaDeLasSillas(comensales: string, sillas: number | null): boolean {
  return sillas !== null && esCantidadDePersonas(comensales) && Number(comensales) > sillas;
}

/** La suma que se propone al unir (lo que cada mesa sabe; lo que no, cuenta cero); vacío si no hay nada que proponer. */
export function sumaParaUnir(
  actual: CapacidadDeUnaMesa,
  destino: CapacidadDeUnaMesa | undefined,
): Readonly<{ sillas: string; comensales: string }> {
  const sillas = (actual.sillas ?? 0) + (destino?.sillas ?? 0);
  const comensales = (actual.comensales ?? 0) + (destino?.comensales ?? 0);
  return {
    sillas: sillas > 0 ? String(sillas) : "",
    comensales: comensales > 0 ? String(comensales) : "",
  };
}

/** La capacidad que la página arma desde la ficha de la mesa y la capacidad de la sucursal. */
export function armarLaCapacidadDeLaMesa(
  ficha: Readonly<{ sillas: number | null; ocupacion: OcupacionDeLaMesa | null }>,
  mesas: readonly Readonly<{
    mesaId: string;
    sillas: number | null;
    comensales: number | null;
  }>[],
  d: DiccionarioResuelto = {},
): CapacidadDeLaMesa {
  return {
    textos: textosDeLaCapacidad(d),
    sillas: ficha.sillas,
    ocupacion: ficha.ocupacion,
    deLasMesas: Object.fromEntries(
      mesas.map((m) => [m.mesaId, { sillas: m.sillas, comensales: m.comensales }]),
    ),
  };
}
