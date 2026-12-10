import { createHash } from "node:crypto";
import type { Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { CajaDb } from "./esquema";

/**
 * Lo que el alta de una empresa usa para que nazca con su medio «Efectivo». El rol de plataforma no puede leer `medio_de_pago`: solo insertar
 * ese medio (0161: permiso de columnas y una política que exige tipo EFECTIVO y sin nombre), igual que siembra la sucursal inicial.
 */
/**
 * El id del Efectivo de una empresa: se DERIVA del id de la empresa (sha256, formato UUID versión 8), sin azar. Sin permiso de lectura no hay `RETURNING`,
 * así que el id se conoce de antemano; derivarlo hace que un reintento de la transacción del alta use el mismo id y que no haga falta una fuente de ids.
 */
function idDelEfectivoDeLaEmpresa(empresa: EmpresaId): string {
  const bytes = createHash("sha256").update(`medio_de_pago:efectivo:${empresa}`).digest();
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x80;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = bytes.subarray(0, 16).toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

export interface SiembraDeEfectivo {
  /**
   * Inserta el Efectivo de la empresa y devuelve su id (derivado de la empresa, sin azar: sin `RETURNING` no se lee la fila). Un segundo Efectivo de la misma empresa lo
   * rechaza la base (`medio_de_pago_efectivo_uk`, 23505): el alta nueva no lo tiene, y un error acá corta la transacción entera.
   */
  sembrar(empresa: EmpresaId): Promise<string>;
}

export function crearSiembraDeEfectivo(db: Kysely<CajaDb>): SiembraDeEfectivo {
  return {
    async sembrar(empresa) {
      const id = idDelEfectivoDeLaEmpresa(empresa);
      await db
        .insertInto("medio_de_pago")
        .values({ id, empresa_id: empresa, tipo: "EFECTIVO", nombre: null })
        .execute();
      return id;
    },
  };
}
