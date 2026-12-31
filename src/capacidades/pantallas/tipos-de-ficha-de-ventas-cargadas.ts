import type { ClaveAccion } from "../modulos/catalogo";
import type { ClaveDeTexto } from "../vocabulario/catalogo";

/** La forma de las fichas de «Comprobantes de venta cargados» (la usan la del módulo y las de cada pantalla). */
export type FuenteDeTexto = Readonly<{ decidio: string; donde: string }>;
type TextoDeFicha = Readonly<{ usos: readonly string[]; fuente: FuenteDeTexto }>;
type BotonDeFicha = Readonly<{
  id: string;
  texto: ClaveDeTexto;
  hace:
    Readonly<{ navega: string }> | Readonly<{ abre: string }> | Readonly<{ envia: ClaveAccion }>;
  /** El botón ausente es solo una ayuda: decide el servidor. */
  sinPermiso: "AUSENTE";
  /** La acción que lo ofrece. */
  permiso: ClaveAccion;
}>;
type PantallaDeFicha = Readonly<{
  id: string;
  ruta: string;
  titulo: ClaveDeTexto;
  /** La acción que exige la lectura de la pantalla. */
  acceso: ClaveAccion;
}>;

export type FichaDeVentasCargadas = Readonly<{
  archivos: readonly string[];
  pantallas: readonly PantallaDeFicha[];
  botones: readonly BotonDeFicha[];
  /** El error y la falta de permiso salen con el mensaje genérico aprobado (salvo los avisos con texto propio de la maqueta). */
  estados: Readonly<Record<"ERROR" | "SIN_PERMISO", "GENERICO">>;
  textos: Readonly<Partial<Record<ClaveDeTexto, TextoDeFicha>>>;
  estadoDeLaFicha: "EN_CONSTRUCCION" | "TERMINADA";
}>;
