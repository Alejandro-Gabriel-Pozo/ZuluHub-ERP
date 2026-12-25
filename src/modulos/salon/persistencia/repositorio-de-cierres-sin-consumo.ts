import { sql, type Kysely } from "kysely";
import type { EmpresaId, PersonaId, SucursalId } from "../../../primitivas/identificadores/marca";
import { esUuid } from "../../ventas/publico";
import type { SalonDb } from "./esquema";

/** El registro de una cuenta cerrada sin consumo. El importe (texto decimal) es lo que se dejó de cobrar; la jornada la pone la base. */
export type CierreSinConsumo = Readonly<{
  sucursalId: SucursalId;
  cuentaId: string;
  importe: Readonly<{ moneda: "ARS"; monto: string }>;
  motivo: string;
  cerradaPor: PersonaId;
  cerradaEn: Date;
}>;

/** Una fila del reporte: cuántas cuentas cerró esa persona en esa jornada (`AAAA-MM-DD`). */
export type CerradasDeUnaPersonaEnUnDia = Readonly<{
  dia: string;
  personaId: string;
  cuentas: number;
}>;

/** Persistencia de las cuentas cerradas sin consumo (0249): SOLO inserción, dentro de la transacción del caso de uso y filtrando siempre por la empresa. */
export interface RepositorioDeCierresSinConsumo {
  insertar(empresa: EmpresaId, cierre: CierreSinConsumo): Promise<void>;
  /** `true` si esa cuenta ya se cerró sin consumo (repetir el pedido no escribe). */
  existe(empresa: EmpresaId, cuentaId: string): Promise<boolean>;
  /** Las cerradas de una sucursal entre dos jornadas, contadas por jornada y persona (por orden de jornada y persona). */
  porDiaYPersona(
    empresa: EmpresaId,
    sucursal: SucursalId,
    desde: string,
    hasta: string,
  ): Promise<CerradasDeUnaPersonaEnUnDia[]>;
}

export function crearRepositorioDeCierresSinConsumo(
  db: Kysely<SalonDb>,
): RepositorioDeCierresSinConsumo {
  return {
    async insertar(empresa, cierre) {
      await db
        .insertInto("cuenta_cerrada_sin_consumo")
        .values({
          empresa_id: empresa,
          sucursal_id: cierre.sucursalId,
          cuenta_id: cierre.cuentaId,
          moneda: cierre.importe.moneda,
          importe: cierre.importe.monto,
          motivo: cierre.motivo,
          cerrada_por: cierre.cerradaPor,
          cerrada_en: cierre.cerradaEn,
        })
        .execute();
    },
    async existe(empresa, cuentaId) {
      if (!esUuid(cuentaId)) return false;
      const fila = await db
        .selectFrom("cuenta_cerrada_sin_consumo")
        .select("cuenta_id")
        .where("empresa_id", "=", empresa)
        .where("cuenta_id", "=", cuentaId)
        .executeTakeFirst();
      return fila !== undefined;
    },
    async porDiaYPersona(empresa, sucursal, desde, hasta) {
      const filas = await sql<{ dia: string; persona: string; cuentas: number }>`
        select to_char(jornada, 'YYYY-MM-DD') as dia, cerrada_por as persona, count(*)::int as cuentas
          from cuenta_cerrada_sin_consumo
         where empresa_id = ${empresa} and sucursal_id = ${sucursal}
           and jornada between ${desde}::date and ${hasta}::date
         group by jornada, cerrada_por
         order by jornada, cerrada_por`.execute(db);
      return filas.rows.map((f) => ({ dia: f.dia, personaId: f.persona, cuentas: f.cuentas }));
    },
  };
}
