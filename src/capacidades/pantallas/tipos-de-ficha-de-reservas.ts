import type { ClaveAccion } from "../modulos/catalogo";
import type { ClaveDeTexto } from "../vocabulario/catalogo";

/**
 * La forma de las fichas de las pantallas de Reservas (`ficha-de-reservas.ts` y `ficha-de-armados.ts`): rutas y archivos, el acceso, los botones con la acción de permiso que envía cada uno, los
 * estados y cada texto con SU uso y SU fuente. Vive aparte para que las dos fichas la compartan sin importarse entre sí (ciclo). Todavía no hay analizador común de fichas: las comprueba
 * `test/web/ficha-de-reservas.test.ts`.
 */

export type FuenteDeTexto = Readonly<{ decidio: string; donde: string }>;
type TextoDeFicha = Readonly<{ usos: readonly string[]; fuente: FuenteDeTexto }>;
type BotonDeFicha = Readonly<{
  id: string;
  texto: ClaveDeTexto;
  hace: Readonly<{ navega: string }> | Readonly<{ envia: ClaveAccion }>;
  /** Sin la acción el botón no se muestra: es solo una ayuda, decide el servidor. */
  sinPermiso: "AUSENTE";
}>;

export type FichaDePantalla = Readonly<{
  archivos: readonly string[];
  rutas: readonly string[];
  titulo: ClaveDeTexto;
  acceso: ClaveAccion;
  botones: readonly BotonDeFicha[];
  estados: Readonly<Record<"ERROR" | "SIN_PERMISO", "GENERICO">>;
  textos: Readonly<Partial<Record<ClaveDeTexto, TextoDeFicha>>>;
  estadoDeLaFicha: "EN_CONSTRUCCION" | "TERMINADA";
}>;
