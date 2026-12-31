import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  cerrarElPedidoDePago,
  fichaDelPedidoDePago,
  listarLosPedidosDePago,
  enviarLosDatosDeTransferencia,
  reenviarElPedidoDePago,
  marcarElPedidoPorOtroMedio,
  reintentarElAviso,
  type DependenciasDePedidosDePagoWeb,
  type PedidoParaLaFicha,
  type PedidoParaLaLista,
} from "../../../src/composicion/pedidos-de-pago-web";
import { anularElPedidoDePago } from "../../../src/composicion/anular-pedido-de-pago-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import type { ResultadoDeAnularPedido } from "../ui/plantillas/compras/pedidos-de-pago/HojaDeAnularPedido.cliente";
import type { ResultadoDeCerrarPedido } from "../ui/plantillas/compras/pedidos-de-pago/HojaDeCerrarPedido.cliente";
import { rutaDelPedidoDePago } from "../ui/plantillas/compras/rutas-de-compras";
import type { ResultadoDeReenviarPedido } from "../ui/plantillas/compras/pedidos-de-pago/BotonDeReenviarPedido.cliente";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { textoDe } from "./formularios-de-caja";
import { diciendoElPermiso, permisosDeLaPersona } from "./permisos-de-la-persona";
import { dependenciasDeSesion } from "./sesion";

/** «Pedidos de pago»: fina (ADR-015). La empresa y quién actúa salen de la SESIÓN; el pedido se liga con `.bind`; permiso, alcance y repetición los decide el servidor. Leer NO escribe. */
const dependencias: DependenciasDePedidosDePagoWeb = {
  casosDeUso: web.casosDeUsoDeCompras,
  consultas: web.consultasDeCompras,
  respuesta: dependenciasDeSesion.respuesta,
};

export function cargarLosPedidosDePago(
  contexto: ContextoOperativo,
): Promise<Respuesta<readonly PedidoParaLaLista[]>> {
  return listarLosPedidosDePago(dependencias, contexto).then((r) =>
    diciendoElPermiso(contexto, r, "pedidos_de_pago.ver"),
  );
}

export function cargarElPedidoDePago(
  contexto: ContextoOperativo,
  pedidoId: string,
): Promise<Respuesta<PedidoParaLaFicha>> {
  return fichaDelPedidoDePago(dependencias, contexto, pedidoId).then((r) =>
    diciendoElPermiso(contexto, r, "pedidos_de_pago.ver"),
  );
}

/** Si se ofrecen «Anular» y «Cerrar pedido» (la misma acción, DEC-COM-205). Solo ayuda para mostrar. */
export async function puedeAnularPedidos(contexto: ContextoOperativo): Promise<boolean> {
  const permisos = await permisosDeLaPersona(contexto);
  return permisos !== null && permisos.acciones.includes("pedidos_de_pago.anular");
}

export async function cerrarElPedidoDesdeSuFicha(
  pedidoId: string,
): Promise<ResultadoDeCerrarPedido> {
  const r = await conLaEmpresa(async (contexto) =>
    diciendoElPermiso(
      contexto,
      await cerrarElPedidoDePago(dependencias, contexto, { pedidoId }),
      "pedidos_de_pago.anular",
    ),
  );
  if (!r.ok) return { error: r.error };
  revalidatePath(rutaDelPedidoDePago(pedidoId));
  redirect(rutaDelPedidoDePago(pedidoId));
}

export async function anularElPedidoDesdeSuFicha(
  pedidoId: string,
  datos: FormData,
): Promise<ResultadoDeAnularPedido> {
  const r = await conLaEmpresa(async (contexto) =>
    diciendoElPermiso(
      contexto,
      await anularElPedidoDePago(
        { casosDeUso: web.casosDeUsoDeCompras, respuesta: dependenciasDeSesion.respuesta },
        contexto,
        { pedidoId, motivo: textoDe(datos, "motivo") },
      ),
      "pedidos_de_pago.anular",
    ),
  );
  return r.ok
    ? { estado: "HECHO", ruta: rutaDelPedidoDePago(pedidoId) }
    : { estado: "ERROR", error: r.error };
}

/** Si se ofrece «Reenviar» (la acción de pedir pagos). Solo ayuda para mostrar. */
export async function puedeReenviarPedidos(contexto: ContextoOperativo): Promise<boolean> {
  const permisos = await permisosDeLaPersona(contexto);
  return permisos !== null && permisos.acciones.includes("pedidos_de_pago.enviar");
}

export async function reenviarElPedidoDesdeSuFicha(
  pedidoId: string,
  numeroRebotado: number,
): Promise<ResultadoDeReenviarPedido> {
  const r = await conLaEmpresa(async (contexto) =>
    diciendoElPermiso(
      contexto,
      await reenviarElPedidoDePago(dependencias, contexto, { pedidoId, numeroRebotado }),
      "pedidos_de_pago.enviar",
    ),
  );
  if (!r.ok) return { error: r.error };
  revalidatePath(rutaDelPedidoDePago(pedidoId));
  redirect(rutaDelPedidoDePago(pedidoId));
}

/** Si se ofrece «Enviar los datos de transferencia» (el permiso de la cuenta). Solo ayuda para mostrar. */
export async function puedeEnviarLosDatos(contexto: ContextoOperativo): Promise<boolean> {
  const permisos = await permisosDeLaPersona(contexto);
  return permisos !== null && permisos.acciones.includes("cuentas_bancarias.gestionar");
}

export async function enviarLosDatosDesdeSuFicha(
  pedidoId: string,
): Promise<ResultadoDeReenviarPedido> {
  const r = await conLaEmpresa(async (contexto) =>
    diciendoElPermiso(
      contexto,
      await enviarLosDatosDeTransferencia(dependencias, contexto, { pedidoId }),
      "cuentas_bancarias.gestionar",
    ),
  );
  if (!r.ok) return { error: r.error };
  revalidatePath(rutaDelPedidoDePago(pedidoId));
  return { error: null, hecho: true };
}

export async function reintentarElAvisoDesdeSuFicha(
  pedidoId: string,
  avisoId: string,
): Promise<ResultadoDeReenviarPedido> {
  const r = await conLaEmpresa(async (contexto) =>
    diciendoElPermiso(
      contexto,
      await reintentarElAviso(dependencias, contexto, { avisoId }),
      "pedidos_de_pago.enviar",
    ),
  );
  if (!r.ok) return { error: r.error };
  revalidatePath(rutaDelPedidoDePago(pedidoId));
  return { error: null, hecho: true };
}

export async function marcarPorOtroMedioDesdeSuFicha(
  pedidoId: string,
): Promise<ResultadoDeReenviarPedido> {
  const r = await conLaEmpresa(async (contexto) =>
    diciendoElPermiso(
      contexto,
      await marcarElPedidoPorOtroMedio(dependencias, contexto, { pedidoId }),
      "pedidos_de_pago.enviar",
    ),
  );
  if (!r.ok) return { error: r.error };
  revalidatePath(rutaDelPedidoDePago(pedidoId));
  redirect(rutaDelPedidoDePago(pedidoId));
}
