import "server-only";
import { errorDeCodigo, type Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  anularLaDevolucion,
  datosDeLaHojaDeDevolver,
  devolverLoCobrado,
  type DependenciasDeDevolverWeb,
  type DevolucionAnuladaParaLaPantalla,
  type DevolucionHechaParaLaPantalla,
  type HojaDeDevolverParaLaPantalla,
} from "../../../src/composicion/devolver-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { dependenciasDeSesion } from "./sesion";
import { sucursalDelPedido } from "./sucursal-elegida";

/**
 * Las acciones de servidor de DEVOLVER lo cobrado de un ticket y ANULAR esa devolución (hoja de la ficha del ticket). Finas, como `cobrar.ts`: resuelven QUIÉN y DÓNDE actúa y llaman a
 * `src/composicion/devolver-web.ts`, donde se prueba todo lo demás. La empresa y la persona salen de la sesión; LA SUCURSAL la fija el servidor (la elegida en este dispositivo, validada
 * contra las que la persona puede elegir; sin ninguna, el genérico, nunca «todas») y la caja la decide la composición. Ninguna decide permisos: cada caso de uso y consulta exige los suyos adentro.
 */

export type {
  DevolucionAnuladaParaLaPantalla,
  DevolucionHechaParaLaPantalla,
  HojaDeDevolverParaLaPantalla,
};

const dependencias: DependenciasDeDevolverWeb = {
  casosDeUso: web.casosDeUsoDeCaja,
  consultas: web.consultasDeCaja,
  consultasDeIdentidad: web.consultasDeIdentidad,
  respuesta: dependenciasDeSesion.respuesta,
};

const SIN_SUCURSAL = { ok: false, error: errorDeCodigo("CAJA_ACCION_NO_PERMITIDA") } as const;

/** La hoja de devolver de una cobranza (lectura): lo cobrado por medio, lo que queda y las devoluciones hechas. Con el contexto que ya resolvió la página. */
export async function hojaDeDevolverDeLaPagina(
  contexto: ContextoOperativo,
  cobranzaId: string,
): Promise<Respuesta<HojaDeDevolverParaLaPantalla>> {
  // La sucursal la fija el servidor (la de trabajo); sin ninguna, la hoja sale sin caja (nunca se asume «todas»).
  const sucursal = await sucursalDelPedido(contexto);
  const deTrabajo = sucursal.ok && sucursal.dato.efectiva !== "" ? sucursal.dato.efectiva : null;
  return datosDeLaHojaDeDevolver(dependencias, contexto, { cobranzaId }, deTrabajo);
}

/** Devuelve lo cobrado de un ticket desde la caja abierta de la sucursal de trabajo. La clave de idempotencia la genera la pantalla por intento. */
export function devolverLoCobradoDelTicket(
  pedido: unknown,
): Promise<Respuesta<DevolucionHechaParaLaPantalla>> {
  return conLaEmpresa(async (contexto) => {
    const sucursal = await sucursalDelPedido(contexto);
    if (!sucursal.ok) return sucursal;
    if (sucursal.dato.efectiva === "") return SIN_SUCURSAL;
    return devolverLoCobrado(dependencias, contexto, sucursal.dato.efectiva, pedido);
  });
}

/** Anula una devolución entera con motivo. La clave la genera la pantalla por intento. */
export function anularLaDevolucionDelTicket(
  pedido: unknown,
): Promise<Respuesta<DevolucionAnuladaParaLaPantalla>> {
  return conLaEmpresa((contexto) => anularLaDevolucion(dependencias, contexto, pedido));
}
