import type { ContextoOperativo } from "../contexto/contexto";
import type { ConsultasDeReservas } from "../modulos/reservas/publico";
import {
  casillasDe,
  claveDeCasilla,
  tiposSinPrecio,
  type CasillaDePrecio,
  type CobroDeConcepto,
  type TipoParaTarifar,
  type ValorDeCasilla,
} from "../modulos/tarifas/publico";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";

/**
 * Lo que la grilla de precios de «Tarifas» (P3b) necesita de la sucursal: sus tipos de habitación activos, hasta cuántos adultos y menores admiten y qué armados ofrece alguna de sus
 * habitaciones. Se lee con las consultas de Reservas, cada una con su permiso: quien no puede ver tipos, habitaciones o armados no ve precios (`null`), y la ficha sigue igual.
 */
export type LecturasParaLaGrilla = Pick<
  ConsultasDeReservas,
  "listarTiposDeHabitacion" | "listarHabitaciones" | "listarArmados" | "armadosDeLasHabitaciones"
>;

export type TiposDeLaGrilla = Readonly<{
  tipos: readonly (TipoParaTarifar & Readonly<{ nombre: string }>)[];
  /** El nombre de cada armado, por id. */
  armados: ReadonlyMap<string, string>;
}>;

export type CasillaParaLaPantalla = CasillaDePrecio &
  Readonly<{
    /** La identidad de la casilla (`claveDeCasilla`): con ella se buscan los precios cargados. */
    id: string;
    categoriaId: string;
    tipo: string;
    productoId: string;
    /** El nombre del armado, solo en la clave `ARMADO`. */
    armado: string | null;
  }>;

export async function tiposParaLaGrilla(
  consultas: LecturasParaLaGrilla,
  contexto: ContextoOperativo,
  sucursalId: string,
): Promise<Resultado<TiposDeLaGrilla | null, unknown>> {
  const [tipos, habitaciones, armados, admitidos] = [
    await consultas.listarTiposDeHabitacion(contexto, { sucursalId, incluirInactivos: false }),
    await consultas.listarHabitaciones(contexto, { sucursalId, incluirDadasDeBaja: false }),
    await consultas.listarArmados(contexto, { incluirInactivos: false }),
    await consultas.armadosDeLasHabitaciones(contexto, { sucursalId }),
  ];
  if (!tipos.ok) return sinPermisoONada(tipos.error);
  if (!habitaciones.ok) return sinPermisoONada(habitaciones.error);
  if (!armados.ok) return sinPermisoONada(armados.error);
  if (!admitidos.ok) return sinPermisoONada(admitidos.error);
  const nombres = new Map(armados.valor.map((f) => [f.armado.id, f.armado.nombre]));
  return ok({
    armados: nombres,
    tipos: tipos.valor.flatMap((t) => {
      // La que rige y la ya cargada para más adelante: los precios se cargan antes de que haga falta. Sin ninguna, el tipo todavía no se puede vender.
      const capacidades = [t.capacidad?.capacidad, t.proximaCapacidad?.capacidad].filter(
        (c) => c !== undefined,
      );
      if (capacidades.length === 0) return [];
      const habitacionesDelTipo = new Set(
        habitaciones.valor
          .filter((h) => h.tipo?.tipoId === t.tipo.id || h.proximoTipo?.tipoId === t.tipo.id)
          .map((h) => h.habitacion.id),
      );
      const suyos = new Set(
        admitidos.valor
          .filter((a) => habitacionesDelTipo.has(a.habitacionId))
          .map((a) => a.armadoId),
      );
      return [
        {
          id: t.tipo.id,
          nombre: t.tipo.nombre,
          maximoAdultos: Math.max(...capacidades.map((c) => c.maximoAdultos)),
          maximoMenores: Math.max(...capacidades.map((c) => c.maximoMenores)),
          // En el orden del catálogo de armados (por nombre).
          armados: [...nombres.keys()].filter((id) => suyos.has(id)),
        },
      ];
    }),
  });
}

/** Sin el permiso de una lectura no hay grilla; cualquier otro rechazo se informa. */
function sinPermisoONada(error: unknown): Resultado<null, unknown> {
  return error === "SIN_PERMISO" ? ok(null) : err(error);
}

/** Todas las casillas de la tarifa: por concepto (los incluidos no llevan precio) y por tipo. */
export function casillasDeLaTarifa(
  grilla: TiposDeLaGrilla,
  conceptos: readonly Readonly<{ productoId: string; cobro: CobroDeConcepto; incluido: boolean }>[],
): readonly CasillaParaLaPantalla[] {
  return conceptos
    .filter((c) => !c.incluido)
    .flatMap((c) =>
      grilla.tipos.flatMap((t) =>
        casillasDe(c.cobro, t).map((casilla) => ({
          ...casilla,
          id: claveDeCasilla({ ...casilla, categoriaId: t.id, productoId: c.productoId }),
          categoriaId: t.id,
          tipo: t.nombre,
          productoId: c.productoId,
          armado:
            casilla.armadoId === null ? null : (grilla.armados.get(casilla.armadoId) as string),
        })),
      ),
    );
}

export type TemporadaParaLaPantalla = Readonly<{
  id: string;
  desde: string;
  hasta: string;
  /** El precio que rige en cada casilla cargada, por `claveDeCasilla`. */
  precios: Readonly<Record<string, string>>;
  /** Los tipos de habitación a los que les falta algún precio. */
  sinPrecio: readonly string[];
}>;

/** Las temporadas vigentes con sus precios y a qué tipos les falta alguno. `valores`: los que rigen (con importe; los retirados no llegan). */
export function temporadasConPrecios(
  periodos: readonly Readonly<{ id: string; desde: string; hasta: string; vigente: boolean }>[],
  conceptos: readonly Readonly<{ productoId: string; cobro: CobroDeConcepto; incluido: boolean }>[],
  valores: readonly (ValorDeCasilla & Readonly<{ periodoId: string; importe: string | null }>)[],
  grilla: TiposDeLaGrilla | null,
): readonly TemporadaParaLaPantalla[] {
  return periodos
    .filter((p) => p.vigente)
    .map((p) => {
      const suyos = valores.filter((v) => v.periodoId === p.id);
      const faltan = new Set(grilla === null ? [] : tiposSinPrecio(conceptos, suyos, grilla.tipos));
      return {
        id: p.id,
        desde: p.desde,
        hasta: p.hasta,
        precios: Object.fromEntries(suyos.map((v) => [claveDeCasilla(v), v.importe as string])),
        sinPrecio: (grilla?.tipos ?? []).filter((t) => faltan.has(t.id)).map((t) => t.nombre),
      };
    });
}
