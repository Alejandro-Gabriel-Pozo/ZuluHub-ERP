import type { Kysely, Selectable } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import { empresaId, sucursalId } from "../../../primitivas/identificadores/marca";
import type { ClaseDeUso } from "../dominio/clases";
import {
  grupoDeEleccionesId,
  opcionId,
  precioDeVentaId,
  productoId,
  seccionDeCartaId,
  versionDeOpcionId,
} from "../dominio/identificadores";
import type { ClaseDeGrupo, FilaDePrecio, Grupo, Opcion, Producto } from "../dominio/modelo";
import type { FichaValida } from "../dominio/producto";
import { imagenDeCarta } from "./filas-de-carta";
import type { CatalogoDb } from "./esquema";

/** Un texto que no es un UUID no puede ser el id de nada: la base lo rechazaría por formato en lugar de decir «no existe». */
export const FORMA_DE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Lo que la base guarda y el dominio no conoce (una clase fuera de la lista) es una falla, no un dato: nunca se autoriza a ciegas. */
function claseDeUso(texto: string): ClaseDeUso {
  switch (texto) {
    case "MATERIA_PRIMA":
    case "INSUMO":
    case "REVENTA":
    case "ELABORADO":
    case "VENDIBLE":
      return texto;
    default:
      throw new RangeError(`clase de uso inválida en la base: ${texto}`);
  }
}

export function claseDeGrupo(texto: string): ClaseDeGrupo {
  if (texto === "VARIANTE" || texto === "INCLUIDA" || texto === "ADICIONAL") return texto;
  throw new RangeError(`clase de grupo inválida en la base: ${texto}`);
}

/**
 * Los productos COMUNES de la empresa, con todas sus columnas: sin los combos (clase CONJUNTO, 0181, DEC-CAT-053), que solo leen y escriben los casos de uso de
 * combos (`repositorio-de-conjuntos.ts`). Para los caminos del producto común (ficha, lista, editar, desactivar, opciones) un combo no existe.
 * Previene: editar la ficha de un combo como si fuera un plato, darle grupos de opciones o listarlo entre los productos.
 */
export const productosComunes = (db: Kysely<CatalogoDb>, empresa: EmpresaId) =>
  db
    .selectFrom("producto")
    .selectAll()
    .where("empresa_id", "=", empresa)
    .where("clase_de_uso", "<>", "CONJUNTO");

export function aProducto(fila: Selectable<CatalogoDb["producto"]>): Producto {
  return {
    id: productoId(fila.id),
    empresaId: empresaId(fila.empresa_id),
    nombre: fila.nombre,
    nombreDeCocina: fila.nombre_de_cocina,
    descripcionEnCarta: fila.descripcion_en_vidriera,
    codigo: fila.codigo,
    codigoDeBarras: fila.codigo_de_barras,
    foto: imagenDeCarta(
      {
        proveedor: fila.foto_proveedor,
        cuenta: fila.foto_cuenta,
        idPublico: fila.foto_id_publico,
        version: fila.foto_version,
        extension: fila.foto_extension,
      },
      "foto",
    ),
    fotoVisible: fila.foto_visible,
    tipo: fila.tipo as Producto["tipo"],
    claseDeUso: claseDeUso(fila.clase_de_uso),
    unidadBaseId: fila.unidad_base_id,
    unidadDeVentaId: fila.unidad_de_venta_id,
    pasoMinimo: fila.paso_minimo,
    porcionesOfrecidas: fila.porciones_ofrecidas,
    alicuota: fila.alicuota_iva,
    faltaCompletar: fila.falta_completar,
    seVende: fila.se_vende,
    seccionDeCartaId:
      fila.seccion_de_vidriera_id === null ? null : seccionDeCartaId(fila.seccion_de_vidriera_id),
    activo: fila.activo,
    versionDeOpciones: fila.version_de_opciones,
    version: fila.version,
  };
}

/** Las columnas comunes al alta y a la edición de la ficha (`insertar` y `actualizarFicha` de `repositorio-de-productos.ts`), en su archivo junto a `aProducto` (la lectura inversa). */
export function columnasDeFicha(f: FichaValida) {
  return {
    nombre: f.nombre,
    nombre_clave: f.nombreClave,
    nombre_de_cocina: f.nombreDeCocina,
    descripcion_en_vidriera: f.descripcionEnCarta,
    codigo: f.codigo,
    codigo_de_barras: f.codigoDeBarras,
    alicuota_iva: f.alicuota,
    seccion_de_vidriera_id: f.seccionDeCartaId,
  };
}

export function aGrupo(fila: Selectable<CatalogoDb["grupo_de_elecciones"]>): Grupo {
  return {
    id: grupoDeEleccionesId(fila.id),
    productoId: productoId(fila.producto_id),
    clase: claseDeGrupo(fila.clase),
    esTamano: fila.es_tamano,
    nombre: fila.nombre,
    esObligatorio: fila.es_obligatorio,
    admiteVarias: fila.admite_varias,
    seMuestraEnCarta: fila.se_muestra_en_vidriera,
    apareceEnLaGuia: fila.aparece_en_la_guia,
    orden: fila.orden,
    activo: fila.activo,
  };
}

/** La opción con los datos de su versión vigente (la de mayor número). */
export type FilaDeOpcionVigente = Readonly<{
  id: string;
  grupo_id: string;
  orden: number;
  activa: boolean;
  version_id: string;
  numero: number;
  nombre: string;
  recargo: string;
  factor_de_tamano: string;
}>;

export function aOpcion(fila: FilaDeOpcionVigente): Opcion {
  return {
    id: opcionId(fila.id),
    grupoId: grupoDeEleccionesId(fila.grupo_id),
    orden: fila.orden,
    activa: fila.activa,
    versionId: versionDeOpcionId(fila.version_id),
    numero: fila.numero,
    nombre: fila.nombre,
    recargo: fila.recargo,
    factorDeTamano: fila.factor_de_tamano,
  };
}

export function aFilaDePrecio(fila: Selectable<CatalogoDb["precio_de_venta"]>): FilaDePrecio {
  return {
    id: precioDeVentaId(fila.id),
    productoId: productoId(fila.producto_id),
    opcionId: fila.opcion_id === null ? null : opcionId(fila.opcion_id),
    sucursalId: fila.sucursal_id === null ? null : sucursalId(fila.sucursal_id),
    precio: fila.precio,
    unidadId: fila.unidad_id,
    pasoMinimo: fila.paso_minimo,
    vigenteDesde: fila.vigente_desde,
  };
}
