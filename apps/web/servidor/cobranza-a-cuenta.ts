import "server-only";
import { errorDeCodigo, type Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  cobrarACuentaDelCliente,
  hojaDeLaCobranzaACuenta,
  previsualizarLaCobranzaACuenta,
  type CobranzaACuentaParaLaPantalla,
  type DependenciasDeCobranzaACuentaWeb,
  type HojaDeCobranzaACuentaParaLaPantalla,
  type VistaPreviaParaLaPantalla,
} from "../../../src/composicion/cobranza-a-cuenta-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { ofertaConNombreDelPermiso, puedeLaAccion } from "./permisos-de-la-persona";
import { dependenciasDeSesion } from "./sesion";
import { sucursalDelPedido } from "./sucursal-elegida";

/**
 * «Cobrar a cuenta» (T1b-2a): resuelve QUIÉN y DÓNDE (la sesión, la empresa elegida y la sucursal de la barra, validada contra el alcance; nunca lo que diga el navegador) y llama a
 * `src/composicion/cobranza-a-cuenta-web.ts`, donde se prueba todo lo demás. Permisos: los exige cada caso de uso (`cuenta_corriente.cobrar_a_cuenta` e `ingresos_de_dinero.registrar` para cobrar;
 * `cuenta_corriente.ver` para la hoja). Escribe dinero: la clave de idempotencia la genera la pantalla al abrir el formulario y la repite en cada reintento.
 * Chequeo: `test/integracion/cobranza-a-cuenta-web.test.ts`.
 */

export type {
  CobranzaACuentaParaLaPantalla,
  HojaDeCobranzaACuentaParaLaPantalla,
  VistaPreviaParaLaPantalla,
};

const dependencias: DependenciasDeCobranzaACuentaWeb = {
  cobranza: () => web.cobranzaACuenta(),
  consultasDeLaCobranza: () => web.consultasDeLaCobranzaACuenta(),
  cuenta: () => web.consultasDeCuentaCorriente(),
  cajas: () => web.consultasDeVentas(),
  cobro: () => web.cobroACuenta(),
  respuesta: dependenciasDeSesion.respuesta,
};

/** La hoja del cliente en la sucursal de la barra. Sin sucursal efectiva (ninguna elegida y más de una posible) es el genérico: nunca se asume «todas». */
export async function leerLaHojaDeLaCobranza(
  contexto: ContextoOperativo,
  parteId: string,
): Promise<Respuesta<HojaDeCobranzaACuentaParaLaPantalla>> {
  const sucursal = await sucursalDelPedido(contexto);
  if (!sucursal.ok) return sucursal;
  if (sucursal.dato.efectiva === "") {
    return { ok: false, error: errorDeCodigo("CAJA_ACCION_NO_PERMITIDA") };
  }
  return hojaDeLaCobranzaACuenta(dependencias, contexto, sucursal.dato.efectiva, { parteId });
}

/** La vista previa del reparto: una lectura. */
export function previsualizarLaCobranza(
  pedido: unknown,
): Promise<Respuesta<VistaPreviaParaLaPantalla>> {
  return conLaEmpresa((contexto) => previsualizarLaCobranzaACuenta(dependencias, contexto, pedido));
}

/** Cobra a cuenta. Repetir con la misma clave devuelve lo hecho. */
export function cobrarACuentaElCliente(
  pedido: unknown,
): Promise<Respuesta<CobranzaACuentaParaLaPantalla>> {
  return conLaEmpresa((contexto) => cobrarACuentaDelCliente(dependencias, contexto, pedido));
}

/** ¿La persona puede cobrar a cuenta? Solo apaga «Cobrar»: el caso de uso vuelve a exigirlo. Sin poder leer los permisos, `false`. */
export function puedeCobrarACuenta(contexto: ContextoOperativo): Promise<boolean> {
  return puedeLaAccion(contexto, "cuenta_corriente.cobrar_a_cuenta");
}

/** A dónde sale quien no puede cobrar una venta por su ticket (DEC-VEN-142): a «Cobrar a cuenta» si puede usarla entera; si le falta un permiso, cuál pedir (DEC-PAN-138). */
export type SalidaALaCuenta = Readonly<{ href: string }> | Readonly<{ motivo: string | null }>;

/** Lo que exige «Cobrar a cuenta»: ver la cuenta (la hoja), cobrar a cuenta y registrar el ingreso en la caja. Ocultar no es autorizar: cada caso de uso vuelve a exigirlo. */
export async function salidaACobrarALaCuenta(
  contexto: ContextoOperativo,
  href: string,
): Promise<SalidaALaCuenta> {
  for (const accion of [
    "cuenta_corriente.ver",
    "cuenta_corriente.cobrar_a_cuenta",
    "ingresos_de_dinero.registrar",
  ] as const) {
    const oferta = await ofertaConNombreDelPermiso(contexto, accion);
    if (!oferta.permitida) return { motivo: oferta.motivo };
  }
  return { href };
}
