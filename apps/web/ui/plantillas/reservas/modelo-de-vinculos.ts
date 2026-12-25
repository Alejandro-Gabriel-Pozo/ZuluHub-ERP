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
}>;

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
