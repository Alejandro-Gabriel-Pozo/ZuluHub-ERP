import type { Kysely } from "kysely";
import type { EmpresaId, PersonaId } from "../../../primitivas/identificadores/marca";
import type { FotoDePrecuenta } from "../dominio/precuenta";
import type { ComandasDb } from "./esquema";

type Db = Kysely<ComandasDb>;

export type Precuenta = Readonly<{
  id: string;
  sucursalId: string;
  cuentaId: string;
  numero: number;
  huella: string;
  foto: FotoDePrecuenta;
  solicitadaEn: Date;
}>;

export type AltaDePrecuenta = Readonly<{
  id: string;
  sucursalId: string;
  cuentaId: string;
  numero: number;
  total: string;
  pagado: string;
  huella: string;
  foto: FotoDePrecuenta;
  clave: string;
  solicitadaPor: PersonaId;
  solicitadaEn: Date;
}>;

/** La foto de cada impresión de la cuenta (0261): solo se agrega; no se edita ni se borra. */
export interface RepositorioDePrecuentas {
  porId(empresa: EmpresaId, id: string): Promise<Precuenta | null>;
  porClave(empresa: EmpresaId, clave: string): Promise<Precuenta | null>;
  ultimaDeCuenta(empresa: EmpresaId, cuentaId: string): Promise<Precuenta | null>;
  insertar(empresa: EmpresaId, alta: AltaDePrecuenta): Promise<void>;
}

export function crearRepositorioDePrecuentas(db: Db): RepositorioDePrecuentas {
  const leer = (empresa: EmpresaId) =>
    db
      .selectFrom("precuenta")
      .select(["id", "sucursal_id", "cuenta_id", "numero", "huella", "foto", "solicitada_en"])
      .where("empresa_id", "=", empresa);
  const aDominio = (
    f: Awaited<ReturnType<ReturnType<typeof leer>["executeTakeFirst"]>>,
  ): Precuenta | null =>
    f === undefined
      ? null
      : {
          id: f.id,
          sucursalId: f.sucursal_id,
          cuentaId: f.cuenta_id,
          numero: f.numero,
          huella: f.huella,
          foto: f.foto,
          solicitadaEn: f.solicitada_en,
        };
  return {
    async porId(empresa, id) {
      return aDominio(await leer(empresa).where("id", "=", id).executeTakeFirst());
    },
    async porClave(empresa, clave) {
      return aDominio(await leer(empresa).where("clave", "=", clave).executeTakeFirst());
    },
    async ultimaDeCuenta(empresa, cuentaId) {
      return aDominio(
        await leer(empresa)
          .where("cuenta_id", "=", cuentaId)
          .orderBy("numero", "desc")
          .limit(1)
          .executeTakeFirst(),
      );
    },
    async insertar(empresa, a) {
      await db
        .insertInto("precuenta")
        .values({
          id: a.id,
          empresa_id: empresa,
          sucursal_id: a.sucursalId,
          cuenta_id: a.cuentaId,
          numero: a.numero,
          total: a.total,
          pagado: a.pagado,
          huella: a.huella,
          foto: JSON.stringify(a.foto),
          clave: a.clave,
          solicitada_por: a.solicitadaPor,
          solicitada_en: a.solicitadaEn,
        })
        .execute();
    },
  };
}
