import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { crearDirectorioDePartes, type ClienteParecido } from "../../clientes/publico";
import { esLaMismaPersona } from "../dominio/misma-persona";
import type { Estadia } from "../persistencia/repositorio-de-estadias";
import type { DependenciasDeReservas, TxDeReservas } from "./contrato";

/**
 * «Avisá fichas parecidas, sin vincular sola» (dueño; DEC-RES-152): al cobrar sin cliente y sin documento argentino, las fichas de cliente con el mismo teléfono, email o nombre que el huésped. Las ve solo
 * quien puede ver clientes (sin el permiso, la lista viene vacía y el cobro arma la ficha como siempre). Es la MISMA regla para ofrecerlas en la pantalla y para aceptar la elegida al cobrar.
 */
export async function fichasParecidasEnTx(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  reglas: DependenciasDeReservas["reglas"],
  estadia: Estadia,
): Promise<readonly ClienteParecido[]> {
  // Con documento argentino manda el documento; la estadía no guarda el país de un pasaporte.
  const porDocumento =
    estadia.documentoTipo !== null &&
    estadia.documentoNumero !== null &&
    estadia.documentoTipo !== "PASAPORTE";
  if (porDocumento) return [];
  const permiso = await exigirAccion(reglas, "partes.ver", () =>
    tx.autorizacion.delActor(contexto),
  );
  if (!permiso.ok) return [];
  return crearDirectorioDePartes().clientesParecidos(tx, contexto.empresaId, {
    nombre: estadia.titular,
    telefono: estadia.telefono,
    email: estadia.email,
  });
}

/** Las de una estadía que todavía no tiene cliente propio ni uno de la misma persona en otra habitación de la reserva: en esos casos no hay nada que elegir. */
export async function fichasParaElegirEnTx(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  reglas: DependenciasDeReservas["reglas"],
  estadia: Estadia,
): Promise<readonly ClienteParecido[]> {
  if (estadia.parteId !== null) return [];
  const habitaciones =
    estadia.reservaId === null
      ? []
      : await tx.estadias.delaReserva(contexto.empresaId, estadia.reservaId);
  if (habitaciones.some((h) => h.parteId !== null && esLaMismaPersona(h, estadia))) return [];
  return fichasParecidasEnTx(tx, contexto, reglas, estadia);
}
