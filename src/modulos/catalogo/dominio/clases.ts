/**
 * Las cinco clases de uso de un producto (decisión 131) y lo que cada una pide y prohíbe (§3.3). La clase se elige al crear y NO cambia, salvo VENDIBLE <-> REVENTA y solo si nada está
 * atado al producto (decisión del dueño, 11/12/2026, «Sí, aprobadas las tres»; migración 0170, que reemplaza el «no cambia» de K1 de 0025: la regla vigente es esa). Lo hace cumplir también la
 * base (CHECK y disparadores de 0025 y 0170): esto es el mismo cuadro, para decidir antes de escribir.
 */
export const CLASES_DE_USO = [
  "MATERIA_PRIMA",
  "INSUMO",
  "REVENTA",
  "ELABORADO",
  "VENDIBLE",
] as const;
export type ClaseDeUso = (typeof CLASES_DE_USO)[number];

export const esClaseDeUso = (texto: string): texto is ClaseDeUso =>
  (CLASES_DE_USO as readonly string[]).includes(texto);

const CLASES_QUE_VENDEN: readonly ClaseDeUso[] = ["REVENTA", "VENDIBLE"];
/**
 * Lo que una opción puede consumir (139; el prototipo ofrece materia prima, insumo y reventa) y, desde la decisión del dueño del 12/11/2026
 * (`decisiones-del-dueno-2026-11.md`, fila «opción que consume un elaborado», CYN 179 Q9), un ELABORADO. La base copia esta lista en
 * `consumo_de_opcion_validar` (0057) y `insumosElegibles` la usa: una sola regla.
 */
const CLASES_QUE_SE_CONSUMEN: readonly ClaseDeUso[] = [
  "MATERIA_PRIMA",
  "INSUMO",
  "REVENTA",
  "ELABORADO",
];
/**
 * Lo que `controlarArticulo` (stock) acepta siempre: materia prima, insumo y reventa. El elaborado y el vendible solo con la perilla `produccion` y una receta (`seProduceLaClase`):
 * por eso no comparte lista con `CLASES_QUE_SE_CONSUMEN`. Previene: que habilitar el consumo de un elaborado en una opción lo deje controlable por arrastre.
 */
const CLASES_QUE_CONTROLAN_STOCK: readonly ClaseDeUso[] = ["MATERIA_PRIMA", "INSUMO", "REVENTA"];

/**
 * Las clases que pueden tener STOCK PROPIO si la empresa enciende la producción (E6, D94): el elaborado y el vendible. Se controlan con la perilla `produccion` y una receta vigente
 * (`controlarArticulo`), no por la lista de `seControlaStockLaClase`. Una sola regla para el caso de uso y para la ficha.
 */
export const seProduceLaClase = (clase: ClaseDeUso): boolean =>
  clase === "ELABORADO" || clase === "VENDIBLE";

/** Las clases cuya ficha puede guardar la alícuota de IVA: las que se venden y, para precargar la factura de compra, materia prima e insumo (dueño, 22/12/2026, DEC-COM-208). La base la copia en `producto_clase_sin_venta_ck` (0217). */
const CLASES_CON_ALICUOTA: readonly ClaseDeUso[] = [
  "MATERIA_PRIMA",
  "INSUMO",
  "REVENTA",
  "VENDIBLE",
];
export const admiteAlicuotaLaClase = (clase: ClaseDeUso): boolean =>
  CLASES_CON_ALICUOTA.includes(clase);

/** Reventa y producto vendible: llevan alícuota (obligatoria), sección, nombre de cocina, descripción, precio y opciones. */
export const vendeLaClase = (clase: ClaseDeUso): boolean => CLASES_QUE_VENDEN.includes(clase);
export const seConsumeLaClase = (clase: ClaseDeUso): boolean =>
  CLASES_QUE_SE_CONSUMEN.includes(clase);
export const seControlaStockLaClase = (clase: ClaseDeUso): boolean =>
  CLASES_QUE_CONTROLAN_STOCK.includes(clase);

/**
 * La única pareja de clases que se cambia una por otra (0170): vendible y reventa. Las dos venden, así que todos los CHECK de la ficha siguen valiendo. La base lo impone aun contra el dueño de la base
 * (`producto_validar`); esto es el mismo cuadro para decidir antes de escribir.
 */
const CLASES_QUE_SE_CAMBIAN_ENTRE_SI: readonly ClaseDeUso[] = ["VENDIBLE", "REVENTA"];
/** La clase a la que pasa un producto con el botón «Cambiar clase»: la otra de la pareja, o `null` si su clase no se cambia (materia prima, insumo, elaborado). */
export const claseAlQueSeCambia = (de: ClaseDeUso): ClaseDeUso | null =>
  de === "VENDIBLE" ? "REVENTA" : de === "REVENTA" ? "VENDIBLE" : null;
export const puedeCambiarDeClase = (de: ClaseDeUso, a: ClaseDeUso): boolean =>
  CLASES_QUE_SE_CAMBIAN_ENTRE_SI.includes(de) && CLASES_QUE_SE_CAMBIAN_ENTRE_SI.includes(a);
