import { sql, type Generated, type Kysely } from "kysely";
import { fechaCivilDesdeTexto } from "../../../primitivas/tiempo/fecha-civil";
import {
  MONEDA_DEL_TOPE,
  type VersionConNorma,
  type VersionDelTope,
  type VersionParaInsertar,
} from "../dominio/tope-de-consumidor-final";

/**
 * El tope de consumidor final sin identificar (migración 0153, PR-VFCP-TOPE-CF): una tabla GLOBAL de plataforma, de solo inserción. La aplicación solo LEE cinco
 * columnas (no la norma, ni quién ni cuándo); la plataforma lee todo e inserta, y solo un ADMIN (la política de la base lo exige además del guard).
 * `importe_en_centavos` es `bigint`: `pg` lo devuelve como TEXTO y acá se convierte a `bigint` (nunca pasa por `number`). La vigencia es una `date`: se lee con `to_char`
 * para no correrla un día por la zona horaria.
 */
export type TopesDb = {
  tope_de_consumidor_final: {
    id: Generated<string>;
    numero: number;
    importe_en_centavos: string;
    moneda: string;
    vigente_desde: string;
    norma: string;
    cargado_por: string | null;
    cargado_en: Generated<Date>;
    motivo: string | null;
    anula_a: number | null;
  };
};

/** Lo que lee quien emite una factura: las versiones del tope, sin importar su orden (el dominio elige la que rige). */
export interface LecturaDelTope {
  versiones(): Promise<readonly VersionDelTope[]>;
}

/** Lo que usa la plataforma: leer las versiones con su norma y agregar una (nunca editar ni borrar). */
export interface RepositorioDelTope {
  versiones(): Promise<readonly VersionConNorma[]>;
  /** Inserta la fila. El actor es el de la sesión de plataforma (lo pone la base con `app_actor_plataforma()`). Un choque de número sale tal cual como `Unicidad`. */
  insertar(version: VersionParaInsertar, motivo: string): Promise<void>;
}

type Fila = Readonly<{
  numero: number;
  importe_en_centavos: string;
  moneda: string;
  vigente_desde: string;
  anula_a: number | null;
}>;

const COLUMNAS_QUE_LEE_LA_APLICACION = [
  "numero",
  "importe_en_centavos",
  "moneda",
  sql<string>`to_char(vigente_desde, 'YYYY-MM-DD')`.as("vigente_desde"),
  "anula_a",
] as const;

function aVersion(fila: Fila): VersionDelTope {
  const vigenteDesde = fechaCivilDesdeTexto(fila.vigente_desde);
  // La base impone la moneda y la fecha: una fila que no las cumple es una base rota, no un caso de negocio.
  if (!vigenteDesde.ok || fila.moneda !== MONEDA_DEL_TOPE) {
    throw new RangeError("tope de consumidor final guardado inválido");
  }
  return {
    numero: fila.numero,
    importeEnCentavos: BigInt(fila.importe_en_centavos),
    moneda: MONEDA_DEL_TOPE,
    vigenteDesde: vigenteDesde.valor,
    anulaA: fila.anula_a,
  };
}

/** La lectura de la aplicación (rol `pedernal_app`, con un contexto firmado). */
export function crearLecturaDelTope(db: Kysely<TopesDb>): LecturaDelTope {
  return {
    async versiones() {
      const filas = await db
        .selectFrom("tope_de_consumidor_final")
        .select(COLUMNAS_QUE_LEE_LA_APLICACION)
        .orderBy("numero", "asc")
        .execute();
      return filas.map(aVersion);
    },
  };
}

/** El repositorio de la plataforma (rol `pedernal_plataforma`, solo ADMIN). */
export function crearRepositorioDelTope(db: Kysely<TopesDb>): RepositorioDelTope {
  return {
    async versiones() {
      const filas = await db
        .selectFrom("tope_de_consumidor_final")
        .select([...COLUMNAS_QUE_LEE_LA_APLICACION, "norma"])
        .orderBy("numero", "asc")
        .execute();
      return filas.map((fila) => ({ ...aVersion(fila), norma: fila.norma }));
    },

    async insertar(version, motivo) {
      await db
        .insertInto("tope_de_consumidor_final")
        .values({
          numero: version.numero,
          importe_en_centavos: version.importeEnCentavos.toString(),
          moneda: version.moneda,
          vigente_desde: version.vigenteDesde,
          norma: version.norma,
          cargado_por: sql<string>`(select app_actor_plataforma())`,
          motivo,
          anula_a: version.anulaA,
        })
        .execute();
    },
  };
}
