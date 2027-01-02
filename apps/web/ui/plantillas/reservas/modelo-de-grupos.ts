import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";

/** El modelo de vista de «Grupos de sucursales» (DEC-CAT-100). Puro: el permiso y el alcance los decide el servidor. */
/** Lo que entrega el servidor (la página lo pasa tal cual). */
type GruposDeLaPantalla = Readonly<{
  grupos: readonly Readonly<{
    id: string;
    nombre: string;
    version: number;
    sucursales: readonly Readonly<{ id: string; nombre: string; activa: boolean }>[];
    fueraDeAlcance: number;
  }>[];
  elegibles: readonly Readonly<{ id: string; nombre: string }>[];
}>;

export type TextosDeGrupos = Readonly<{
  nombre: string;
  nuevo: string;
  editar: string;
  darDeBaja: string;
  guardar: string;
  cancelar: string;
  cerrar: string;
  noCambian: string;
}>;

export type GruposArmados = Readonly<{
  textos: TextosDeGrupos;
  vacio: string | null;
  /** Sin el permiso de editar no se ofrece ningún botón. */
  puedeEditar: boolean;
  elegibles: readonly Readonly<{ id: string; nombre: string }>[];
  filas: readonly Readonly<{
    id: string;
    nombre: string;
    version: number;
    sucursalIds: readonly string[];
    /** Las casillas de «Editar grupo»: las abiertas y las cerradas que el grupo ya tiene. */
    elegibles: readonly Readonly<{ id: string; nombre: string }>[];
    detalle: string;
    /** El motivo por el que esta persona no lo puede cambiar; `null` si puede. */
    ajeno: string | null;
  }>[];
}>;

export function armarLosGrupos(
  v: GruposDeLaPantalla,
  puedeEditar: boolean,
  d: DiccionarioResuelto = {},
): GruposArmados {
  return {
    textos: {
      nombre: texto(d, "reservas.grupos.nombre"),
      nuevo: texto(d, "reservas.grupos.nuevo"),
      editar: texto(d, "reservas.grupos.editar"),
      darDeBaja: texto(d, "reservas.grupos.dar_de_baja"),
      guardar: texto(d, "caja.accion.guardar"),
      cancelar: texto(d, "catalogo.accion.cancelar"),
      cerrar: texto(d, "salon.texto.escritorio_cerrar"),
      noCambian: texto(d, "reservas.grupos.no_cambian"),
    },
    vacio: v.grupos.length === 0 ? texto(d, "reservas.grupos.vacio") : null,
    puedeEditar: puedeEditar === true,
    elegibles: v.elegibles,
    filas: v.grupos.map((g) => ({
      id: g.id,
      nombre: g.nombre,
      version: g.version,
      sucursalIds: g.sucursales.map((s) => s.id),
      elegibles: [
        ...v.elegibles,
        ...g.sucursales
          .filter((s) => !s.activa)
          .map((s) => ({
            id: s.id,
            nombre: texto(d, "reservas.grupos.cerrada", { sucursal: s.nombre }),
          })),
      ],
      detalle: [
        ...g.sucursales.map((s) =>
          s.activa ? s.nombre : texto(d, "reservas.grupos.cerrada", { sucursal: s.nombre }),
        ),
        ...(g.fueraDeAlcance === 0
          ? []
          : g.fueraDeAlcance === 1
            ? [texto(d, "reservas.grupos.sin_acceso_una")]
            : [texto(d, "reservas.grupos.sin_acceso", { n: String(g.fueraDeAlcance) })]),
      ].join(" · "),
      ajeno: g.fueraDeAlcance === 0 ? null : texto(d, "reservas.grupos.ajenas"),
    })),
  };
}
