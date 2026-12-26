import type { Kysely } from "kysely";
import type { VentasDb } from "../../ventas/publico";
import type { ComandasDb } from "./esquema";
import {
  crearRepositorioDeAnulaciones,
  type RepositorioDeAnulaciones,
} from "./repositorio-de-anulaciones";
import { crearRepositorioDeEnvios, type RepositorioDeEnvios } from "./repositorio-de-envios";
import {
  crearRepositorioDeImpresion,
  type RepositorioDeImpresion,
} from "./repositorio-de-impresion";
import {
  crearRepositorioDePrecuentas,
  type RepositorioDePrecuentas,
} from "./repositorio-de-precuentas";

/** Los repositorios de comandas, armados sobre la MISMA conexión de la transacción (la composición los suma a la `Tx` compuesta). */
export type RepositoriosDeComandas = Readonly<{
  envios: RepositorioDeEnvios;
  impresion: RepositorioDeImpresion;
  anulacionesPosteriores: RepositorioDeAnulaciones;
  precuentas: RepositorioDePrecuentas;
}>;

export function crearRepositoriosDeComandas(db: {
  withTables<T extends object>(): Kysely<T & ComandasDb & VentasDb>;
}): RepositoriosDeComandas {
  const conexion = db.withTables<ComandasDb & VentasDb>();
  return {
    envios: crearRepositorioDeEnvios(conexion),
    impresion: crearRepositorioDeImpresion(conexion),
    anulacionesPosteriores: crearRepositorioDeAnulaciones(conexion),
    precuentas: crearRepositorioDePrecuentas(conexion),
  };
}
