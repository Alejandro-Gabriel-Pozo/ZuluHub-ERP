import type { EmpresaId } from "../../primitivas/identificadores/marca";
import type { ClaseDeUso } from "./dominio/clases";

/**
 * Lo que el catálogo deja leer a stock (E5 §3.3): el producto que se controla o se compone (clase, activo, unidad base, dimensión) y lo que
 * consume cada versión de opción. Es el CONTRATO; lo implementa `stock/persistencia`, que lee las columnas que declara su `tablas.ts` (stock
 * requiere catalogo; una prueba compara esas columnas con las del catálogo). Solo tipos: el catálogo no lee ni escribe nada de stock.
 * Previene: que stock lea de un producto algo que el catálogo no promete (cada campo nuevo se pide acá y se prueba contra el esquema).
 */
export type ProductoParaStock = Readonly<{
  id: string;
  nombre: string;
  /** El nombre comparado sin distinguir mayúsculas (la base lo guarda; sirve para ordenar y buscar). */
  nombreClave: string;
  claseDeUso: ClaseDeUso;
  /** Un servicio (0426) no tiene stock propio. */
  tipo: "BIEN" | "SERVICIO";
  activo: boolean;
  /** La unidad base: inmutable, y la unidad de stock del artículo. */
  unidadBaseId: string;
  dimension: string;
}>;

/** Una línea de `consumo_de_opcion`: cuánto del insumo consume la opción por unidad vendida, en la unidad base del insumo (texto decimal exacto). */
export type ConsumoDeVersion = Readonly<{
  insumoId: string;
  cantidad: string;
  escalaConTamano: boolean;
}>;

/**
 * El precio de venta vigente de un producto para costear su margen (food cost): el de la sucursal si tiene el suyo y, si no, el de la empresa (la regla vive en la base: `precio_vigente`). `precio` es
 * texto decimal exacto (6 decimales, pesos argentinos, IVA incluido) o `null` si el precio es abierto; viene con la unidad y el paso con que se cargó, la unidad base del producto y su IVA en puntos
 * (`null` si el producto no lleva alícuota o es una que no se conoce). Un producto sin ninguna fila de precio no devuelve nada.
 */
export type PrecioDeVentaParaStock = Readonly<{
  precio: string | null;
  unidadDelPrecioId: string;
  pasoMinimo: string;
  unidadBaseId: string;
  ivaEnPuntos: string | null;
}>;

/**
 * Una opción elegible de un producto con su VERSIÓN vigente (la de mayor número): lo que stock necesita para costear «el plato con la opción». `recargoConIva` es lo que se cobra de más por elegirla (texto decimal
 * exacto, 6 decimales, IVA incluido): el de la sucursal si tiene el suyo y, si no, el de la última versión (la misma regla que al cotizar).
 */
export type OpcionParaCostear = Readonly<{
  opcionId: string;
  versionId: string;
  nombre: string;
  recargoConIva: string;
}>;

/** Un grupo de elecciones activo del producto (INCLUIDA o ADICIONAL: la variante no consume), con sus opciones activas en el orden de la carta. */
export type GrupoParaCostear = Readonly<{
  grupoId: string;
  nombre: string;
  clase: "INCLUIDA" | "ADICIONAL";
  esObligatorio: boolean;
  admiteVarias: boolean;
  opciones: readonly OpcionParaCostear[];
}>;

export interface ProductosParaStock {
  obtener(empresa: EmpresaId, id: string): Promise<ProductoParaStock | null>;
  /**
   * Lo mismo con `SELECT … FOR SHARE`: quien lo lee para controlar o componer espera a quien lo está desactivando (o ve el producto ya
   * desactivado). No se puede usar en una transacción de solo lectura.
   */
  bloquearCompartido(empresa: EmpresaId, id: string): Promise<ProductoParaStock | null>;
  /** Los productos de esos ids (los que no existen no vuelven), activos o no. */
  porIds(empresa: EmpresaId, ids: readonly string[]): Promise<ProductoParaStock[]>;
  /** Lo que consume cada versión de opción (vigente o vieja, inmutable una vez sellada), por id de versión y en orden. */
  consumoDeVersiones(
    empresa: EmpresaId,
    versiones: readonly string[],
  ): Promise<Map<string, ConsumoDeVersion[]>>;
  /**
   * Los grupos de elecciones activos del producto con sus opciones activas y su versión vigente, en el orden de la carta; solo lectura. El recargo de cada opción es el de la sucursal si se da y tiene el suyo
   * (`precio_vigente`, el único lector de precios) y, si no, el de su última versión.
   */
  eleccionesDelProducto(
    empresa: EmpresaId,
    productoId: string,
    sucursalId: string | null,
    en: Date,
  ): Promise<GrupoParaCostear[]>;
  /** El factor de tamaño de cada versión de opción (texto decimal), por id de versión; 1 por defecto en la base. */
  factoresDeTamano(empresa: EmpresaId, versiones: readonly string[]): Promise<Map<string, string>>;
  /** El precio de venta vigente en `en` (de la sucursal, si se da y tiene el suyo; si no, el de la empresa). `null` si el producto no existe o nunca tuvo precio. Solo lectura. */
  precioDeVenta(
    empresa: EmpresaId,
    productoId: string,
    sucursalId: string | null,
    en: Date,
  ): Promise<PrecioDeVentaParaStock | null>;
}
