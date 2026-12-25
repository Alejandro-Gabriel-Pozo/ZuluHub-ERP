import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok } from "../../../primitivas/resultado/resultado";
import type { Tarifa } from "../persistencia/repositorio-de-tarifas";
import type { GrupoDeTarifas, R } from "./comun";
import type { TxDeTarifas } from "./contrato";

/** Cómo se ve, en una de las tarifas del grupo, lo que se pide sobre la tarifa editada. */
export type Espejo = Readonly<{
  tarifa: Tarifa;
  periodo: (periodoId: string) => string;
  /** `undefined`: esa sucursal no tiene ese tipo de la empresa y el precio no va. `null` (cualquier tipo) sigue siendo `null`. */
  categoria: (categoriaId: string | null) => string | null | undefined;
}>;

const igual: Omit<Espejo, "tarifa"> = { periodo: (id) => id, categoria: (id) => id };

/**
 * Los espejos del grupo (el primero, la tarifa editada). Sin vincular hay uno solo y no se lee nada: lo válido lo sigue decidiendo la base. Vinculada, el período se reconoce por sus noches y
 * el tipo de habitación por el tipo de la empresa, con las asignaciones tomadas `FOR SHARE`; un tipo sin asignar no admite precio (`TIPOS_SIN_ASIGNAR`, como al vincular).
 */
export async function espejosDelGrupo(
  tx: TxDeTarifas,
  contexto: ContextoOperativo,
  grupo: GrupoDeTarifas,
  pedidos: readonly Readonly<{ periodoId: string; categoriaId: string | null }>[],
): Promise<R<readonly Espejo[]>> {
  const { empresaId } = contexto;
  const { tarifa, miembros } = grupo;
  const propio: Espejo = { tarifa, ...igual };
  if (tarifa.compartidaId === null) return ok([propio]);

  const nochesDe = new Map<string, string>();
  for (const { periodoId } of pedidos) {
    const periodo = await tx.tarifas.periodoPorId(empresaId, periodoId);
    if (periodo === null || periodo.tarifaId !== tarifa.id) return err("PERIODO_NO_ENCONTRADO");
    if (!periodo.vigente) return err("PERIODO_DADO_DE_BAJA");
    nochesDe.set(periodoId, `${periodo.desde}|${periodo.hasta}`);
  }
  const asignaciones = await tx.tiposPorSucursal.bloquearAsignaciones(
    empresaId,
    miembros.map((t) => t.sucursalId),
  );
  const tipoDe = new Map(
    asignaciones
      .filter((a) => a.sucursalId === tarifa.sucursalId)
      .map((a) => [a.categoriaId, a.tipoDeEmpresaId]),
  );
  for (const { categoriaId } of pedidos) {
    if (categoriaId === null) continue;
    const tipo = tipoDe.get(categoriaId);
    if (tipo === undefined) return err("TIPO_NO_ENCONTRADO");
    if (tipo === null) return err("TIPOS_SIN_ASIGNAR");
  }

  const espejos: Espejo[] = [propio];
  for (const otra of miembros) {
    if (otra.id === tarifa.id) continue;
    const periodos = new Map(
      (await tx.tarifas.periodosDe(empresaId, otra.id, true)).map((p) => [
        `${p.desde}|${p.hasta}`,
        p.id,
      ]),
    );
    const suyos = new Map(
      asignaciones
        .filter((a) => a.sucursalId === otra.sucursalId && a.activa)
        .map((a) => [a.tipoDeEmpresaId, a.categoriaId]),
    );
    espejos.push({
      tarifa: otra,
      periodo: (id) => {
        const suyo = periodos.get(nochesDe.get(id) ?? "");
        // La base garantiza las mismas temporadas en todas (0239).
        if (suyo === undefined) throw new Error("una vinculada no tiene la misma temporada");
        return suyo;
      },
      categoria: (id) => {
        if (id === null) return null;
        const tipo = tipoDe.get(id);
        return tipo === null || tipo === undefined ? undefined : suyos.get(tipo);
      },
    });
  }
  return ok(espejos);
}
