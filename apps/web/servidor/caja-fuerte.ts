import "server-only";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  anularElTraspasoDeLaCajaFuerte,
  cargarElHistorialDeCajaFuerte,
  cargarLasCajasFuertes,
  contarLaCajaFuerte,
  crearLaCajaFuerte,
  ponerElSaldoInicial,
  traspasarConLaCajaFuerte,
  type CajaFuerteParaLaPantalla,
  type DependenciasDeCajaFuerteWeb,
  type HistorialParaLaPantalla,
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
  identidad: web.consultasDeIdentidad,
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

export function cargarElHistorialDeLaCajaFuerte(
  contexto: ContextoOperativo,
  cajaFuerteId: string,
  antesDe: Readonly<{ registradoEn: string; id: string }> | null,
): Promise<Respuesta<HistorialParaLaPantalla>> {
  return cargarElHistorialDeCajaFuerte(dependencias, contexto, cajaFuerteId, antesDe);
}

export function contarLaCajaFuerteConElConteo(pedido: unknown) {
  return conLaEmpresa((contexto) => contarLaCajaFuerte(dependencias, contexto, pedido));
}

export function anularElTraspasoDeCajaFuerte(pedido: unknown) {
  return conLaEmpresa((contexto) => anularElTraspasoDeLaCajaFuerte(dependencias, contexto, pedido));
}
