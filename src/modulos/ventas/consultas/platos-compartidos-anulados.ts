import { exigirSucursal } from "../../../capacidades/permisos/alcance";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { comprobarQueOpera } from "../../../contexto/estados";
import { esUuidCanonico, sucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { fechaCivilDesdeTexto } from "../../../primitivas/tiempo/fecha-civil";
import { cargarEstadosDeLaEmpresa } from "../../empresas/publico";
import { quedaOtraParteEnPie } from "../casos-de-uso/platos-compartidos";
import type { DependenciasDeConsultasDeVentas, TxDeConsultasDeVentas } from "./contrato";
import { DECLARACIONES_DE_PLATOS_COMPARTIDOS_ANULADOS } from "./declaraciones";

/** Un plato que hay que mirar: se anuló el ticket de una parte y otra parte sigue en pie. */
export type PlatoCompartidoAnulado = Readonly<{
  id: string;
  ticketId: string;
  numero: number;
  producto: string;
}>;

async function listar(
  tx: TxDeConsultasDeVentas,
  contexto: ContextoOperativo,
  d: Pick<DependenciasDeConsultasDeVentas, "reglas">,
  entrada: Readonly<{ sucursalId: string; fecha: string }>,
) {
  const permiso = await exigirAccion(
    d.reglas,
    DECLARACIONES_DE_PLATOS_COMPARTIDOS_ANULADOS.platosCompartidosAnulados.accion,
    () => tx.autorizacion.delActor(contexto),
  );
  if (!permiso.ok) return permiso;
  const opera = comprobarQueOpera(
    contexto.empresaId,
    await cargarEstadosDeLaEmpresa(tx, contexto.empresaId),
  );
  if (!opera.ok) return opera;
  if (!esUuidCanonico(entrada.sucursalId)) return err("IDENTIFICADOR_INVALIDO" as const);
  const sucursal = sucursalId(entrada.sucursalId);
  const enAlcance = exigirSucursal(await tx.autorizacion.sucursalesDelActor(contexto), sucursal);
  if (!enAlcance.ok) return enAlcance;
  const fecha = fechaCivilDesdeTexto(entrada.fecha);
  if (!fecha.ok) return err("IDENTIFICADOR_INVALIDO" as const);
  const lineas = await tx.lecturasDeVentas.lineasCopiadasDeTicketsAnulados(
    contexto.empresaId,
    sucursal,
    fecha.valor,
  );
  const compartidos = await tx.cuentas.partesCompartidas(
    contexto.empresaId,
    lineas.map((l) => l.lineaId),
  );
  // Una fila por plato y por ticket: dos partes del mismo plato en la misma cuenta son un solo caso.
  const casos = new Map<string, PlatoCompartidoAnulado>();
  for (const l of lineas) {
    const plato = compartidos.get(l.lineaId);
    if (plato === undefined || !plato.partes.some((p) => p.controlaStock)) continue;
    if (!quedaOtraParteEnPie(plato, l.lineaId)) continue;
    const id = `${l.cuentaId}:${plato.raizId}`;
    casos.set(id, { id, ticketId: l.ticketId, numero: l.numero, producto: l.producto });
  }
  return ok([...casos.values()]);
}

type ErrorDeListar = Extract<Awaited<ReturnType<typeof listar>>, { ok: false }>["error"];

/**
 * Los platos compartidos de los tickets anulados en el día (DEC-STK-031, «listame esos casos»): el plato quedó (o va a quedar) descontado por la parte que sigue en pie, así que si la parte anulada se vuelve a
 * vender se descuenta dos veces y se corrige con un ajuste. No sabe si se volvió a vender: la venta nueva no guarda de dónde vino. Solo lee, con `stock.ver` y en una sucursal del alcance.
 * Vive aparte de `crearConsultasDeVentas` porque ese archivo está en su tope de líneas.
 */
export function crearConsultaDePlatosCompartidosAnulados(
  d: Pick<DependenciasDeConsultasDeVentas, "transacciones" | "reglas">,
) {
  return {
    /** El número y la ficha del ticket de cada venta pedida (para «Ventas sin descontar»): `stock.ver` y solo de sucursales del alcance. */
    ticketsDeLosEjemplares: (
      contexto: ContextoOperativo,
      entrada: Readonly<{ ejemplares: readonly string[] }>,
    ) =>
      d.transacciones.ejecutar(
        { contexto, aislamiento: "read committed", soloLectura: true },
        async (tx) => {
          const permiso = await exigirAccion(
            d.reglas,
            DECLARACIONES_DE_PLATOS_COMPARTIDOS_ANULADOS.ticketsDeLosEjemplares.accion,
            () => tx.autorizacion.delActor(contexto),
          );
          if (!permiso.ok) return permiso;
          const alcance = await tx.autorizacion.sucursalesDelActor(contexto);
          const leidos = await tx.lecturasDeVentas.ticketsDeEjemplares(
            contexto.empresaId,
            entrada.ejemplares,
          );
          return ok(leidos.filter((t) => exigirSucursal(alcance, sucursalId(t.sucursalId)).ok));
        },
      ),
    platosCompartidosAnulados: (
      contexto: ContextoOperativo,
      entrada: Readonly<{ sucursalId: string; fecha: string }>,
    ) =>
      d.transacciones.ejecutar(
        { contexto, aislamiento: "read committed", soloLectura: true },
        (tx): Promise<Resultado<readonly PlatoCompartidoAnulado[], ErrorDeListar>> =>
          listar(tx, contexto, d, entrada),
      ),
  };
}
