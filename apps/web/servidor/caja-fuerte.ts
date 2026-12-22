import "server-only";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  cargarLasCajasFuertes,
  crearLaCajaFuerte,
  ponerElSaldoInicial,
  traspasarConLaCajaFuerte,
  type CajaFuerteParaLaPantalla,
  type DependenciasDeCajaFuerteWeb,
} from "../../../src/composicion/caja-fuerte-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { laSucursal } from "./cajas";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { dependenciasDeSesion } from "./sesion";

/** La pantalla «Caja fuerte»: resuelve quién y dónde actúa y llama a `src/composicion/caja-fuerte-web.ts`. La sucursal la fija el SERVIDOR (la elegida en el dispositivo y validada), nunca el navegador. */
const dependencias: DependenciasDeCajaFuerteWeb = {
  casosDeUso: web.casosDeUsoDeCaja,
  consultas: web.consultasDeCaja,
  respuesta: dependenciasDeSesion.respuesta,
};

export async function cargarLasCajasFuertesDeLaSucursal(
  contexto: ContextoOperativo,
): Promise<Respuesta<readonly CajaFuerteParaLaPantalla[]>> {
  const sucursal = await laSucursal(contexto);
  if (!sucursal.ok) return sucursal;
  return cargarLasCajasFuertes(dependencias, contexto, sucursal.dato);
}

export function crearLaCajaFuerteDeLaSucursal(pedido: unknown) {
  return conLaEmpresa(async (contexto) => {
    const sucursal = await laSucursal(contexto);
    if (!sucursal.ok) return sucursal;
    return crearLaCajaFuerte(dependencias, contexto, sucursal.dato, pedido);
  });
}

export function ponerElSaldoInicialDeLaCajaFuerte(pedido: unknown) {
  return conLaEmpresa((contexto) => ponerElSaldoInicial(dependencias, contexto, pedido));
}

export function traspasarLaCajaFuerte(pedido: unknown) {
  return conLaEmpresa((contexto) => traspasarConLaCajaFuerte(dependencias, contexto, pedido));
}
