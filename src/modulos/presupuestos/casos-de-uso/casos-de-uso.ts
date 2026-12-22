import { armarCrearPresupuesto, armarReemplazarPresupuesto } from "./alta";
import type { DependenciasDePresupuestos } from "./contrato";
import type { DECLARACIONES } from "./declaraciones";
import { armarEditarPresupuesto } from "./editar";
import { armarAnularPresupuesto, armarRegistrarRespuesta } from "./estados";

export function crearCasosDeUsoDePresupuestos(dependencias: DependenciasDePresupuestos) {
  const casos = {
    crearPresupuesto: armarCrearPresupuesto(dependencias),
    reemplazarPresupuesto: armarReemplazarPresupuesto(dependencias),
    editarPresupuesto: armarEditarPresupuesto(dependencias),
    anularPresupuesto: armarAnularPresupuesto(dependencias),
    registrarRespuesta: armarRegistrarRespuesta(dependencias),
  };
  return casos satisfies Record<keyof typeof DECLARACIONES, unknown>;
}

export type CasosDeUsoDePresupuestos = ReturnType<typeof crearCasosDeUsoDePresupuestos>;
