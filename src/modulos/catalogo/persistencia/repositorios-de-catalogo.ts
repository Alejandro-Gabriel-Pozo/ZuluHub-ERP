import type { Kysely } from "kysely";
import type { CatalogoDb } from "./esquema";
import { crearRepositorioDeUnidades, type RepositorioDeUnidades } from "./repositorio-de-unidades";
import {
  crearRepositorioDeClasificacion,
  type RepositorioDeClasificacion,
} from "./repositorio-de-clasificacion";
import { crearRepositorioDeCodigos, type RepositorioDeCodigos } from "./repositorio-de-codigos";
import { crearLectorDeCarta, type LectorDeCarta } from "./lector-de-carta";
import { crearRepositorioDeCartas, type RepositorioDeCartas } from "./repositorio-de-cartas";
import {
  crearRepositorioDeCuentasDeImagen,
  type RepositorioDeCuentasDeImagen,
} from "./repositorio-de-cuentas-de-imagen";
import {
  crearRepositorioDeConjuntoEnLaCarta,
  type RepositorioDeConjuntoEnLaCarta,
} from "./repositorio-de-conjunto-en-la-carta";
import {
  crearRepositorioDeDisponibilidad,
  type RepositorioDeDisponibilidad,
} from "./repositorio-de-disponibilidad";
import { crearRepositorioDeFamilias, type RepositorioDeFamilias } from "./repositorio-de-familias";
import {
  crearRepositorioDeFichasDeOpcion,
  type RepositorioDeFichasDeOpcion,
} from "./repositorio-de-fichas-de-opcion";
import {
  crearRepositorioDeConjuntos,
  type RepositorioDeConjuntos,
} from "./repositorio-de-conjuntos";
import { crearRepositorioDeOpciones, type RepositorioDeOpciones } from "./repositorio-de-opciones";
import { crearRepositorioDePrecios, type RepositorioDePrecios } from "./repositorio-de-precios";
import {
  crearRepositorioDePresentaciones,
  type RepositorioDePresentaciones,
} from "./repositorio-de-presentaciones";
import {
  crearRepositorioDeSecciones,
  type RepositorioDeSecciones,
} from "./repositorio-de-secciones";
import {
  crearRepositorioDeProductos,
  type RepositorioDeProductos,
} from "./repositorio-de-productos";

/** Los repositorios del catálogo, armados sobre la MISMA conexión de la transacción. */
export type RepositoriosDeCatalogo = Readonly<{
  productos: RepositorioDeProductos;
  /** Los combos (0181): el único repositorio que ve un producto de clase CONJUNTO. */
  conjuntos: RepositorioDeConjuntos;
  opciones: RepositorioDeOpciones;
  precios: RepositorioDePrecios;
  presentacionesDeProducto: RepositorioDePresentaciones;
  cartasPublicas: RepositorioDeCartas;
  cuentasDeImagen: RepositorioDeCuentasDeImagen;
  disponibilidadDeProductos: RepositorioDeDisponibilidad;
  conjuntosEnLaCarta: RepositorioDeConjuntoEnLaCarta;
  familias: RepositorioDeFamilias;
  fichasDeOpcion: RepositorioDeFichasDeOpcion;
  seccionesDeCarta: RepositorioDeSecciones;
  clasificacion: RepositorioDeClasificacion;
  codigos: RepositorioDeCodigos;
  unidades: RepositorioDeUnidades;
  lectorDeCarta: LectorDeCarta;
}>;

export function crearRepositoriosDeCatalogo(db: {
  withTables<T extends object>(): Kysely<T & CatalogoDb>;
}): RepositoriosDeCatalogo {
  const conexion = db.withTables<CatalogoDb>();
  return {
    productos: crearRepositorioDeProductos(conexion),
    conjuntos: crearRepositorioDeConjuntos(conexion),
    opciones: crearRepositorioDeOpciones(conexion),
    precios: crearRepositorioDePrecios(conexion),
    presentacionesDeProducto: crearRepositorioDePresentaciones(conexion),
    cartasPublicas: crearRepositorioDeCartas(conexion),
    cuentasDeImagen: crearRepositorioDeCuentasDeImagen(conexion),
    disponibilidadDeProductos: crearRepositorioDeDisponibilidad(conexion),
    conjuntosEnLaCarta: crearRepositorioDeConjuntoEnLaCarta(conexion),
    familias: crearRepositorioDeFamilias(conexion),
    fichasDeOpcion: crearRepositorioDeFichasDeOpcion(conexion),
    seccionesDeCarta: crearRepositorioDeSecciones(conexion),
    clasificacion: crearRepositorioDeClasificacion(conexion),
    codigos: crearRepositorioDeCodigos(conexion),
    unidades: crearRepositorioDeUnidades(conexion),
    lectorDeCarta: crearLectorDeCarta(conexion),
  };
}
