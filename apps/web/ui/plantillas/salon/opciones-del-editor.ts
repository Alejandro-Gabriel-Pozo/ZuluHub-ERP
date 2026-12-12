import type { ClaveDeTexto } from "../../../../../src/capacidades/vocabulario/catalogo";

/** Lo que es un elemento del plano: una mesa o una figura. */
export type ClaseDeElemento = "MESA" | "FIGURA";

/** Una figura de la paleta: lo que se agrega (las mesas toman su tamaño de las medidas del servidor). */
export type Opcion = Readonly<{
  id: string;
  clase: ClaseDeElemento;
  tipo: string;
  tamano: string | null;
  /** Medidas de una figura; las mesas no las llevan. */
  ancho: number;
  alto: number;
  /** Largo mínimo y máximo (en casillas) si se puede alargar y acortar. */
  largo: Readonly<{ min: number; max: number }> | null;
  clave: ClaveDeTexto;
}>;

export const OPCIONES: readonly Opcion[] = [
  {
    id: "MESA_REDONDA",
    clase: "MESA",
    tipo: "REDONDA",
    tamano: "CHICA",
    ancho: 2,
    alto: 2,
    largo: null,
    clave: "salon.texto.plano_figura_mesa_redonda",
  },
  {
    id: "MESA_CUADRADA",
    clase: "MESA",
    tipo: "CUADRADA",
    tamano: "CHICA",
    ancho: 2,
    alto: 2,
    largo: null,
    clave: "salon.texto.plano_figura_mesa_cuadrada",
  },
  {
    id: "MESA_LARGA",
    clase: "MESA",
    tipo: "LARGA",
    tamano: "MEDIANA",
    ancho: 4,
    alto: 2,
    largo: null,
    clave: "salon.texto.plano_figura_mesa_larga",
  },
  {
    id: "BARRA",
    clase: "FIGURA",
    tipo: "BARRA",
    tamano: null,
    ancho: 5,
    alto: 2,
    largo: { min: 2, max: 12 },
    clave: "salon.texto.plano_figura_barra",
  },
  {
    id: "PARED",
    clase: "FIGURA",
    tipo: "PARED",
    tamano: null,
    ancho: 4,
    alto: 1,
    largo: { min: 1, max: 14 },
    clave: "salon.texto.plano_figura_pared",
  },
  {
    id: "PUERTA",
    clase: "FIGURA",
    tipo: "PUERTA",
    tamano: null,
    ancho: 2,
    alto: 2,
    largo: null,
    clave: "salon.texto.plano_figura_puerta",
  },
  {
    id: "COLUMNA",
    clase: "FIGURA",
    tipo: "COLUMNA",
    tamano: null,
    ancho: 1,
    alto: 1,
    largo: null,
    clave: "salon.texto.plano_figura_columna",
  },
  {
    id: "COCINA",
    clase: "FIGURA",
    tipo: "COCINA",
    tamano: null,
    ancho: 4,
    alto: 3,
    largo: null,
    clave: "salon.texto.plano_figura_cocina",
  },
];

/** La opción de la paleta de un elemento (las mesas por su forma; las figuras por su tipo). */
export const opcionDe = (
  e: Readonly<{ clase: ClaseDeElemento; tipo: string }>,
): Opcion | undefined => OPCIONES.find((o) => o.clase === e.clase && o.tipo === e.tipo);
