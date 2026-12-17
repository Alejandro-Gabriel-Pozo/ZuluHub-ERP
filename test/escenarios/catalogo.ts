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
 * «Conducta actual, a revisar»: escenarios que fijan lo que el sistema hace hoy aunque quizás no sea lo que el negocio quiere (6 y 7). No fallan ni se saltean: si el dueño decide otra cosa, se cambian.
 */
export type EscenarioDeNegocio = Readonly<{
  /** Número del escenario en la propuesta; no se reutiliza. */
  id: number;
  /** En palabras de negocio. */
  titulo: string;
  /** El archivo de esta carpeta que lo prueba. */
  archivo: string;
  /**
   * Documenta lo que el sistema hace HOY y que quizás no es lo que el negocio quiere: no es una decisión del dueño. Si se decide otra cosa, el escenario cambia. El título lo dice
   * con «conducta actual, a revisar».
   */
  conductaActualARevisar?: true;
}>;

export const ESCENARIOS = {
  PLATO_CON_RECETA: {
    id: 1,
    titulo: "Escenario 1: vender un plato con receta descuenta sus ingredientes",
    archivo: "01-plato-con-receta.test.ts",
  },
  OPCION_CON_VARIOS_CONSUMOS: {
    id: 2,
    titulo: "Escenario 2: una opción que consume varios productos directos los descuenta a todos",
    archivo: "02-opcion-con-varios-consumos.test.ts",
  },
  OPCION_CON_ELABORADO_PROPIO: {
    id: 3,
    titulo:
      "Escenario 3: una opción que consume un elaborado con artículo propio descuenta ese artículo",
    archivo: "03-opcion-con-elaborado-propio.test.ts",
  },
  PLATO_EN_MEDIO_TAMANO: {
    id: 4,
    // Es una VARIANTE DE TAMAÑO con factor (0,5), no una fracción de la cantidad vendida (escenario 8). La receta baja según la medida desde el 17/12/2026, sin la perilla `composiciones_por_tamano` (sin consumidor).
    titulo:
      "Escenario 4: vender un plato con variante de tamaño «Media» (factor 0,5) descuenta la proporción del tamaño: la receta base y lo que escala",
    archivo: "04-plato-en-medio-tamano.test.ts",
  },
  COMBO_O_PROMOCION: {
    id: 5,
    titulo: "Escenario 5: vender una promoción cobra su precio y descuenta cada componente",
    archivo: "05-combo-o-promocion.test.ts",
  },
  ELABORADO_SIN_ARTICULO_NI_RECETA: {
    id: 6,
    titulo:
      "Escenario 6 (conducta actual, a revisar): una opción que consume un elaborado sin artículo ni receta no descuenta nada y la venta pasa sin aviso",
    archivo: "06-elaborado-sin-articulo-ni-receta.test.ts",
    conductaActualARevisar: true,
  },
  PLATO_SIN_RECETA_CON_OPCION_QUE_CONSUME: {
    id: 7,
    titulo:
      "Escenario 7 (conducta actual, a revisar): un plato sin receta ni artículo con una opción que consume no descuenta lo de la opción",
    archivo: "07-plato-sin-receta-con-opcion-que-consume.test.ts",
    conductaActualARevisar: true,
  },
  MEDIA_PIZZA_POR_FRACCIONES: {
    id: 8,
    titulo:
      "Escenario 8: vender media pizza por fracciones cobra la mitad, descuenta la mitad del stock y se puede repetir y anular",
    archivo: "08-media-pizza-por-fracciones.test.ts",
  },
  VENTA_CON_STOCK_INSUFICIENTE: {
    id: 9,
    titulo:
      "Escenario 9: una venta con stock insuficiente pasa o se frena según la política y deja rastro",
    archivo: "09-venta-con-stock-insuficiente.test.ts",
  },
  COBRO_DE_MESA_CON_DOS_MEDIOS: {
    id: 10,
    titulo:
      "Escenario 10: cobrar una mesa con efectivo y tarjeta suma la caja por medio y descuenta el stock una vez",
    archivo: "10-cobro-de-mesa-con-dos-medios.test.ts",
  },
  COBRO_REPETIDO: {
    id: 11,
    titulo:
      "Escenario 11: un cobro repetido (doble clic o corte de red) cobra y descuenta una sola vez",
    archivo: "11-cobro-repetido.test.ts",
  },
  ANULAR_EL_COBRO: {
    id: 12,
    titulo:
      "Escenario 12: anular un ticket cobrado devuelve la caja y el stock una sola vez, con quién y cuándo",
    archivo: "12-anular-el-cobro.test.ts",
  },
  CIERRE_DEL_DIA_CORTE_DE_MEDIANOCHE: {
    id: 13,
    titulo:
      "Escenario 13: las ventas de las 23:50 y de las 00:10 hora Argentina caen cada una en su día",
    archivo: "13-cierre-del-dia-corte-de-medianoche.test.ts",
  },
  VENTA_PASADA_LA_MEDIANOCHE_CON_LA_CAJA_ABIERTA: {
    id: 14,
    titulo:
      "Escenario 14 (conducta actual, a revisar): una venta cobrada pasada la medianoche con la caja del día anterior abierta queda en el día anterior",
    archivo: "14-venta-pasada-la-medianoche-con-la-caja-abierta.test.ts",
    conductaActualARevisar: true,
  },
  MESA_CON_VARIAS_RONDAS: {
    id: 15,
    titulo:
      "Escenario 15: una mesa con varias rondas y una línea anulada cobra y descuenta solo lo vigente",
    archivo: "15-mesa-con-varias-rondas.test.ts",
  },
} as const satisfies Record<string, EscenarioDeNegocio>;
