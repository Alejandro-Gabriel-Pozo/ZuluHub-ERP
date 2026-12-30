import type { Kysely } from "kysely";
import { sql } from "kysely";
import { importeATexto, importeDesdeTexto, type Importe } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import type { EmpresaId, PersonaId } from "../../../primitivas/identificadores/marca";
import type { CuentaDelClienteDb } from "./esquema";

export type SaldoInicialGuardado = Readonly<{
  id: string;
  parteId: string;
  sucursalId: string;
  importe: Importe;
  asientoId: string;
  clave: string;
  cargadoEn: Date;
  anulado: boolean;
  anulacionClave: string | null;
}>;

/** 0277: lo que un cliente ya debía. Todo filtra por empresa. La única parcial (un vigente por cliente) y la de la clave son el árbitro de dos cargas a la vez; nada se borra. */
export interface RepositorioDeSaldosIniciales {
  deLaClave(empresa: EmpresaId, clave: string): Promise<SaldoInicialGuardado | null>;
  vigente(empresa: EmpresaId, parteId: string): Promise<SaldoInicialGuardado | null>;
  /** El vigente de ese cliente, tomado `FOR UPDATE`: quien anula espera. */
  vigenteParaActualizar(empresa: EmpresaId, parteId: string): Promise<SaldoInicialGuardado | null>;
  deLaAnulacion(empresa: EmpresaId, clave: string): Promise<SaldoInicialGuardado | null>;
  insertar(nuevo: {
    empresa: EmpresaId;
    parteId: string;
    sucursalId: string;
    importe: Importe;
    asientoId: string;
    clave: string;
    cargadoPor: PersonaId;
    cargadoEn: Date;
  }): Promise<void>;
  anular(entrada: {
    empresa: EmpresaId;
    id: string;
    por: PersonaId;
    en: Date;
    asientoId: string;
    clave: string;
    motivo: string;
  }): Promise<void>;
}

export function crearRepositorioDeSaldosIniciales(
  db: Kysely<CuentaDelClienteDb>,
): RepositorioDeSaldosIniciales {
  const leer = (empresa: EmpresaId) =>
    db
      .selectFrom("saldo_inicial_del_cliente")
      .select([
        "id",
        "parte_id",
        "sucursal_id",
        "asiento_id",
        "clave_idempotencia",
        "cargado_en",
        "anulado_en",
        "anulacion_clave",
        sql<string>`importe::text`.as("importe"),
      ])
      .where("empresa_id", "=", empresa);
  type Fila = Awaited<ReturnType<ReturnType<typeof leer>["executeTakeFirstOrThrow"]>>;
  const aGuardado = (f: Fila | undefined): SaldoInicialGuardado | null =>
    f === undefined
      ? null
      : {
          id: f.id,
          parteId: f.parte_id,
          sucursalId: f.sucursal_id,
          importe: importeDesdeTexto(ARS, f.importe),
          asientoId: f.asiento_id,
          clave: f.clave_idempotencia,
          cargadoEn: f.cargado_en,
          anulado: f.anulado_en !== null,
          anulacionClave: f.anulacion_clave,
        };
  return {
    async deLaClave(empresa, clave) {
      return aGuardado(
        await leer(empresa).where("clave_idempotencia", "=", clave).executeTakeFirst(),
      );
    },
    async vigente(empresa, parteId) {
      return aGuardado(
        await leer(empresa)
          .where("parte_id", "=", parteId)
          .where("anulado_en", "is", null)
          .executeTakeFirst(),
      );
    },
    async vigenteParaActualizar(empresa, parteId) {
      return aGuardado(
        await leer(empresa)
          .where("parte_id", "=", parteId)
          .where("anulado_en", "is", null)
          .forUpdate()
          .executeTakeFirst(),
      );
    },
    async deLaAnulacion(empresa, clave) {
      return aGuardado(await leer(empresa).where("anulacion_clave", "=", clave).executeTakeFirst());
    },
    async insertar(n) {
      await db
        .insertInto("saldo_inicial_del_cliente")
        .values({
          empresa_id: n.empresa,
          parte_id: n.parteId,
          sucursal_id: n.sucursalId,
          importe: importeATexto(n.importe),
          asiento_id: n.asientoId,
          clave_idempotencia: n.clave,
          cargado_por: n.cargadoPor,
          cargado_en: n.cargadoEn,
        })
        .execute();
    },
    async anular(a) {
      await db
        .updateTable("saldo_inicial_del_cliente")
        .set({
          anulado_por: a.por,
          anulado_en: a.en,
          anulacion_asiento_id: a.asientoId,
          anulacion_clave: a.clave,
          motivo_de_anulacion: a.motivo,
        })
        .where("empresa_id", "=", a.empresa)
        .where("id", "=", a.id)
        .execute();
    },
  };
}
