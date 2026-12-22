import { sql, type Kysely, type Selectable } from "kysely";
import { importeATexto, importeDesdeTexto, type Importe } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import {
  sucursalId,
  type EmpresaId,
  type PersonaId,
  type SucursalId,
} from "../../../primitivas/identificadores/marca";
import { esUuid } from "../dominio/identificadores";
import type { ClaseDeCajaFuerte } from "../estados";
import type { CajaDb } from "./esquema";

export type CajaFuerte = Readonly<{ id: string; sucursalId: SucursalId; nombre: string }>;

export type CajaFuerteConSaldo = CajaFuerte &
  Readonly<{
    saldo: Importe;
    /** `false`: todavía no tiene saldo inicial; no admite traspasos ni conteos. */
    arrancada: boolean;
  }>;

export type MovimientoDeCajaFuerte = Readonly<{
  id: string;
  cajaFuerteId: string;
  sucursalId: SucursalId;
  clase: ClaseDeCajaFuerte;
  /** Con signo: entra > 0, sale < 0. */
  importe: Importe;
  movimientoCajaId: string | null;
  sesionId: string | null;
  clave: string;
  huella: string;
}>;

export type MovimientoDeCajaFuerteNuevo = Readonly<{
  empresa: EmpresaId;
  sucursalId: SucursalId;
  cajaFuerteId: string;
  clase: ClaseDeCajaFuerte;
  importe: Importe;
  /** Solo en `CONTEO`: lo que se contó. */
  contado: Importe | null;
  /** `null` solo en un `CONTEO` sin diferencia y sin motivo escrito. */
  motivo: string | null;
  sesionId: string | null;
  movimientoCajaId: string | null;
  anulaA: string | null;
  clave: string;
  huella: string;
  registradoPor: PersonaId;
  registradoEn: Date;
}>;

/**
 * Persistencia de la caja fuerte (0220). Solo inserción. El saldo es la suma exacta (`numeric`) de sus movimientos. Todo corre en la transacción SERIALIZABLE del caso de uso: dos movimientos a la vez sobre la misma
 * fuerte leen su saldo y escriben, así que la base aborta uno y se repite entero (el disparador de 0220 además los pone en fila y vuelve a mirar el saldo).
 */
export interface RepositorioDeCajasFuertes {
  /** `null` si no existe o es de otra empresa. */
  obtener(empresa: EmpresaId, id: string): Promise<CajaFuerte | null>;
  obtenerPorNombre(
    empresa: EmpresaId,
    sucursal: SucursalId,
    nombre: string,
  ): Promise<CajaFuerte | null>;
  /** Alta. Un nombre repetido sale como error de unicidad (`caja_fuerte_nombre_uk`). */
  crear(empresa: EmpresaId, sucursal: SucursalId, nombre: string): Promise<CajaFuerte>;
  /** Las de la sucursal, con su saldo, ordenadas por nombre e id. */
  listarDeLaSucursal(empresa: EmpresaId, sucursal: SucursalId): Promise<CajaFuerteConSaldo[]>;
  saldo(
    empresa: EmpresaId,
    cajaFuerteId: string,
  ): Promise<Readonly<{ saldo: Importe; arrancada: boolean }>>;
  movimiento(empresa: EmpresaId, id: string): Promise<MovimientoDeCajaFuerte | null>;
  movimientoPorClave(empresa: EmpresaId, clave: string): Promise<MovimientoDeCajaFuerte | null>;
  /** `true` si ese movimiento ya tiene su anulación. */
  anulado(empresa: EmpresaId, movimientoId: string): Promise<boolean>;
  insertar(nuevo: MovimientoDeCajaFuerteNuevo): Promise<string>;
}

function aCajaFuerte(fila: Selectable<CajaDb["caja_fuerte"]>): CajaFuerte {
  return { id: fila.id, sucursalId: sucursalId(fila.sucursal_id), nombre: fila.nombre };
}

function aMovimiento(f: Selectable<CajaDb["movimiento_de_caja_fuerte"]>): MovimientoDeCajaFuerte {
  return {
    id: f.id,
    cajaFuerteId: f.caja_fuerte_id,
    sucursalId: sucursalId(f.sucursal_id),
    clase: f.clase,
    importe: importeDesdeTexto(ARS, f.importe),
    movimientoCajaId: f.movimiento_caja_id,
    sesionId: f.sesion_id,
    clave: f.clave,
    huella: f.huella,
  };
}

export function crearRepositorioDeCajasFuertes(db: Kysely<CajaDb>): RepositorioDeCajasFuertes {
  const leerMovimiento = async (empresa: EmpresaId, columna: "id" | "clave", valor: string) => {
    const fila = await db
      .selectFrom("movimiento_de_caja_fuerte")
      .selectAll()
      .where("empresa_id", "=", empresa)
      .where(columna, "=", valor)
      .executeTakeFirst();
    return fila === undefined ? null : aMovimiento(fila);
  };
  return {
    async obtener(empresa, id) {
      // Un texto que no es un UUID no puede ser el id de ninguna fuerte: la base lo rechazaría con un error de formato.
      if (!esUuid(id)) return null;
      const fila = await db
        .selectFrom("caja_fuerte")
        .selectAll()
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .executeTakeFirst();
      return fila === undefined ? null : aCajaFuerte(fila);
    },

    async obtenerPorNombre(empresa, sucursal, nombre) {
      const fila = await db
        .selectFrom("caja_fuerte")
        .selectAll()
        .where("empresa_id", "=", empresa)
        .where("sucursal_id", "=", sucursal)
        .where(sql<boolean>`lower(nombre) = lower(${nombre})`)
        .executeTakeFirst();
      return fila === undefined ? null : aCajaFuerte(fila);
    },

    async crear(empresa, sucursal, nombre) {
      const fila = await db
        .insertInto("caja_fuerte")
        .values({ empresa_id: empresa, sucursal_id: sucursal, nombre })
        .returningAll()
        .executeTakeFirstOrThrow();
      return aCajaFuerte(fila);
    },

    async listarDeLaSucursal(empresa, sucursal) {
      const filas = await db
        .selectFrom("caja_fuerte as f")
        .leftJoin("movimiento_de_caja_fuerte as m", (j) =>
          j.onRef("m.caja_fuerte_id", "=", "f.id").onRef("m.empresa_id", "=", "f.empresa_id"),
        )
        .select([
          "f.id",
          "f.nombre",
          "f.sucursal_id",
          sql<string>`coalesce(sum(m.importe), 0)::numeric(18,2)::text`.as("saldo"),
          sql<boolean>`count(m.id) > 0`.as("arrancada"),
        ])
        .where("f.empresa_id", "=", empresa)
        .where("f.sucursal_id", "=", sucursal)
        .groupBy(["f.empresa_id", "f.id"])
        .orderBy("f.nombre")
        .orderBy("f.id")
        .execute();
      return filas.map((f) => ({
        id: f.id,
        sucursalId: sucursalId(f.sucursal_id),
        nombre: f.nombre,
        saldo: importeDesdeTexto(ARS, f.saldo),
        arrancada: f.arrancada,
      }));
    },

    async saldo(empresa, cajaFuerteId) {
      const fila = await db
        .selectFrom("movimiento_de_caja_fuerte")
        .select([
          sql<string>`coalesce(sum(importe), 0)::numeric(18,2)::text`.as("saldo"),
          sql<boolean>`count(*) > 0`.as("arrancada"),
        ])
        .where("empresa_id", "=", empresa)
        .where("caja_fuerte_id", "=", cajaFuerteId)
        .executeTakeFirstOrThrow();
      // El primer movimiento de una fuerte es siempre su saldo inicial (lo exige la base): tener movimientos es estar arrancada.
      return { saldo: importeDesdeTexto(ARS, fila.saldo), arrancada: fila.arrancada };
    },

    async movimiento(empresa, id) {
      return esUuid(id) ? leerMovimiento(empresa, "id", id) : null;
    },

    movimientoPorClave: (empresa, clave) => leerMovimiento(empresa, "clave", clave),

    async anulado(empresa, movimientoId) {
      const fila = await db
        .selectFrom("movimiento_de_caja_fuerte")
        .select("id")
        .where("empresa_id", "=", empresa)
        .where("anula_a", "=", movimientoId)
        .executeTakeFirst();
      return fila !== undefined;
    },

    async insertar(nuevo) {
      const fila = await db
        .insertInto("movimiento_de_caja_fuerte")
        .values({
          empresa_id: nuevo.empresa,
          sucursal_id: nuevo.sucursalId,
          caja_fuerte_id: nuevo.cajaFuerteId,
          clase: nuevo.clase,
          importe: importeATexto(nuevo.importe),
          contado: nuevo.contado === null ? null : importeATexto(nuevo.contado),
          motivo: nuevo.motivo,
          sesion_id: nuevo.sesionId,
          movimiento_caja_id: nuevo.movimientoCajaId,
          anula_a: nuevo.anulaA,
          clave: nuevo.clave,
          huella: nuevo.huella,
          registrado_por: nuevo.registradoPor,
          registrado_en: nuevo.registradoEn,
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      return fila.id;
    },
  };
}
