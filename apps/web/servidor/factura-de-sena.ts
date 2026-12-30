import "server-only";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  emitirDesdeSena,
  verSenaAFacturar,
  type DependenciasDeFacturaDeSenaWeb,
} from "../../../src/composicion/factura-de-sena-web";
import type { SenaPorFacturar } from "../../../src/composicion/factura-de-sena";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { conIntentoInmediato } from "./facturacion";
import { sucursalDeTrabajo } from "./reservas";
import { dependenciasDeSesion } from "./sesion";

/** El servidor de «facturar la seña». La empresa y la persona salen de la sesión; la sucursal, del dispositivo; del pedido no viene ningún importe. */
const dependencias: DependenciasDeFacturaDeSenaWeb = {
  factura: web.facturaDeEstadia,
  respuesta: dependenciasDeSesion.respuesta,
};

export async function cargarLaSenaAFacturar(
  contexto: ContextoOperativo,
  pedido: unknown,
): Promise<Respuesta<SenaPorFacturar>> {
  const sucursal = await sucursalDeTrabajo(contexto);
  return sucursal.ok ? verSenaAFacturar(dependencias, contexto, sucursal.dato, pedido) : sucursal;
}

/** Idempotente por la clave de la pantalla; después pide el intento inmediato de ARCA, como las otras emisiones. */
export function emitirLaFacturaDeLaSena(
  pedido: unknown,
): Promise<Respuesta<Readonly<{ comprobanteId: string; yaExistia: boolean }>>> {
  return conLaEmpresa(async (contexto) => {
    const sucursal = await sucursalDeTrabajo(contexto);
    if (!sucursal.ok) return sucursal;
    return conIntentoInmediato(
      contexto,
      await emitirDesdeSena(dependencias, contexto, sucursal.dato, pedido),
    );
  });
}
