import type { IdDeDato } from "../datos/registro";
import type { ClaveAccionDePlataforma } from "../permisos/plataforma";

/**
 * La ficha de una pantalla de la consola cuyos textos están escritos en el código, sin clave en el catálogo (las de «Empresas», el ingreso, «Listas» y «Submarcas»).
 * `FichaDePantallaDeConsola` (la de «Planes») exige claves; esta declara el texto tal cual, para no inventar claves ni fuentes. La comprueba
 * `test/web/ficha-de-consola-escrita.test.ts`: cada texto está en los archivos, los campos son exactamente los de esos archivos y las acciones existen.
 * Previene: una pantalla de la consola sin declarar quién la ve y qué campos pide.
 */
export type FichaDeConsolaEscrita = Readonly<{
  archivos: readonly string[];
  rutas: readonly string[];
  /** Quién la ve: las acciones de lectura que usa la pantalla, o el paso del ingreso (antes de tener acceso no hay acción). */
  acceso: readonly ClaveAccionDePlataforma[] | Readonly<{ paso: string }>;
  /** Exactamente los datos de los campos de esos archivos. */
  campos: readonly IdDeDato[];
  /** Los botones y enlaces, con su texto visible. `envia`: la acción de permiso que el servidor exige. */
  botones: readonly Readonly<{
    texto: string;
    hace:
      | Readonly<{ navega: string }>
      | Readonly<{ envia: ClaveAccionDePlataforma }>
      | Readonly<{ enLaPantalla: true }>
      | Readonly<{ ingreso: string }>;
  }>[];
  /** Títulos y avisos escritos en el código, sin clave ni decisión registrada. */
  textosSinClave: readonly string[];
  estadoDeLaFicha: "EN_CONSTRUCCION" | "TERMINADA";
}>;
