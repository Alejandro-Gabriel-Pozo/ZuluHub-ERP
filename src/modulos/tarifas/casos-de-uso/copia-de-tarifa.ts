import type { ContextoOperativo } from "../../../contexto/contexto";
import { ok } from "../../../primitivas/resultado/resultado";
import type { EmpresaId, PersonaId } from "../../../primitivas/identificadores/marca";
import type {
  Concepto,
  Periodo,
  ReglaCargada,
  Tarifa,
  ValorCargado,
} from "../persistencia/repositorio-de-tarifas";
import { exigirLaSucursal, type R } from "./comun";
import type { AsignacionDeTipo, TxDeTarifas } from "./contrato";

/** Lo que se copia al vincular: solo lo vigente (ni temporadas dadas de baja, ni precios o reglas retirados). */
export type Contenido = Readonly<{
  conceptos: readonly Concepto[];
  periodos: readonly Periodo[];
  valores: readonly ValorCargado[];
  reglas: readonly ReglaCargada[];
}>;

export async function leerContenido(
  tx: TxDeTarifas,
  empresa: EmpresaId,
  tarifa: Tarifa,
): Promise<Contenido> {
  const conceptos = await tx.tarifas.conceptosVigentes(empresa, tarifa.id);
  const periodos = await tx.tarifas.periodosDe(empresa, tarifa.id, true);
  const valores = (await tx.tarifas.valoresVigentes(empresa, tarifa.id)).filter(
    (v) => v.importe !== null,
  );
  const reglas = (await tx.tarifas.reglasVigentes(empresa, tarifa.id)).filter(
    (r) => r.tipo !== null,
  );
  return { conceptos, periodos, valores, reglas };
}

/** Los tipos de habitación del origen que tienen precio o regla y no están asignados a un tipo de la empresa. */
export function tiposSinAsignar(
  contenido: Contenido,
  asignaciones: readonly AsignacionDeTipo[],
): readonly string[] {
  const asignados = new Set(
    asignaciones.filter((a) => a.tipoDeEmpresaId !== null).map((a) => a.categoriaId),
  );
  const usados = new Set([
    ...contenido.valores.map((v) => v.categoriaId),
    ...contenido.reglas.flatMap((r) => (r.categoriaId === null ? [] : [r.categoriaId])),
  ]);
  return [...usados].filter((id) => !asignados.has(id));
}

/** Copia el contenido en la tarifa destino, traduciendo cada tipo por el tipo de la empresa; lo que el destino no tiene, no se copia. */
export async function copiarContenido(
  tx: TxDeTarifas,
  contexto: ContextoOperativo,
  persona: PersonaId,
  pedido: Readonly<{
    contenido: Contenido;
    asignaciones: readonly AsignacionDeTipo[];
    sucursalDeOrigen: string;
    destino: Tarifa;
  }>,
): Promise<R<null>> {
  const { empresaId, ahora } = contexto;
  // La escritura en la sucursal destino exige que sea del alcance de quien pide (defensa propia: no depende de quien llama).
  const alcance = await exigirLaSucursal(tx, contexto, pedido.destino.sucursalId);
  if (!alcance.ok) return alcance;
  const { contenido, asignaciones, sucursalDeOrigen, destino } = pedido;
  const deEmpresa = new Map(
    asignaciones
      .filter((a) => a.sucursalId === sucursalDeOrigen)
      .map((a) => [a.categoriaId, a.tipoDeEmpresaId]),
  );
  const enElDestino = new Map(
    asignaciones
      .filter((a) => a.sucursalId === destino.sucursalId && a.activa)
      .map((a) => [a.tipoDeEmpresaId, a.categoriaId]),
  );
  const traducir = (categoriaId: string): string | undefined => {
    const tipo = deEmpresa.get(categoriaId);
    return tipo === null || tipo === undefined ? undefined : enElDestino.get(tipo);
  };
  const base = { sucursalId: destino.sucursalId, tarifaId: destino.id };
  await tx.tarifas.copiarConceptos(
    empresaId,
    contenido.conceptos.map(({ productoId, rol, cobro, incluido }) => ({
      ...base,
      productoId,
      rol,
      cobro,
      incluido,
      cargadoEn: ahora,
      cargadoPor: persona,
    })),
  );
  const periodos = new Map<string, string>();
  for (const p of contenido.periodos) {
    periodos.set(
      p.id,
      await tx.tarifas.copiarPeriodo(empresaId, {
        ...base,
        desde: p.desde,
        hasta: p.hasta,
        cargadoEn: ahora,
        cargadoPor: persona,
      }),
    );
  }
  await tx.tarifas.copiarValores(
    empresaId,
    contenido.valores.flatMap((v) => {
      const categoriaId = traducir(v.categoriaId);
      const periodoId = periodos.get(v.periodoId);
      if (categoriaId === undefined || periodoId === undefined) return [];
      return [
        {
          ...base,
          periodoId,
          categoriaId,
          productoId: v.productoId,
          clave: v.clave,
          adultos: v.adultos,
          armadoId: v.armadoId,
          importe: v.importe,
          cargadoPor: persona,
        },
      ];
    }),
  );
  await tx.tarifas.copiarReglas(
    empresaId,
    contenido.reglas.flatMap((r) => {
      const categoriaId = r.categoriaId === null ? null : traducir(r.categoriaId);
      const periodoId = periodos.get(r.periodoId);
      if (categoriaId === undefined || periodoId === undefined) return [];
      return [
        {
          ...base,
          periodoId,
          cuando: r.cuando,
          diaDeSemana: r.diaDeSemana,
          productoId: r.productoId,
          categoriaId,
          clave: r.clave,
          adultos: r.adultos,
          armadoId: r.armadoId,
          tipo: r.tipo,
          valor: r.valor,
          cargadaPor: persona,
        },
      ];
    }),
  );
  return ok(null);
}
