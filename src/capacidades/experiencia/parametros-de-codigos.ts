import { PARAMETROS_DE_CAJA } from "./respuesta-de-caja";
import { PARAMETROS_DE_CATALOGO } from "./respuesta-de-catalogo";
import { PARAMETROS_DE_COMPRAS } from "./respuesta-de-compras";
import { PARAMETROS_DE_FISCAL } from "./respuesta-fiscal";
import { PARAMETROS_DE_RESERVAS } from "./respuesta-de-reservas";
import { PARAMETROS_DE_SALON } from "./respuesta-de-salon";
import { PARAMETROS_DE_STOCK } from "./respuesta-de-stock";
import { PARAMETROS_DE_VENTAS } from "./respuesta-de-ventas";

const PARAMETROS: Readonly<Partial<Record<string, readonly string[]>>> = {
  ...PARAMETROS_DE_CATALOGO,
  ...PARAMETROS_DE_SALON,
  ...PARAMETROS_DE_COMPRAS,
  ...PARAMETROS_DE_CAJA,
  ...PARAMETROS_DE_FISCAL,
  ...PARAMETROS_DE_STOCK,
  ...PARAMETROS_DE_VENTAS,
  ...PARAMETROS_DE_RESERVAS,
};

/** Los parámetros que el código exige (los marcadores de su texto), o `undefined` si no declara ninguno. Un nombre heredado de `Object.prototype` no cuenta. */
export const parametrosDeclarados = (codigo: string): readonly string[] | undefined =>
  Object.hasOwn(PARAMETROS, codigo) ? PARAMETROS[codigo] : undefined;
