import { createHash } from "node:crypto";
import type { Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { CajaDb } from "./esquema";

/** El formato de un UUID: bytes de cada grupo (8-4-4-4-12 caracteres) y los bytes que llevan la versión (8) y la variante. */
const BYTES_POR_GRUPO = [4, 2, 2, 2, 6] as const;
const BYTE_DE_LA_VERSION = 6;
const BYTE_DE_LA_VARIANTE = 8;

/**
 * El id del Efectivo de una empresa: se DERIVA del id de la empresa (sha256, formato UUID versión 8), sin azar. Sin permiso de lectura no hay `RETURNING`,
 * así que el id se conoce de antemano; derivarlo hace que un reintento de la transacción del alta use el mismo id y que no haga falta una fuente de ids.
 */
function idDelEfectivoDeLaEmpresa(empresa: EmpresaId): string {
  const bytes = createHash("sha256").update(`medio_de_pago:efectivo:${empresa}`).digest();
  bytes[BYTE_DE_LA_VERSION] = ((bytes[BYTE_DE_LA_VERSION] ?? 0) & 0x0f) | 0x80;
  bytes[BYTE_DE_LA_VARIANTE] = ((bytes[BYTE_DE_LA_VARIANTE] ?? 0) & 0x3f) | 0x80;
  let desde = 0;
  return BYTES_POR_GRUPO.map((largo) => {
    const grupo = bytes.subarray(desde, desde + largo).toString("hex");
    desde += largo;
    return grupo;
  }).join("-");
}

/**
 * Lo que el alta de una empresa usa para que nazca con su medio «Efectivo». El rol de plataforma no puede leer `medio_de_pago`: solo insertar
 * ese medio (0161: permiso de columnas y una política que exige tipo EFECTIVO y sin nombre), igual que siembra la sucursal inicial.
 */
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
