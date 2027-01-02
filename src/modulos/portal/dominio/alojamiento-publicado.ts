/**
 * Qué se muestra de alojamiento en el sitio de una empresa: función PURA sobre lo que deja leer la puerta pública. Un tipo sale si tiene capacidad vigente y al menos
 * una habitación activa HOY asignada a él; una sucursal sale si tiene tarjeta con nombre y algún tipo. Sin precios ni disponibilidad. `hoy` es la fecha civil de
 * Argentina (`AAAA-MM-DD`): la da quien llama.
 */
export type TipoLeido = Readonly<{ id: string; sucursalId: string; nombre: string }>;
export type CapacidadLeida = Readonly<{ tipoId: string; vigenteDesde: string; plazas: number }>;
export type HabitacionLeida = Readonly<{
  id: string;
  activaDesde: string;
  /** Desde ese día ya no está; `null` si sigue. */
  inactivaDesde: string | null;
}>;
export type AsignacionLeida = Readonly<{
  habitacionId: string;
  tipoId: string;
  vigenteDesde: string;
}>;
export type SucursalConTarjeta = Readonly<{
  sucursalId: string;
  nombre: string;
  telefono: string | null;
}>;

export type AlojamientoDeUnaSucursal = Readonly<{
  nombre: string;
  telefono: string | null;
  tipos: readonly Readonly<{ nombre: string; plazas: number }>[];
}>;

/** De cada clave, la fila vigente más nueva a la fecha (las fechas ISO se ordenan como texto). */
function vigentes<T extends Readonly<{ vigenteDesde: string }>>(
  filas: readonly T[],
  clave: (f: T) => string,
  hoy: string,
): ReadonlyMap<string, T> {
  const porClave = new Map<string, T>();
  for (const f of filas) {
    if (f.vigenteDesde > hoy) continue;
    const previa = porClave.get(clave(f));
    if (previa === undefined || previa.vigenteDesde < f.vigenteDesde) porClave.set(clave(f), f);
  }
  return porClave;
}

export function armarAlojamiento(
  leido: Readonly<{
    sucursales: readonly SucursalConTarjeta[];
    tipos: readonly TipoLeido[];
    capacidades: readonly CapacidadLeida[];
    habitaciones: readonly HabitacionLeida[];
    asignaciones: readonly AsignacionLeida[];
  }>,
  hoy: string,
): readonly AlojamientoDeUnaSucursal[] {
  const capacidad = vigentes(leido.capacidades, (c) => c.tipoId, hoy);
  const asignacion = vigentes(leido.asignaciones, (a) => a.habitacionId, hoy);
  const conHabitaciones = new Set(
    leido.habitaciones
      .filter((h) => h.activaDesde <= hoy && (h.inactivaDesde === null || hoy < h.inactivaDesde))
      .flatMap((h) => asignacion.get(h.id)?.tipoId ?? []),
  );
  return leido.sucursales.flatMap((s) => {
    const tipos = leido.tipos
      .filter((t) => t.sucursalId === s.sucursalId && conHabitaciones.has(t.id))
      .flatMap((t) => {
        const c = capacidad.get(t.id);
        return c === undefined ? [] : [{ nombre: t.nombre, plazas: c.plazas }];
      })
      .sort((a, b) => a.nombre.localeCompare(b.nombre, "es-AR"));
    return tipos.length === 0 ? [] : [{ nombre: s.nombre, telefono: s.telefono, tipos }];
  });
}
