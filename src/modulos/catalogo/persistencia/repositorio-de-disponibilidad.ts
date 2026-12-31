import type { Kysely } from "kysely";
import type { EmpresaId, PersonaId, SucursalId } from "../../../primitivas/identificadores/marca";
import type { Disponibilidad } from "../dominio/carta-publica";
import type { CatalogoDb } from "./esquema";
import { aDisponibilidad } from "./filas-de-carta";
import { FORMA_DE_UUID } from "./filas";

const esUuid = (texto: string): boolean => FORMA_DE_UUID.test(texto);

/** Una fila oculta con el nombre del producto. */
export type ProductoOculto = Readonly<{ nombre: string; disponibilidad: Disponibilidad }>;

export type FijarDisponibilidad = Readonly<{
  productoId: string;
  /** `null` = toda la empresa. */
  sucursalId: SucursalId | null;
  oculto: boolean;
  actualizadoPor: PersonaId | null;
  /** El instante lo pone quien llama (el reloj de la composición), no `now()` de la base. */
  actualizadoEn: Date;
}>;

export type FijarFueraDeCarta = Readonly<{
  productoId: string;
  /** El local. `null` (toda la empresa) lo soporta la base pero ningún caso de uso lo pide hoy. */
  sucursalId: SucursalId | null;
  /** El ESTADO que se quiere: `true` = «hoy no ofrecemos esto» (sale de la carta pública y del QR). */
  fuera: boolean;
  actualizadoPor: PersonaId | null;
  /** El instante lo pone quien llama (el reloj de la composición), no `now()` de la base. */
  actualizadoEn: Date;
}>;

/**
 * El botón «Ocultar» (carta real §3.2b): una fila por (producto, alcance); sin fila = visible. Todo filtra por empresa y corre en la transacción de quien
 * llama (que es quien autoriza, mira la existencia de stock y audita). La regla de lectura («oculto en el local S si la empresa o S lo ocultan») vive una
 * vez, en `ocultoPor` del dominio: acá solo se leen las filas que la alimentan.
 */
export interface RepositorioDeDisponibilidad {
  /** La fila de ese alcance (`sucursal` nula = la de la empresa), o `null` si nunca se tocó. */
  obtener(
    empresa: EmpresaId,
    productoId: string,
    sucursal: string | null,
  ): Promise<Disponibilidad | null>;
  /** Como `obtener`, tomando la fila (`FOR UPDATE`). Si no existe no hay nada que tomar: la carrera con otro alta la resuelve `fijar`. */
  bloquear(
    empresa: EmpresaId,
    productoId: string,
    sucursal: string | null,
  ): Promise<Disponibilidad | null>;
  /** Todas las filas del producto (empresa y locales): para la pantalla de «Oculto» y su historia. */
  delProducto(empresa: EmpresaId, productoId: string): Promise<readonly Disponibilidad[]>;
  /** Solo las que cuentan en el local: la de la empresa y la de ese local (nunca las de otros). Se las pasa a `ocultoPor`. */
  queAlcanzanAlLocal(
    empresa: EmpresaId,
    productoId: string,
    sucursal: string,
  ): Promise<readonly Disponibilidad[]>;
  /**
   * Los productos hoy OCULTOS con su nombre (la pantalla de «Oculto» y de «Volver a mostrar»): con `sucursal` nula, los de toda la empresa y los de
   * todos los locales; con una sucursal, los de la empresa y los de ese local (nunca los de otros). Por nombre y alcance.
   */
  ocultas(empresa: EmpresaId, sucursal: string | null): Promise<readonly ProductoOculto[]>;
  /** Todas las filas (oculto o no) que cuentan en el local: la de la empresa y la de ese local, de TODOS los productos. Alimenta a `ocultoPor`. */
  delLocal(empresa: EmpresaId, sucursal: string): Promise<readonly Disponibilidad[]>;
  /**
   * Fija el ESTADO (no alterna) del alcance: crea la fila o pisa la que haya. Repetir lo mismo deja el mismo estado. Dos personas a la vez no pueden dejar dos
   * filas: la base tiene una única por (empresa, producto, alcance). Es `INSERT … ON CONFLICT DO NOTHING` y, si ya había fila, un `UPDATE` en la misma
   * transacción (no `DO UPDATE`: la regla de lint del repositorio prohíbe el upsert que pisa en silencio; acá pisar es lo pedido, y quien llama ya tomó el
   * producto y comparó el estado vigente).
   */
  fijar(empresa: EmpresaId, cambio: FijarDisponibilidad): Promise<Disponibilidad>;
  /**
   * Fija la marca «fuera de la carta» (0174) del alcance SIN tocar `oculto`: el alta de la fila manda `oculto = false` (la columna es obligatoria) y, si ya había fila, el cambio escribe SOLO
   * `fuera_de_vidriera`, `actualizado_por` y `actualizado_en`. Así «Ocultar» y «No ofrecer hoy» a la vez sobre la misma fila no se pisan (cada uno actualiza su columna). Mismo patrón que `fijar`.
   */
  fijarFueraDeCarta(empresa: EmpresaId, cambio: FijarFueraDeCarta): Promise<Disponibilidad>;
  /** Los productos hoy FUERA DE LA CARTA en ese local (solo la fila del local, no la de la empresa): para marcar los renglones de la sección. Por producto. */
  fueraDeLaCartaDelLocal(empresa: EmpresaId, sucursal: string): Promise<readonly Disponibilidad[]>;
}

export function crearRepositorioDeDisponibilidad(
  db: Kysely<CatalogoDb>,
): RepositorioDeDisponibilidad {
  async function leer(
    empresa: EmpresaId,
    productoId: string,
    sucursal: string | null,
    bloquear: boolean,
  ) {
    if (!esUuid(productoId) || (sucursal !== null && !esUuid(sucursal))) return null;
    let consulta = db
      .selectFrom("disponibilidad_de_producto")
      .selectAll()
      .where("empresa_id", "=", empresa)
      .where("producto_id", "=", productoId);
    consulta =
      sucursal === null
        ? consulta.where("sucursal_id", "is", null)
        : consulta.where("sucursal_id", "=", sucursal);
    if (bloquear) consulta = consulta.forUpdate();
    const fila = await consulta.executeTakeFirst();
    return fila === undefined ? null : aDisponibilidad(fila);
  }
  return {
    obtener: (empresa, productoId, sucursal) => leer(empresa, productoId, sucursal, false),
    bloquear: (empresa, productoId, sucursal) => leer(empresa, productoId, sucursal, true),
    async delProducto(empresa, productoId) {
      if (!esUuid(productoId)) return [];
      const filas = await db
        .selectFrom("disponibilidad_de_producto")
        .selectAll()
        .where("empresa_id", "=", empresa)
        .where("producto_id", "=", productoId)
        .orderBy("sucursal_id", "asc")
        .execute();
      return filas.map(aDisponibilidad);
    },
    async queAlcanzanAlLocal(empresa, productoId, sucursal) {
      if (!esUuid(productoId) || !esUuid(sucursal)) return [];
      const filas = await db
        .selectFrom("disponibilidad_de_producto")
        .selectAll()
        .where("empresa_id", "=", empresa)
        .where("producto_id", "=", productoId)
        .where((eb) => eb.or([eb("sucursal_id", "is", null), eb("sucursal_id", "=", sucursal)]))
        .orderBy("sucursal_id", "asc")
        .execute();
      return filas.map(aDisponibilidad);
    },
    async ocultas(empresa, sucursal) {
      if (sucursal !== null && !esUuid(sucursal)) return [];
      let consulta = db
        .selectFrom("disponibilidad_de_producto as d")
        .innerJoin("producto as p", (j) =>
          j.onRef("p.id", "=", "d.producto_id").onRef("p.empresa_id", "=", "d.empresa_id"),
        )
        .selectAll("d")
        .select("p.nombre")
        .where("d.empresa_id", "=", empresa)
        .where("d.oculto", "=", true);
      if (sucursal !== null)
        consulta = consulta.where((eb) =>
          eb.or([eb("d.sucursal_id", "is", null), eb("d.sucursal_id", "=", sucursal)]),
        );
      const filas = await consulta
        .orderBy("p.nombre_clave")
        .orderBy("d.producto_id")
        .orderBy("d.sucursal_id")
        .execute();
      return filas.map((f) => ({ nombre: f.nombre, disponibilidad: aDisponibilidad(f) }));
    },
    async delLocal(empresa, sucursal) {
      if (!esUuid(sucursal)) return [];
      const filas = await db
        .selectFrom("disponibilidad_de_producto")
        .selectAll()
        .where("empresa_id", "=", empresa)
        .where((eb) => eb.or([eb("sucursal_id", "is", null), eb("sucursal_id", "=", sucursal)]))
        .execute();
      return filas.map(aDisponibilidad);
    },
    async fijar(empresa, cambio) {
      const valores = {
        oculto: cambio.oculto,
        actualizado_por: cambio.actualizadoPor,
        actualizado_en: cambio.actualizadoEn,
      };
      const insertada = await db
        .insertInto("disponibilidad_de_producto")
        .values({
          empresa_id: empresa,
          producto_id: cambio.productoId,
          sucursal_id: cambio.sucursalId,
          ...valores,
        })
        .onConflict((oc) => oc.doNothing())
        .returningAll()
        .executeTakeFirst();
      if (insertada !== undefined) return aDisponibilidad(insertada);
      let cambiar = db
        .updateTable("disponibilidad_de_producto")
        .set(valores)
        .where("empresa_id", "=", empresa)
        .where("producto_id", "=", cambio.productoId);
      cambiar =
        cambio.sucursalId === null
          ? cambiar.where("sucursal_id", "is", null)
          : cambiar.where("sucursal_id", "=", cambio.sucursalId);
      return aDisponibilidad(await cambiar.returningAll().executeTakeFirstOrThrow());
    },
    async fijarFueraDeCarta(empresa, cambio) {
      const valores = {
        fuera_de_vidriera: cambio.fuera,
        actualizado_por: cambio.actualizadoPor,
        actualizado_en: cambio.actualizadoEn,
      };
      const insertada = await db
        .insertInto("disponibilidad_de_producto")
        .values({
          empresa_id: empresa,
          producto_id: cambio.productoId,
          sucursal_id: cambio.sucursalId,
          oculto: false,
          ...valores,
        })
        .onConflict((oc) => oc.doNothing())
        .returningAll()
        .executeTakeFirst();
      if (insertada !== undefined) return aDisponibilidad(insertada);
      let cambiar = db
        .updateTable("disponibilidad_de_producto")
        .set(valores)
        .where("empresa_id", "=", empresa)
        .where("producto_id", "=", cambio.productoId);
      cambiar =
        cambio.sucursalId === null
          ? cambiar.where("sucursal_id", "is", null)
          : cambiar.where("sucursal_id", "=", cambio.sucursalId);
      return aDisponibilidad(await cambiar.returningAll().executeTakeFirstOrThrow());
    },
    async fueraDeLaCartaDelLocal(empresa, sucursal) {
      if (!esUuid(sucursal)) return [];
      const filas = await db
        .selectFrom("disponibilidad_de_producto")
        .selectAll()
        .where("empresa_id", "=", empresa)
        .where("sucursal_id", "=", sucursal)
        .where("fuera_de_vidriera", "=", true)
        .orderBy("producto_id")
        .execute();
      return filas.map(aDisponibilidad);
    },
  };
}
