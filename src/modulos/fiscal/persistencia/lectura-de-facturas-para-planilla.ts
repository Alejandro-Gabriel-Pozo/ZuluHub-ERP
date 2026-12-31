import type { Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import { claseDeComprobante, type TipoDeComprobante } from "../dominio/comprobante-emitido";
import { motivoDeNoVigencia } from "../dominio/acreditacion";
import type { EstadoDeComprobanteArca } from "../dominio/estados-de-comprobante";
import { comprobanteId, esUuid } from "../dominio/identificadores";
import { tipoDeComprobanteDeLaBase } from "./ayudas-de-repositorio";
import type { LecturasDeComprobantes } from "./lecturas-de-comprobantes";
import type { FiscalDb } from "./tablas";

/** Una factura del sistema que HOY vale (la misma regla que para «facturado»), con lo que se imprime para identificarla. */
export type FacturaVigenteDelSistema = Readonly<{
  id: string;
  tipo: TipoDeComprobante;
  puntoDeVentaNumero: number;
  /** Sin número todavía si ARCA no la autorizó. */
  numero: bigint | null;
  estado: EstadoDeComprobanteArca;
}>;

/**
 * De esos comprobantes de la empresa, las FACTURAS vigentes (`motivoDeNoVigencia`): las notas, las descartadas, rechazadas, de otro ambiente o
 * acreditadas por completo no figuran, y tampoco las de otra empresa. Tres consultas, nunca una por fila. No pide permiso: quien la corre ya lo exigió.
 */
export async function facturasVigentesDeComprobantes(
  db: Kysely<FiscalDb>,
  lecturas: Pick<LecturasDeComprobantes, "paraVigencia" | "notasQueCitanA">,
  empresa: EmpresaId,
  ids: readonly string[],
): Promise<readonly FacturaVigenteDelSistema[]> {
  const validos = [...new Set(ids.filter(esUuid))].map(comprobanteId);
  if (validos.length === 0) return [];
  const comprobantes = (await lecturas.paraVigencia(empresa, validos)).filter(
    (c) => claseDeComprobante(c.tipo) === "FACTURA",
  );
  const notas = await lecturas.notasQueCitanA(
    empresa,
    comprobantes.map((c) => c.id),
  );
  const vigentes = comprobantes
    .filter((c) => motivoDeNoVigencia(c, notas.get(c.id) ?? []) === null)
    .map((c) => c.id);
  if (vigentes.length === 0) return [];
  const filas = await db
    .selectFrom("comprobante")
    .select(["id", "tipo_comprobante", "punto_de_venta_numero", "numero", "estado"])
    .where("empresa_id", "=", empresa)
    .where("id", "in", vigentes)
    .orderBy("punto_de_venta_numero")
    .orderBy("numero")
    .orderBy("id")
    .execute();
  return filas.map((f) => ({
    id: f.id,
    tipo: tipoDeComprobanteDeLaBase(f.tipo_comprobante),
    puntoDeVentaNumero: Number(f.punto_de_venta_numero),
    numero: f.numero === null ? null : BigInt(f.numero),
    estado: f.estado as EstadoDeComprobanteArca,
  }));
}
