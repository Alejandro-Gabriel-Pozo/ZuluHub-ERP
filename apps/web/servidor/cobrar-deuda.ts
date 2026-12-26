import "server-only";
import { errorDeCodigo, type Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  buscarDeudores,
  buscarElCobro,
  previsualizarLaDeuda,
  cobrarLaDeuda,
  cobroRecienteDelCliente,
  hojaDeCobrarDeuda,
  type BusquedaDeDeudores,
  type DependenciasDeCobrarDeudaWeb,
  type DeudaCobradaParaLaPantalla,
  type HojaDeCobrarDeudaParaLaPantalla,
} from "../../../src/composicion/cobrar-deuda-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { ofertaConNombreDelPermiso } from "./permisos-de-la-persona";
import { dependenciasDeSesion } from "./sesion";
import { sucursalDelPedido } from "./sucursal-elegida";

/**
 * «Cobrar deuda» (DEC-CCL-030): resuelve QUIÉN y DÓNDE (la sesión, la empresa y la sucursal de la barra, validada contra el alcance; nunca lo que diga el navegador) y llama a
 * `src/composicion/cobrar-deuda-web.ts`. Los permisos los exige cada caso de uso. Cobrar escribe dinero: la clave de idempotencia la genera la pantalla y la repite en cada reintento.
 */
export type { BusquedaDeDeudores, DeudaCobradaParaLaPantalla, HojaDeCobrarDeudaParaLaPantalla };

const dependencias: DependenciasDeCobrarDeudaWeb = {
  cobranza: () => web.cobranzaACuenta(),
  lecturas: () => web.lecturasDeCobrarDeuda(),
  cajas: () => web.consultasDeVentas(),
  respuesta: dependenciasDeSesion.respuesta,
};

export function leerLosDeudores(
  contexto: ContextoOperativo,
  texto: string,
): Promise<Respuesta<BusquedaDeDeudores>> {
  return buscarDeudores(dependencias, contexto, texto);
}

/** La hoja del cliente en la sucursal de la barra. Sin sucursal efectiva es el genérico: nunca se asume «todas». */
export async function leerLaHojaDeLaDeuda(
  contexto: ContextoOperativo,
  clienteId: string,
): Promise<Respuesta<HojaDeCobrarDeudaParaLaPantalla>> {
  const sucursal = await sucursalDelPedido(contexto);
  if (!sucursal.ok) return sucursal;
  if (sucursal.dato.efectiva === "") {
    return { ok: false, error: errorDeCodigo("CAJA_ACCION_NO_PERMITIDA") };
  }
  return hojaDeCobrarDeuda(dependencias, contexto, sucursal.dato.efectiva, clienteId);
}

export function cobrarDeudaDelCliente(
  pedido: unknown,
): Promise<Respuesta<DeudaCobradaParaLaPantalla>> {
  return conLaEmpresa((contexto) => cobrarLaDeuda(dependencias, contexto, pedido));
}

/** Lo que exige cobrar: cobrar a cuenta y registrar el ingreso en la caja. Con alguno que falte, cuál pedir (DEC-PAN-138). Ocultar no es autorizar. */
export async function permisoParaCobrarDeuda(
  contexto: ContextoOperativo,
): Promise<Readonly<{ puede: boolean; motivo: string | null }>> {
  for (const accion of [
    "cuenta_corriente.cobrar_a_cuenta",
    "ingresos_de_dinero.registrar",
  ] as const) {
    const oferta = await ofertaConNombreDelPermiso(contexto, accion);
    if (!oferta.permitida) return { puede: false, motivo: oferta.motivo };
  }
  return { puede: true, motivo: null };
}

export function previsualizarDeudaDelCliente(pedido: unknown) {
  return conLaEmpresa((contexto) => previsualizarLaDeuda(dependencias, contexto, pedido));
}

export function buscarCobroDelCliente(pedido: unknown) {
  return conLaEmpresa((contexto) => buscarElCobro(dependencias, contexto, pedido));
}

export function cobroRecienteDeLaDeuda(pedido: unknown) {
  return conLaEmpresa((contexto) => cobroRecienteDelCliente(dependencias, contexto, pedido));
}

/** Lo que exige abrir cada pantalla: con eso se dice qué permiso pedir (DEC-PAN-138). */
export const PERMISOS_PARA_BUSCAR_DEUDORES = ["cuenta_corriente.cobrar_a_cuenta"] as const;
export const PERMISOS_PARA_VER_LA_DEUDA = [
  "cuenta_corriente.cobrar_a_cuenta",
  "ventas.ver",
] as const;
