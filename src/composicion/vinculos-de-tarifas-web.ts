import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { ConsultasDeEmpresas } from "../modulos/empresas/publico";
import { tiposSinPrecio, type ConsultasDeTarifas } from "../modulos/tarifas/publico";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import { idDerivado } from "./conjunto-de-opciones";
import { leerElPedidoDeDesvincular, leerElPedidoDeVincular } from "./entradas-de-tarifas";
import { accionDeReservas, traducirErrorDeTarifas } from "./errores-de-reservas";
import { tiposParaLaGrilla, type TiposDeLaGrilla } from "./precios-de-tarifas";
import { esDeLaSucursal, type DependenciasDeTarifasWeb } from "./tarifas-web";

/**
 * Las sucursales vinculadas de la ficha de una tarifa (maqueta aprobada, DEC-RES-077; plan B' de Tarifas): con cuáles se comparte, a cuáles se puede vincular, qué impide vincular y a qué
 * sucursal y tipo de habitación le falta algún precio en cada temporada. La regla la decide el módulo (permiso y alcance sobre todas las afectadas); acá solo se arma lo que se ve.
 */
export type SucursalesParaVinculos = Pick<ConsultasDeEmpresas, "sucursalesElegibles">;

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
  d: DependenciasDeTarifasWeb,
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

  return ok({
    cantidad: ficha.vinculadas.length,
    vinculadas: vinculadas
      .map(({ tarifaId, sucursal, version }) => ({ tarifaId, sucursal, version }))
      .sort((a, b) => a.sucursal.localeCompare(b.sucursal, "es")),
    candidatas,
    sinTipoDeEmpresa,
    faltan,
  });
}

/**
 * Lo que un «Vincular» puede encontrar distinto de lo que mostraba la ventana (otra persona vinculó antes, cambió la tarifa o una asignación): se pide volver a abrirla, que ya lo muestra.
 */
const CAMBIARON_LOS_DATOS = new Set(["DESTINOS_INVALIDOS", "TIPOS_SIN_ASIGNAR"]);
const traducirAlVincular = (error: unknown): unknown =>
  typeof error === "string" && CAMBIARON_LOS_DATOS.has(error)
    ? { codigo: "RESERVAS_TARIFA_CAMBIO" }
    : traducirErrorDeTarifas(error);

/** Vincula las sucursales elegidas. Los ids salen de la clave de la vista y del orden de las sucursales: repetir el mismo envío no crea nada nuevo. */
export function vincularLasSucursales(
  d: DependenciasDeTarifasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ yaExistia: boolean }>>> {
  return accionDeReservas(
    d.respuesta,
    sucursalId,
    crudo,
    leerElPedidoDeVincular,
    async (p) =>
      (await esDeLaSucursal(d, contexto, sucursalId, p.tarifaId))
        ? d.casosDeUso().vincularTarifa(contexto, {
            tarifaId: p.tarifaId,
            versionEsperada: p.versionEsperada,
            compartidaId: p.claveDeCreacion,
            destinos: [...p.sucursales].sort().map((destino, posicion) => ({
              sucursalId: destino,
              tarifaId: idDerivado(p.claveDeCreacion, posicion),
            })),
          })
        : null,
    (s) => ({ yaExistia: s.yaExistia }),
    traducirAlVincular,
  );
}

/** Desvincula la tarifa de una de las sucursales (la de trabajo u otra del grupo), desde la ficha de la de trabajo. Repetirlo es éxito sin escribir. */
export function desvincularLaSucursal(
  d: DependenciasDeTarifasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ yaEstaba: boolean }>>> {
  return accionDeReservas(
    d.respuesta,
    sucursalId,
    crudo,
    leerElPedidoDeDesvincular,
    async (p) =>
      (await esDeLaSucursal(d, contexto, sucursalId, p.tarifaId))
        ? d.casosDeUso().desvincularTarifa(contexto, {
            tarifaId: p.miembroId,
            versionEsperada: p.versionEsperada,
          })
        : null,
    (s) => ({ yaEstaba: s.yaEstaba }),
    traducirErrorDeTarifas,
  );
}
