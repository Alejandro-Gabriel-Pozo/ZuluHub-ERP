import "server-only";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  anularLaCobranzaACuenta,
  aplicarElSaldoAFavor,
  deshacerLaAplicacion,
  deshacerLaSena,
  hojaDelSaldoAFavor,
  type DependenciasDeSaldoAFavorWeb,
  type HojaDeSaldoAFavorParaLaPantalla,
} from "../../../src/composicion/saldo-a-favor-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { ofertaConNombreDelPermiso, puedeLaAccion } from "./permisos-de-la-persona";
import { dependenciasDeSesion } from "./sesion";

/**
 * «Aplicar saldo a favor» y «Anular cobranza a cuenta» (T1b-2b): resuelven QUIÉN (la sesión y la empresa elegida) y llaman a `src/composicion/saldo-a-favor-web.ts`, donde se prueba todo lo demás.
 * Permisos: los exige cada caso de uso (`cuenta_corriente.aplicar_saldo_a_favor` y `cuenta_corriente.anular_cobranza_a_cuenta`; deshacer, `cuenta_corriente.deshacer_saldo_a_favor`; la hoja, la de aplicar). Escriben dinero y libro: la clave
 * de idempotencia la pone el envío de la pantalla y se repite en cada reintento. Chequeo: `test/integracion/saldo-a-favor-web.test.ts`.
 */

export type { HojaDeSaldoAFavorParaLaPantalla };

type Hecho = Readonly<{ yaExistia: boolean }>;

const dependencias: DependenciasDeSaldoAFavorWeb = {
  cobranza: () => web.cobranzaACuenta(),
  consultasDeLaCobranza: () => web.consultasDeLaCobranzaACuenta(),
  lecturasDeSenas: () => web.lecturasDeSenasAplicadas(),
  respuesta: dependenciasDeSesion.respuesta,
};

export function leerLaHojaDelSaldoAFavor(
  contexto: ContextoOperativo,
  parteId: string,
): Promise<Respuesta<HojaDeSaldoAFavorParaLaPantalla>> {
  return hojaDelSaldoAFavor(dependencias, contexto, { parteId });
}

export function aplicarSaldoAFavorDelCliente(pedido: unknown): Promise<Respuesta<Hecho>> {
  return conLaEmpresa((contexto) => aplicarElSaldoAFavor(dependencias, contexto, pedido));
}

export function deshacerAplicacionDelCliente(pedido: unknown): Promise<Respuesta<Hecho>> {
  return conLaEmpresa((contexto) => deshacerLaAplicacion(dependencias, contexto, pedido));
}

export function deshacerSenaDelCliente(pedido: unknown): Promise<Respuesta<Hecho>> {
  return conLaEmpresa((contexto) => deshacerLaSena(dependencias, contexto, pedido));
}

/** Solo apaga el botón: el caso de uso vuelve a exigir el permiso. */
export async function ofertaDeDeshacerSena(
  contexto: ContextoOperativo,
): Promise<Readonly<{ puede: boolean; motivo: string | null }>> {
  const accion = "cuenta_corriente.deshacer_sena_aplicada";
  return {
    puede: await puedeLaAccion(contexto, accion),
    motivo: (await ofertaConNombreDelPermiso(contexto, accion)).motivo ?? null,
  };
}

export function anularCobranzaACuentaDelCliente(pedido: unknown): Promise<Respuesta<Hecho>> {
  return conLaEmpresa((contexto) => anularLaCobranzaACuenta(dependencias, contexto, pedido));
}

/** Solo apagan botones: el caso de uso vuelve a exigir el permiso. Sin poder leer los permisos, `false`. */
export function puedeAplicarSaldoAFavor(contexto: ContextoOperativo): Promise<boolean> {
  return puedeLaAccion(contexto, "cuenta_corriente.aplicar_saldo_a_favor");
}

export function puedeDeshacerAplicacionDeSaldo(contexto: ContextoOperativo): Promise<boolean> {
  return puedeLaAccion(contexto, "cuenta_corriente.deshacer_saldo_a_favor");
}

/** Por qué «Deshacer» sale apagado (nombra el permiso); `null` si se puede o no se pudo saber. */
export async function motivoSinDeshacerAplicacion(
  contexto: ContextoOperativo,
): Promise<string | null> {
  return (
    (await ofertaConNombreDelPermiso(contexto, "cuenta_corriente.deshacer_saldo_a_favor")).motivo ??
    null
  );
}

/** El enlace a la ficha solo se ofrece a quien puede abrirla. */
export function puedeVerLaCuenta(contexto: ContextoOperativo): Promise<boolean> {
  return puedeLaAccion(contexto, "cuenta_corriente.ver");
}

export function puedeAnularCobranzaACuenta(contexto: ContextoOperativo): Promise<boolean> {
  return puedeLaAccion(contexto, "cuenta_corriente.anular_cobranza_a_cuenta");
}
