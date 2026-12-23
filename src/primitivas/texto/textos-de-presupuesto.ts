import type { Resultado } from "../resultado/resultado";
import { textoDeUnaLineaDesdeTexto, type MotivoDeTextoInvalido } from "./texto-de-una-linea";

/**
 * FICHA DEL DATO: los textos que se escriben en un PRESUPUESTO (título, subtítulo, destinatario, sección y su descripción, motivo de rechazo o de anulación). Se apoyan en `texto-de-una-linea`
 * (lista de PERMITIDOS, sin los signos de catálogo: la base usa `texto_de_catalogo_valido`, 0216). Los largos viven acá y la base los repite en sus CHECK. La descripción de un renglón NO está acá:
 * es la de la factura (`LIMITES_DE_COMPROBANTE` de fiscal).
 * Previene: un texto que la base rechaza recién al guardar y que no sale en la hoja impresa.
 */
export const TOPE_DE_CARACTERES_DEL_TITULO_DE_PRESUPUESTO = 200;
export const TOPE_DE_CARACTERES_DE_LA_DESCRIPCION_DE_SECCION = 500;
export const TOPE_DE_CARACTERES_DEL_MOTIVO_DE_PRESUPUESTO = 200;
/** La plantilla del documento (0223): banco, firmante y cargo; tipo de cuenta; dirección. La razón social usa su propia primitiva. */
export const TOPE_DE_CARACTERES_DEL_DATO_DE_PLANTILLA = 100;
export const TOPE_DE_CARACTERES_DEL_TIPO_DE_CUENTA = 60;
export const TOPE_DE_CARACTERES_DE_LA_DIRECCION_DE_PLANTILLA = 200;

const conLargo =
  (maximo: number) =>
  (texto: string): Resultado<string, MotivoDeTextoInvalido> =>
    textoDeUnaLineaDesdeTexto(texto, { maximo, exigirUnaLetra: false });

export const tituloDePresupuestoDesdeTexto = conLargo(TOPE_DE_CARACTERES_DEL_TITULO_DE_PRESUPUESTO);
export const descripcionDeSeccionDesdeTexto = conLargo(
  TOPE_DE_CARACTERES_DE_LA_DESCRIPCION_DE_SECCION,
);
export const motivoDePresupuestoDesdeTexto = conLargo(TOPE_DE_CARACTERES_DEL_MOTIVO_DE_PRESUPUESTO);
export const datoDePlantillaDesdeTexto = conLargo(TOPE_DE_CARACTERES_DEL_DATO_DE_PLANTILLA);
export const tipoDeCuentaDesdeTexto = conLargo(TOPE_DE_CARACTERES_DEL_TIPO_DE_CUENTA);
export const direccionDePlantillaDesdeTexto = conLargo(
  TOPE_DE_CARACTERES_DE_LA_DIRECCION_DE_PLANTILLA,
);
