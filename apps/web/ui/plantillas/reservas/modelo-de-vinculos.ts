import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";

/**
 * El modelo de vista de «Sucursales vinculadas» en la ficha de una tarifa (maqueta aprobada, DEC-RES-077). Puro. Los botones salen solo con la oferta de editar; el permiso y el alcance los
 * vuelve a decidir el servidor. Chequeo: `test/web/modelo-de-vinculos.test.ts`.
 */
export type VinculosDeLaFicha = Readonly<{
  cantidad: number;
  vinculadas: readonly Readonly<{ tarifaId: string; sucursal: string; version: number }>[];
  candidatas: readonly Readonly<{
    sucursalId: string;
    nombre: string;
    nombreOcupado: boolean;
  }>[];
  sinTipoDeEmpresa: readonly string[];
  faltan: Readonly<
    Record<string, readonly Readonly<{ sucursal: string; tipos: readonly string[] }>[]>
  >;
  maximoAMarcar: number;
  grupos: readonly Readonly<{
    id: string;
    nombre: string;
    marcar: readonly string[];
    yaVinculadas: readonly string[];
    cerradas: readonly string[];
    sinAcceso: number;
  }>[];
}>;

/** Los botones de grupo de «Vincular sucursales», con sus textos ya armados. `null`: no hay grupos y la ventana es la de siempre. */
type AtajosDeGrupos = Readonly<{
  rotulo: string;
  maximo: number;
  /** «Se pueden vincular hasta 10 sucursales. Desmarcá {n}.» según cuántas sobran. */
  desmarca: readonly string[];
  grupos: readonly Readonly<{
    id: string;
    nombre: string;
    marcar: readonly string[];
    /** «Lago: ya vinculada.», «Norte: cerrada.», «Y 2 sucursales sin acceso.» */
    noMarcadas: readonly string[];
    /** «Grupo: marcadas {n} de {total}.» para cada `n` posible. */
    marcadas: readonly string[];
    /** El motivo si no hay nada para marcar. */
    nada: string | null;
  }>[];
}> | null;

export type VinculosArmados = Readonly<{
  titulo: string;
  filas: readonly Readonly<{
    tarifaId: string;
    sucursal: string;
    version: number;
    /** «Desvincular»; `null` sin la oferta. */
    desvincular: string | null;
  }>[];
  /** «Vincular sucursales»; `null` sin la oferta o sin ninguna sucursal para sumar. */
  vincular: Readonly<{
    abrir: string;
    confirmar: string;
    opciones: readonly Readonly<{
      sucursalId: string;
      nombre: string;
      /** «Lago ya tiene una tarifa con ese nombre.»; `null` si se puede elegir. */
      impedimento: string | null;
    }>[];
    /** «Asigná un tipo de la empresa a: Cabaña.»; `null` si no hay nada que asignar. */
    impedimento: string | null;
    atajos: AtajosDeGrupos;
  }> | null;
  quedaComoEsta: string;
  cancelar: string;
  cerrar: string;
}> | null;

/** `null`: no hay nada que mostrar (la empresa tiene una sola sucursal y la tarifa no está vinculada). */
export function armarLosVinculos(
  v: VinculosDeLaFicha,
  puedeEditar: boolean,
  d: DiccionarioResuelto = {},
): VinculosArmados {
  const editar = puedeEditar === true;
  if (v.cantidad === 0 && (v.candidatas.length === 0 || !editar)) return null;
  return {
    titulo: texto(d, "reservas.tarifas.sucursales_vinculadas"),
    filas: v.vinculadas.map((f) => ({
      ...f,
      desvincular: editar ? texto(d, "reservas.tarifas.desvincular") : null,
    })),
    vincular:
      editar && v.candidatas.length > 0
        ? {
            abrir: texto(d, "reservas.tarifas.vincular_sucursales"),
            confirmar: texto(d, "reservas.tarifas.vincular"),
            opciones: v.candidatas.map((c) => ({
              sucursalId: c.sucursalId,
              nombre: c.nombre,
              impedimento: c.nombreOcupado
                ? texto(d, "reservas.tarifas.ya_tiene", { sucursal: c.nombre })
                : null,
            })),
            atajos: armarLosAtajos(v, d),
            impedimento:
              v.sinTipoDeEmpresa.length === 0
                ? null
                : texto(d, "reservas.tarifas.asigna_tipo", {
                    tipos: v.sinTipoDeEmpresa.join(", "),
                  }),
          }
        : null,
    quedaComoEsta: texto(d, "reservas.tarifas.queda_como_esta"),
    cancelar: texto(d, "catalogo.accion.cancelar"),
    cerrar: texto(d, "salon.texto.escritorio_cerrar"),
  };
}

/** «Se aplica a 2 sucursales.» en las ventanas de una tarifa vinculada; `null` si no lo está. */
export function avisoDeAlcance(cantidad: number, d: DiccionarioResuelto = {}): string | null {
  return cantidad > 1 ? texto(d, "reservas.tarifas.se_aplica", { n: String(cantidad) }) : null;
}

function armarLosAtajos(v: VinculosDeLaFicha, d: DiccionarioResuelto): AtajosDeGrupos {
  if (v.grupos.length === 0) return null;
  return {
    rotulo: texto(d, "reservas.grupos.marcar"),
    maximo: v.maximoAMarcar,
    desmarca: v.candidatas.map((_, i) =>
      texto(d, "reservas.grupos.desmarca", { n: String(i + 1) }),
    ),
    grupos: v.grupos.map((g) => ({
      id: g.id,
      nombre: g.nombre,
      marcar: g.marcar,
      noMarcadas: [
        ...g.yaVinculadas.map((sucursal) => texto(d, "reservas.grupos.ya_vinculada", { sucursal })),
        ...g.cerradas.map((sucursal) => texto(d, "reservas.grupos.cerrada", { sucursal })),
        ...(g.sinAcceso === 0
          ? []
          : g.sinAcceso === 1
            ? [texto(d, "reservas.grupos.sin_acceso_una")]
            : [texto(d, "reservas.grupos.sin_acceso", { n: String(g.sinAcceso) })]),
      ],
      marcadas: Array.from({ length: g.marcar.length + 1 }, (_, n) =>
        texto(d, "reservas.grupos.marcadas", {
          grupo: g.nombre,
          n: String(n),
          total: String(g.marcar.length + g.yaVinculadas.length + g.cerradas.length + g.sinAcceso),
        }),
      ),
      nada:
        g.marcar.length === 0
          ? texto(d, "reservas.grupos.nada_que_marcar", { grupo: g.nombre })
          : null,
    })),
  };
}
