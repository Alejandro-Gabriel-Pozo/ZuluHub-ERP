import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { Resultado } from "../primitivas/resultado/resultado";
import {
  leerElPedidoDeAjustarElPrecio,
  leerElPedidoDeCopiarElPrecio,
  leerElPedidoDeDarLaCortesia,
  leerElPedidoDePonerElPrecio,
  leerElPedidoDeQuitarElPrecio,
  leerElPedidoDeVerElReparto,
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

/**
 * Regala UNA noche, con motivo (`estadias.dar_cortesia`). Si la noche tiene precio, sus conceptos pasan a cero; si no lo tiene, se pacta en cero solo esa noche. En los dos casos queda la misma
 * constancia: quién, cuándo y por qué.
 */
export function darLaCortesia(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<Hecho>> {
  return sobreLaEstadia(d, contexto, sucursalId, crudo, leerElPedidoDeDarLaCortesia, (p) =>
    p.renglonIds.length === 0
      ? d.casosDeUso().pactarPrecio(contexto, {
          id: p.id,
          estadiaId: p.estadiaId,
          noche: p.noche,
          total: "0",
          motivoDeCortesia: p.motivo,
        })
      : d.casosDeUso().ajustarPrecio(contexto, {
          id: p.id,
          estadiaId: p.estadiaId,
          cambios: p.renglonIds.map((renglonId) => ({
            renglonId,
            importe: "0",
            motivoDeCortesia: p.motivo,
          })),
          motivo: p.motivo,
        }),
  );
}

/**
 * «Poner precio» a las noches que no lo tienen, con una tarifa (`estadias.pactar_precio`) o con un total escrito a mano (`estadias.ajustar_precio`), que el servidor reparte con el resto en la última
 * y anota como alojamiento. Si mientras tanto otra persona les puso precio, o la tarifa ya da otro total que el que se vio, sale «Los datos cambiaron mientras los mirabas…» y no se escribe nada.
 */
export function ponerElPrecio(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<Hecho>> {
  return sobreLaEstadia(d, contexto, sucursalId, crudo, leerElPedidoDePonerElPrecio, async (p) => {
    const hecho = await d.casosDeUso().pactarPrecio(contexto, p);
    return !hecho.ok && hecho.error === "SIN_NOCHES_SIN_PRECIO"
      ? { ok: false as const, error: "VERSION_DESACTUALIZADA" }
      : hecho;
  });
}

/** El reparto de un total escrito a mano, antes de guardar. Solo lee. */
export function verElReparto(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<RepartoVisto>> {
  return accionDeReservas(
    d.respuesta,
    sucursalId,
    crudo,
    leerElPedidoDeVerElReparto,
    (p) =>
      siEsDeLaSucursal(
        [() => esEstadiaDeLaSucursal(d, contexto, sucursalId, p.estadiaId)],
        async (): Promise<Resultado<RepartoVisto, unknown>> => {
          const r = await d.consultas().repartoDelPrecioAMano(contexto, p);
          if (r.ok) return { ok: true as const, valor: { tipo: "REPARTO" as const, ...r.valor } };
          // Alguna noche quedaría en $ 0: no es un error del pedido, la ventana dice cómo se hace.
          if (r.error === "CORTESIA_SIN_MOTIVO") {
            return { ok: true as const, valor: { tipo: "CERO" as const } };
          }
          return r.error === "SIN_NOCHES_SIN_PRECIO"
            ? { ok: false as const, error: "VERSION_DESACTUALIZADA" }
            : r;
        },
      ),
    (s) => s,
    traducirErrorAlModificarLaEstadia,
  );
}

export type RepartoVisto =
  | Readonly<{
      tipo: "REPARTO";
      noches: readonly Readonly<{ noche: string; total: string }>[];
      total: string;
    }>
  | Readonly<{ tipo: "CERO" }>;
