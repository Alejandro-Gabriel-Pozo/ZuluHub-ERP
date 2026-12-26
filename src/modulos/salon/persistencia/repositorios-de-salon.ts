import type { Kysely } from "kysely";
import type { SalonDb } from "./esquema";
import {
  crearRepositorioDeCierresSinConsumo,
  type RepositorioDeCierresSinConsumo,
} from "./repositorio-de-cierres-sin-consumo";
import {
  crearRepositorioDeCuentasMostradas,
  type RepositorioDeCuentasMostradas,
} from "./repositorio-de-cuentas-mostradas";
import { crearRepositorioDeFiguras, type RepositorioDeFiguras } from "./repositorio-de-figuras";
import { crearRepositorioDeMesas, type RepositorioDeMesas } from "./repositorio-de-mesas";
import {
  crearRepositorioDeOcupaciones,
  type RepositorioDeOcupaciones,
} from "./repositorio-de-ocupaciones";
import {
  crearRepositorioDeUnionesYDivisiones,
  type RepositorioDeUnionesYDivisiones,
} from "./repositorio-de-uniones-y-divisiones";

/** Los repositorios del salón, armados sobre la MISMA conexión de la transacción (la composición los suma a la `Tx` compuesta). */
export type RepositoriosDeSalon = Readonly<{
  mesas: RepositorioDeMesas;
  figuras: RepositorioDeFiguras;
  ocupaciones: RepositorioDeOcupaciones;
  unionesYDivisiones: RepositorioDeUnionesYDivisiones;
  cierresSinConsumo: RepositorioDeCierresSinConsumo;
  cuentasMostradas: RepositorioDeCuentasMostradas;
}>;

export function crearRepositoriosDeSalon(db: {
  withTables<T extends object>(): Kysely<T & SalonDb>;
}): RepositoriosDeSalon {
  const conexion = db.withTables<SalonDb>();
  return {
    mesas: crearRepositorioDeMesas(conexion),
    figuras: crearRepositorioDeFiguras(conexion),
    ocupaciones: crearRepositorioDeOcupaciones(conexion),
    unionesYDivisiones: crearRepositorioDeUnionesYDivisiones(conexion),
    cierresSinConsumo: crearRepositorioDeCierresSinConsumo(conexion),
    cuentasMostradas: crearRepositorioDeCuentasMostradas(conexion),
  };
}
