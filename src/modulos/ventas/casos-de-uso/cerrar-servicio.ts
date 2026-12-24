import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { exigirAlcance, exigirUuid, prepararComando, traducir } from "./comun";
import type { DependenciasDeVentas, TxDeVentas } from "./contrato";
import type { ErrorDeVentas } from "./errores";

type R<S> = Resultado<S, ErrorDeVentas>;

export type EntradaDeCerrarServicio = Readonly<{ servicioId: string }>;
export type SalidaDeCerrarServicio = Readonly<{
  servicioId: string;
  /** `true` si ya estaba cerrado: repetir el pedido no cierra dos veces ni audita otra vez. */
  yaCerrado: boolean;
}>;

/**
 * `cerrarServicio` (SAL-SRV, D3 y D5). Una transacción serializable: guard (`servicio.cerrar`), la empresa opera, el servicio existe y su sucursal está en el alcance de quien pide.
 * Toma la fila del servicio con `FOR UPDATE` y, EN LA MISMA transacción, cuenta las cuentas con ancla (mesas) todavía abiertas de la sucursal: si hay alguna rechaza con
 * `SERVICIO_CON_MESAS_ABIERTAS` y la LISTA, y no cambia nada. Quien abre una mesa a la vez lee el servicio con `FOR SHARE`: gana uno de los dos (o la mesa entra y el cierre la ve, o el
 * cierre gana y la apertura recibe `SERVICIO_NO_ABIERTO`); nunca quedan las dos. Un servicio cerrado no se reabre (D5): repetir devuelve `yaCerrado`. Audita `SERVICIO_CERRADO`.
 */
async function cerrar(
  tx: TxDeVentas,
  dependencias: DependenciasDeVentas,
  contexto: ContextoOperativo,
  entrada: EntradaDeCerrarServicio,
): Promise<R<SalidaDeCerrarServicio>> {
  const persona = await prepararComando(tx, contexto, dependencias.reglas, ["servicio.cerrar"]);
  if (!persona.ok) return persona;
  const { empresaId } = contexto;
  const ids = exigirUuid(entrada.servicioId);
  if (!ids.ok) return ids;
  const servicio = await tx.servicios.obtener(empresaId, entrada.servicioId);
  if (servicio === null) return err("SERVICIO_NO_ENCONTRADO");
  const alcance = await exigirAlcance(tx, contexto, servicio.sucursalId);
  if (!alcance.ok) return alcance;
  if (servicio.estado === "CERRADO") return ok({ servicioId: servicio.id, yaCerrado: true });

  // El bloqueo de la fila ordena este cierre contra quien abre una mesa a la vez. Si ya no es el abierto de la sucursal, otro lo cerró un instante antes.
  const bloqueado = await tx.servicios.abiertoDeLaSucursal(
    empresaId,
    servicio.sucursalId,
    "EXCLUSIVO",
  );
  if (bloqueado === null || bloqueado.id !== servicio.id) {
    return ok({ servicioId: servicio.id, yaCerrado: true });
  }
  const mesas = await tx.servicios.cuentasConAnclaAbiertas(empresaId, servicio.sucursalId);
  if (mesas.length > 0)
    return err({
      error: "SERVICIO_CON_MESAS_ABIERTAS",
      sucursalId: servicio.sucursalId,
      mesas,
    });
  const cerrado = await tx.servicios.cerrar(empresaId, servicio.id, persona.valor, contexto.ahora);
  if (!cerrado) return ok({ servicioId: servicio.id, yaCerrado: true });
  await tx.auditoria.registrar({
    empresaId,
    actorPersonaId: persona.valor,
    accion: "SERVICIO_CERRADO",
    entidad: "servicio_de_sucursal",
    entidadId: servicio.id,
    antes: { estado: "ABIERTO" },
    despues: { estado: "CERRADO", sucursalId: servicio.sucursalId, numero: servicio.numero },
  });
  return ok({ servicioId: servicio.id, yaCerrado: false });
}

export function armarCerrarServicio(dependencias: DependenciasDeVentas) {
  return async function cerrarServicio(
    contexto: ContextoOperativo,
    entrada: EntradaDeCerrarServicio,
  ): Promise<R<SalidaDeCerrarServicio>> {
    const resultado = await dependencias.transacciones.ejecutar({ contexto }, (tx) =>
      cerrar(tx, dependencias, contexto, entrada),
    );
    return traducir(resultado);
  };
}
