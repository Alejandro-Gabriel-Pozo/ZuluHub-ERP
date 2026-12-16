/**
 * Catálogo de ESCENARIOS de negocio de punta a punta (fase 1). Un escenario es una prueba escrita en palabras de negocio (Dado / Cuando / Entonces) que corre contra la base real
 * con los casos de uso de verdad (sin pantallas) y mira el RESULTADO completo de una operación que cruza módulos (stock, caja, ticket, auditoría).
 *
 * Qué previene: que un resultado de negocio que nadie programó ni probó pase con todo verde (caso real: «una opción-elaborado sin artículo propio no descuenta stock al vender»: la mutación
 * medía las pruebas que existían, y ninguna miraba el stock después de una venta entera).
 *
 * Cómo se agrega uno (3 pasos):
 *  1. Una entrada acá, con el próximo número, su título de negocio y el nombre del archivo.
 *  2. El archivo `NN-nombre.test.ts` en esta carpeta: `describe(ESCENARIOS.X.titulo, …)`, el «Dado» con `armarElDado` (`dado.ts`), un `it` por cosa que se verifica, con Dado / Cuando / Entonces en el título.
 *  3. Todo escenario verifica además la repetición con la misma clave (no descuenta dos veces) y que otra empresa no ve ni cambia ese stock.
 * `catalogo.test.ts` falla si un archivo de esta carpeta no está acá, o una entrada no tiene su archivo.
 *
 * Los escenarios 2 y 3 (opción elaborada con y sin artículo propio) los construye otra sesión y se suman acá cuando lleguen.
 */
export type EscenarioDeNegocio = Readonly<{
  /** Número del escenario en la propuesta; no se reutiliza. */
  id: number;
  /** En palabras de negocio. */
  titulo: string;
  /** El archivo de esta carpeta que lo prueba. */
  archivo: string;
}>;

export const ESCENARIOS = {
  PLATO_CON_RECETA: {
    id: 1,
    titulo: "Escenario 1: vender un plato con receta descuenta sus ingredientes",
    archivo: "01-plato-con-receta.test.ts",
  },
  PLATO_EN_MEDIO_TAMANO: {
    id: 4,
    titulo: "Escenario 4: vender un plato en medio tamaño descuenta la proporción del tamaño",
    archivo: "04-plato-en-medio-tamano.test.ts",
  },
  COMBO_O_PROMOCION: {
    id: 5,
    titulo: "Escenario 5: vender una promoción cobra su precio y descuenta cada componente",
    archivo: "05-combo-o-promocion.test.ts",
  },
} as const satisfies Record<string, EscenarioDeNegocio>;
