import { randomUUID } from "node:crypto";
import type { Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { CajaDb } from "./esquema";

/**
 * Lo que el alta de una empresa usa para que nazca con su medio «Efectivo». El rol de plataforma no puede leer `medio_de_pago`: solo insertar
 * ese medio (0161: permiso de columnas y una política que exige tipo EFECTIVO y sin nombre), igual que siembra la sucursal inicial.
 */
export interface SiembraDeEfectivo {
  /**
   * Inserta el Efectivo de la empresa y devuelve su id (generado acá: sin `RETURNING` no se lee la fila). Un segundo Efectivo de la misma empresa lo
   * rechaza la base (`medio_de_pago_efectivo_uk`, 23505): el alta nueva no lo tiene, y un error acá corta la transacción entera.
   */
  sembrar(empresa: EmpresaId): Promise<string>;
}

export function crearSiembraDeEfectivo(db: Kysely<CajaDb>): SiembraDeEfectivo {
  return {
    async sembrar(empresa) {
      const id = randomUUID();
      await db
        .insertInto("medio_de_pago")
        .values({ id, empresa_id: empresa, tipo: "EFECTIVO", nombre: null })
        .execute();
      return id;
    },
  };
}
