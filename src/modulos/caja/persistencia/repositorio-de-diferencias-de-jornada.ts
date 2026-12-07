import { sql, type Kysely } from "kysely";
import { importeATexto, importeDesdeTexto, type Importe } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import {
  personaId,
  type EmpresaId,
  type PersonaId,
  type SucursalId,
} from "../../../primitivas/identificadores/marca";
import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import type { CajaDb } from "./esquema";

export type DiferenciaDeJornadaNueva = Readonly<{
  empresa: EmpresaId;
  sucursalId: SucursalId;
  jornadaCorregida: FechaCivil;
  sesionCorregidaId: string;
  medioDePagoId: string;
  cuentaDeCobroId: string | null;
  importe: Importe;
  motivo: string;
  /** La fecha de la jornada en la que entra (DEC-CAJ-116); la base la recalcula y la rechaza si no es la que corresponde. */
  fechaDeRegistro: FechaCivil;
  registradoEn: Date;
  registradoPor: PersonaId;
  claveDeIdempotencia: string;
  huella: string;
}>;

/** Lo mínimo de una diferencia hecha con una clave: su id y su contenido (la huella). */
export type DiferenciaPorClave = Readonly<{ id: string; huella: string }>;

export type DiferenciaDeJornadaGuardada = Readonly<{
  id: string;
  jornadaCorregida: FechaCivil;
  sesionCorregidaId: string;
  medioDePagoId: string;
  cuentaDeCobroId: string | null;
  importe: Importe;
  motivo: string;
  fechaDeRegistro: FechaCivil;
  registradoEn: Date;
  registradoPor: PersonaId;
}>;

/** Una diferencia vista desde la jornada que CORRIGE (el informe de esa jornada cerrada): lo guardado más la caja de la sesión corregida. */
export type DiferenciaPosterior = DiferenciaDeJornadaGuardada & Readonly<{ cajaNombre: string }>;

/**
 * Persistencia de la «diferencia de jornada cerrada» (0152, DEC-CAJ-115): registro NUEVO, solo inserción (disparadores de la base, también para el dueño). No toca ninguna fila de
 * caja: ni movimientos, ni arqueos, ni la foto congelada de la jornada corregida. La clave única arbitra dos pedidos iguales a la vez.
 */
export interface RepositorioDeDiferenciasDeJornada {
  /** La diferencia hecha con esa clave de idempotencia, si hay. */
  obtenerPorClave(empresa: EmpresaId, clave: string): Promise<DiferenciaPorClave | null>;
  /** Alta; devuelve el id que genera la base. La base repite todas las reglas (jornada cerrada, sesión de esa jornada, par medio-cuenta, fecha de entrada). */
  insertar(nueva: DiferenciaDeJornadaNueva): Promise<string>;
  /**
   * Las diferencias que ENTRAN en esa jornada (DEC-CAJ-116): las de `fecha_de_registro` entre la jornada anterior que existe (sin incluirla) y esta (incluida), de modo que cada una
   * aparece en UN solo cierre aunque la sucursal no opere un día. Solo lectura, con la empresa y la sucursal en el filtro.
   */
  queEntranEn(
    empresa: EmpresaId,
    sucursal: SucursalId,
    fecha: FechaCivil,
  ): Promise<DiferenciaDeJornadaGuardada[]>;
  /**
   * Las diferencias que CORRIGEN esa jornada (`jornada_corregida = fecha`), no las que entran en su cierre: una que entró en la jornada de mañana se ve ya en el informe de la original
   * (DEC-CAJ-116). Por `(registrado_en, id)`. Solo lectura, con la empresa y la sucursal en el filtro; no suma a nada.
   */
  diferenciasDeUnaJornada(
    empresa: EmpresaId,
    sucursal: SucursalId,
    fecha: FechaCivil,
  ): Promise<DiferenciaPosterior[]>;
}

export function crearRepositorioDeDiferenciasDeJornada(
  db: Kysely<CajaDb>,
): RepositorioDeDiferenciasDeJornada {
  return {
    async obtenerPorClave(empresa, clave) {
      const fila = await db
        .selectFrom("diferencia_de_jornada_cerrada")
        .select(["id", "huella"])
        .where("empresa_id", "=", empresa)
        .where("clave", "=", clave)
        .executeTakeFirst();
      return fila === undefined ? null : { id: fila.id, huella: fila.huella };
    },

    async insertar(nueva) {
      const fila = await db
        .insertInto("diferencia_de_jornada_cerrada")
        .values({
          empresa_id: nueva.empresa,
          sucursal_id: nueva.sucursalId,
          jornada_corregida: nueva.jornadaCorregida,
          sesion_corregida_id: nueva.sesionCorregidaId,
          medio_de_pago_id: nueva.medioDePagoId,
          cuenta_de_cobro_id: nueva.cuentaDeCobroId,
          importe: importeATexto(nueva.importe),
          motivo: nueva.motivo,
          fecha_de_registro: nueva.fechaDeRegistro,
          registrado_por: nueva.registradoPor,
          registrado_en: nueva.registradoEn,
          clave: nueva.claveDeIdempotencia,
          huella: nueva.huella,
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      return fila.id;
    },

    async queEntranEn(empresa, sucursal, fecha) {
      const filas = await db
        .selectFrom("diferencia_de_jornada_cerrada as d")
        .select([
          "d.id as id",
          sql<string>`d.jornada_corregida::text`.as("jornada_corregida"),
          "d.sesion_corregida_id as sesion_corregida_id",
          "d.medio_de_pago_id as medio_de_pago_id",
          "d.cuenta_de_cobro_id as cuenta_de_cobro_id",
          sql<string>`d.importe::text`.as("importe"),
          "d.motivo as motivo",
          sql<string>`d.fecha_de_registro::text`.as("fecha_de_registro"),
          "d.registrado_en as registrado_en",
          "d.registrado_por as registrado_por",
        ])
        .where("d.empresa_id", "=", empresa)
        .where("d.sucursal_id", "=", sucursal)
        .where(sql<boolean>`d.fecha_de_registro <= ${fecha}::date`)
        .where(
          sql<boolean>`d.fecha_de_registro > coalesce((
            select max(j.fecha_negocio) from jornada_de_sucursal j
             where j.empresa_id = ${empresa} and j.sucursal_id = ${sucursal} and j.fecha_negocio < ${fecha}::date
          ), date '0001-01-01')`,
        )
        .orderBy("d.registrado_en")
        .orderBy("d.id")
        .execute();
      return filas.map((f) => ({
        id: f.id,
        jornadaCorregida: f.jornada_corregida as FechaCivil,
        sesionCorregidaId: f.sesion_corregida_id,
        medioDePagoId: f.medio_de_pago_id,
        cuentaDeCobroId: f.cuenta_de_cobro_id,
        importe: importeDesdeTexto(ARS, f.importe),
        motivo: f.motivo,
        fechaDeRegistro: f.fecha_de_registro as FechaCivil,
        registradoEn: f.registrado_en,
        registradoPor: personaId(f.registrado_por),
      }));
    },

    async diferenciasDeUnaJornada(empresa, sucursal, fecha) {
      const filas = await db
        .selectFrom("diferencia_de_jornada_cerrada as d")
        .innerJoin("sesion_caja as s", (unir) =>
          unir
            .onRef("s.id", "=", "d.sesion_corregida_id")
            .onRef("s.empresa_id", "=", "d.empresa_id"),
        )
        .innerJoin("caja as c", (unir) =>
          unir.onRef("c.id", "=", "s.caja_id").onRef("c.empresa_id", "=", "s.empresa_id"),
        )
        .select([
          "d.id as id",
          sql<string>`d.jornada_corregida::text`.as("jornada_corregida"),
          "d.sesion_corregida_id as sesion_corregida_id",
          "c.nombre as caja_nombre",
          "d.medio_de_pago_id as medio_de_pago_id",
          "d.cuenta_de_cobro_id as cuenta_de_cobro_id",
          sql<string>`d.importe::text`.as("importe"),
          "d.motivo as motivo",
          sql<string>`d.fecha_de_registro::text`.as("fecha_de_registro"),
          "d.registrado_en as registrado_en",
          "d.registrado_por as registrado_por",
        ])
        .where("d.empresa_id", "=", empresa)
        .where("d.sucursal_id", "=", sucursal)
        .where(sql<boolean>`d.jornada_corregida = ${fecha}::date`)
        .orderBy("d.registrado_en")
        .orderBy("d.id")
        .execute();
      return filas.map((f) => ({
        id: f.id,
        jornadaCorregida: f.jornada_corregida as FechaCivil,
        sesionCorregidaId: f.sesion_corregida_id,
        cajaNombre: f.caja_nombre,
        medioDePagoId: f.medio_de_pago_id,
        cuentaDeCobroId: f.cuenta_de_cobro_id,
        importe: importeDesdeTexto(ARS, f.importe),
        motivo: f.motivo,
        fechaDeRegistro: f.fecha_de_registro as FechaCivil,
        registradoEn: f.registrado_en,
        registradoPor: personaId(f.registrado_por),
      }));
    },
  };
}
