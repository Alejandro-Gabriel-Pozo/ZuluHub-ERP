import "server-only";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  anularLaCompensacion,
  compensarLasCuentas,
  hojaDeLaCompensacion,
  type DependenciasDeCompensacionWeb,
  type ResultadoDeCompensarLasCuentas,
} from "../../../src/composicion/compensacion-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import type { HojaDeLaCompensacion } from "../../../src/modulos/cuenta_corriente/publico";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { puedeLaAccion } from "./permisos-de-la-persona";
import { dependenciasDeSesion } from "./sesion";

/**
 * «Compensar cuentas» (D): resuelven QUIÉN (la sesión y la empresa elegida) y llaman a `src/composicion/compensacion-web.ts`. Permisos: los exige cada caso de uso (`cuenta_corriente.compensar`; la hoja,
 * `cuenta_corriente.ver`). Escribe dinero y libro: la clave de idempotencia la pone la pantalla al abrir el formulario y se repite en cada reintento. Chequeo: `test/integracion/compensacion-web.test.ts`.
 */

export type { HojaDeLaCompensacion, ResultadoDeCompensarLasCuentas };

type Hecho = Readonly<{ yaExistia: boolean }>;

const dependencias: DependenciasDeCompensacionWeb = {
  casos: () => web.compensacion(),
  consultas: () => web.consultasDeLaCompensacion(),
  respuesta: dependenciasDeSesion.respuesta,
};

export function leerLaHojaDeLaCompensacion(
  contexto: ContextoOperativo,
  parteId: string,
): Promise<Respuesta<HojaDeLaCompensacion>> {
  return hojaDeLaCompensacion(dependencias, contexto, { parteId });
}

export function compensarLasCuentasDeLaParte(
  pedido: unknown,
): Promise<Respuesta<ResultadoDeCompensarLasCuentas>> {
  return conLaEmpresa((contexto) => compensarLasCuentas(dependencias, contexto, pedido));
}

export function anularLaCompensacionDeLaParte(pedido: unknown): Promise<Respuesta<Hecho>> {
  return conLaEmpresa((contexto) => anularLaCompensacion(dependencias, contexto, pedido));
}

/** Solo apaga botones: el caso de uso vuelve a exigir el permiso. Sin poder leer los permisos, `false`. */
export function puedeCompensar(contexto: ContextoOperativo): Promise<boolean> {
  return puedeLaAccion(contexto, "cuenta_corriente.compensar");
}
