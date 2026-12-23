import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import {
  leerElPedidoDeAjustarElPrecio,
  leerElPedidoDeCopiarElPrecio,
  leerElPedidoDeQuitarElPrecio,
} from "./entradas-del-precio";
import { accionDeReservas, traducirErrorAlModificarLaEstadia } from "./errores-de-reservas";
import type { DependenciasDeReservasWeb } from "./reservas-web-listas";
import { esEstadiaDeLaSucursal, siEsDeLaSucursal } from "./reservas-web-pertenencia";

/**
 * «Editar», «Quitar» y «Copiar» el precio de una noche desde la ficha de la reserva. El permiso, la concurrencia y la repetición son del caso de uso: el concepto que se vio hace de versión (otra
 * pestaña que ya lo cambió recibe «Los datos cambiaron mientras los mirabas…») y la clave que liga la página vuelve inocuo un doble envío. Acá solo se comprueba la forma y la sucursal.
 */
type Hecho = Readonly<{ estadiaId: string }>;

function sobreLaEstadia<P extends Readonly<{ estadiaId: string }>>(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
  leerElPedido: (
    crudo: unknown,
  ) => Readonly<{ ok: true; valor: P }> | Readonly<{ ok: false; error: unknown }>,
  hacer: (
    pedido: P,
  ) => Promise<Readonly<{ ok: true; valor: unknown }> | Readonly<{ ok: false; error: unknown }>>,
): Promise<Respuesta<Hecho>> {
  return accionDeReservas(
    d.respuesta,
    sucursalId,
    crudo,
    leerElPedido,
    (p) =>
      siEsDeLaSucursal(
        [() => esEstadiaDeLaSucursal(d, contexto, sucursalId, p.estadiaId)],
        async () => {
          const r = await hacer(p);
          return r.ok ? { ok: true as const, valor: { estadiaId: p.estadiaId } } : r;
        },
      ),
    (s) => s as Hecho,
    traducirErrorAlModificarLaEstadia,
  );
}

/** Cambia los importes de los conceptos de una noche, con motivo. Solo viajan los que cambiaron; si ninguno cambió no hay nada que hacer. */
export function ajustarElPrecio(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<Hecho>> {
  return sobreLaEstadia(d, contexto, sucursalId, crudo, leerElPedidoDeAjustarElPrecio, (p) =>
    p.cambios.length === 0
      ? Promise.resolve({ ok: true as const, valor: null })
      : d.casosDeUso().ajustarPrecio(contexto, p),
  );
}

/** Quita el precio de una noche (todos sus conceptos), con motivo. */
export function quitarElPrecio(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<Hecho>> {
  return sobreLaEstadia(d, contexto, sucursalId, crudo, leerElPedidoDeQuitarElPrecio, (p) =>
    d.casosDeUso().quitarRenglones(contexto, p),
  );
}

/** Copia el precio de una noche a las que no tienen. No manda tarifa: copiar un precio que no salió de la tarifa pide el permiso de ajustar. */
export function copiarElPrecio(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<Hecho>> {
  return sobreLaEstadia(d, contexto, sucursalId, crudo, leerElPedidoDeCopiarElPrecio, (p) =>
    d.casosDeUso().copiarPrecioPactado(contexto, p),
  );
}
