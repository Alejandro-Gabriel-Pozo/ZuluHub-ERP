import type { ContextoOperativo } from "../contexto/contexto";
import type { ConsultasDeEmpresas, ConsultasDeGrupos } from "../modulos/empresas/publico";
import {
  MAXIMO_DE_SUCURSALES_VINCULADAS,
  tiposSinPrecio,
  type ConsultasDeTarifas,
} from "../modulos/tarifas/publico";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import {
  tiposParaLaGrilla,
  type LecturasParaLaGrilla,
  type TiposDeLaGrilla,
} from "./precios-de-tarifas";

/**
 * Las sucursales vinculadas de la ficha de una tarifa (maqueta aprobada, DEC-RES-077; plan B' de Tarifas): con cuáles se comparte, a cuáles se puede vincular, qué impide vincular y a qué
 * sucursal y tipo de habitación le falta algún precio en cada temporada. La regla la decide el módulo (permiso y alcance sobre todas las afectadas); acá solo se arma lo que se ve.
 */
export type SucursalesParaVinculos = Pick<ConsultasDeEmpresas, "sucursalesElegibles">;

/** Lo que hace falta para leer: no depende de la composición de la pantalla (que la usa a esta). */
type LecturasDeVinculos = Readonly<{
  consultas: () => Pick<ConsultasDeTarifas, "listarTarifas" | "verTarifa">;
  reservas: () => LecturasParaLaGrilla;
  sucursales: () => SucursalesParaVinculos;
  grupos: () => Pick<ConsultasDeGrupos, "gruposParaVincular">;
}>;

export type VinculosParaLaPantalla = Readonly<{
  /** Cuántas sucursales comparten la tarifa; 0 si no está vinculada. */
  cantidad: number;
  vinculadas: readonly Readonly<{ tarifaId: string; sucursal: string; version: number }>[];
  candidatas: readonly Readonly<{
    sucursalId: string;
    nombre: string;
    /** Ya tiene una tarifa con el mismo nombre: no se puede vincular. */
    nombreOcupado: boolean;
  }>[];
  /** Los tipos con precio o regla en esta tarifa que no tienen tipo de la empresa: mientras haya alguno no se puede vincular. */
  sinTipoDeEmpresa: readonly string[];
  /** Cuántas sucursales más se pueden marcar de una vez (el tope lo decide el servidor al vincular). */
  maximoAMarcar: number;
  /** Los grupos, como atajos para marcar (DEC-CAT-100). */
  grupos: readonly Readonly<{
    id: string;
    nombre: string;
    /** Las sucursales del grupo que se pueden marcar. */
    marcar: readonly string[];
    yaVinculadas: readonly string[];
    cerradas: readonly string[];
    sinAcceso: number;
  }>[];
  /** Vinculada: por temporada, lo que falta en cada sucursal (la clave es el id de la temporada de ESTA tarifa). */
  faltan: Readonly<
    Record<string, readonly Readonly<{ sucursal: string; tipos: readonly string[] }>[]>
  >;
}>;

type Ficha = Extract<Awaited<ReturnType<ConsultasDeTarifas["verTarifa"]>>, { ok: true }>["valor"];

/** Lo que le falta a una tarifa en cada una de sus temporadas vigentes, con el nombre del tipo de la empresa (o el del tipo de la sucursal si no está asignado). */
function faltantesDe(
  ficha: Ficha,
  grilla: TiposDeLaGrilla,
  deEmpresa: ReadonlyMap<string, string>,
): ReadonlyMap<string, readonly string[]> {
  return new Map(
    ficha.periodos
      .filter((p) => p.vigente)
      .map((p) => {
        const suyos = ficha.valores.filter((v) => v.periodoId === p.id);
        const faltan = new Set(tiposSinPrecio(ficha.conceptos, suyos, grilla.tipos));
        const nombres = grilla.tipos
          .filter((t) => faltan.has(t.id))
          .map((t) => deEmpresa.get(grilla.tipoDeEmpresaDe.get(t.id) ?? "") ?? t.nombre);
        return [`${p.desde}|${p.hasta}`, nombres] as const;
      }),
  );
}

export async function vinculosDeLaTarifa(
  d: LecturasDeVinculos,
  contexto: ContextoOperativo,
  sucursalId: string,
  ficha: Ficha,
  grilla: TiposDeLaGrilla | null,
): Promise<Resultado<VinculosParaLaPantalla, unknown>> {
  const elegibles = await d.sucursales().sucursalesElegibles(contexto);
  if (!elegibles.ok) return elegibles;
  const porId = new Map(elegibles.valor.map((s) => [String(s.id), s]));
  const enElGrupo = new Set([sucursalId, ...ficha.vinculadas.map((v) => v.sucursalId)]);

  const candidatas: VinculosParaLaPantalla["candidatas"][number][] = [];
  for (const s of elegibles.valor) {
    if (!s.activa || enElGrupo.has(String(s.id))) continue;
    const suyas = await d.consultas().listarTarifas(contexto, { sucursalId: String(s.id) });
    if (!suyas.ok) return suyas;
    // Solo un aviso previo: la base decide si el nombre está repetido (sin distinguir mayúsculas).
    const nombreOcupado = suyas.valor.some(
      (t) => t.nombre.localeCompare(ficha.tarifa.nombre, "es", { sensitivity: "accent" }) === 0,
    );
    candidatas.push({ sucursalId: String(s.id), nombre: s.nombre, nombreOcupado });
  }

  const conPrecio = new Set([
    ...ficha.valores.map((v) => v.categoriaId),
    ...ficha.reglas.flatMap((r) => (r.categoriaId === null ? [] : [r.categoriaId])),
  ]);
  const sinTipoDeEmpresa =
    grilla === null
      ? []
      : [...conPrecio]
          .filter((id) => grilla.tipoDeEmpresaDe.get(id) === null)
          .map((id) => grilla.nombresDeTipos.get(id) as string);

  const vinculadas = ficha.vinculadas.flatMap((v) => {
    const sucursal = porId.get(v.sucursalId);
    return sucursal === undefined ? [] : [{ ...v, sucursal: sucursal.nombre }];
  });

  const faltan: Record<string, { sucursal: string; tipos: readonly string[] }[]> = {};
  if (vinculadas.length > 0 && grilla !== null) {
    const deEmpresa = await d.reservas().listarTiposDeEmpresa(contexto);
    if (!deEmpresa.ok) return err(deEmpresa.error);
    const nombres = new Map(deEmpresa.valor.map((t) => [t.id, t.nombre]));
    const porNoches = new Map<string, { sucursal: string; tipos: readonly string[] }[]>();
    for (const miembro of vinculadas) {
      // Una sucursal cerrada no cotiza, y quien no alcanza todas tampoco la puede leer (su alcance es de las abiertas): no se avisa por ella.
      if (porId.get(miembro.sucursalId)?.activa !== true) continue;
      let suya = ficha;
      let suGrilla: TiposDeLaGrilla | null = grilla;
      if (miembro.tarifaId !== ficha.tarifa.id) {
        const leida = await d.consultas().verTarifa(contexto, { tarifaId: miembro.tarifaId });
        if (!leida.ok) return leida;
        const otra = await tiposParaLaGrilla(d.reservas(), contexto, miembro.sucursalId);
        if (!otra.ok) return otra;
        [suya, suGrilla] = [leida.valor, otra.valor];
      }
      if (suGrilla === null) continue;
      for (const [noches, tipos] of faltantesDe(suya, suGrilla, nombres)) {
        if (tipos.length === 0) continue;
        porNoches.set(noches, [
          ...(porNoches.get(noches) ?? []),
          { sucursal: miembro.sucursal, tipos },
        ]);
      }
    }
    for (const p of ficha.periodos.filter((x) => x.vigente)) {
      const lista = porNoches.get(`${p.desde}|${p.hasta}`);
      if (lista !== undefined) {
        faltan[p.id] = [...lista].sort((a, b) => a.sucursal.localeCompare(b.sucursal, "es"));
      }
    }
  }

  const grupos: VinculosParaLaPantalla["grupos"][number][] = [];
  if (candidatas.length > 0) {
    const leidos = await d.grupos().gruposParaVincular(contexto);
    // Quien no puede editar tarifas no ve atajos (el rechazo es un texto); una falla de la base no se traga.
    if (!leidos.ok && typeof leidos.error !== "string") return err(leidos.error);
    const idsCandidatas = new Set(candidatas.map((c) => c.sucursalId));
    for (const g of leidos.ok ? leidos.valor : []) {
      const otras = g.sucursalIds.filter((id) => id !== sucursalId);
      const nombresDe = (ids: readonly string[]) =>
        ids.map((id) => porId.get(id)?.nombre ?? "").sort((a, b) => a.localeCompare(b, "es"));
      grupos.push({
        id: g.id,
        nombre: g.nombre,
        marcar: otras.filter((id) => idsCandidatas.has(id)),
        yaVinculadas: nombresDe(otras.filter((id) => enElGrupo.has(id))),
        cerradas: nombresDe(
          otras.filter((id) => !enElGrupo.has(id) && porId.get(id)?.activa !== true),
        ),
        sinAcceso: g.fueraDeAlcance,
      });
    }
  }

  return ok({
    maximoAMarcar: MAXIMO_DE_SUCURSALES_VINCULADAS - Math.max(ficha.vinculadas.length, 1),
    grupos,
    cantidad: ficha.vinculadas.length,
    vinculadas: vinculadas
      .map(({ tarifaId, sucursal, version }) => ({ tarifaId, sucursal, version }))
      .sort((a, b) => a.sucursal.localeCompare(b.sucursal, "es")),
    candidatas,
    sinTipoDeEmpresa,
    faltan,
  });
}
