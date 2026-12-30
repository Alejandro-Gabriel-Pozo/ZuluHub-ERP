import type { ComprobanteSinConfirmar } from "../persistencia/repositorio-de-confirmaciones-fiscales";
import { ok } from "../../../primitivas/resultado/resultado";
import { type Lector, type RDeConsulta } from "./comun";

export type { ComprobanteSinConfirmar };

/** Cuántos se muestran; al confirmarlos salen de la lista y entran los que siguen. */
const LIMITE = 100;

export function armarConsultasDeDatosFiscales(leer: Lector) {
  return {
    /** Lo cargado sin datos fiscales confirmados y pendiente de confirmar (DEC-COM-272). Con el permiso de confirmar (gerente y administrador) y solo del alcance de quien pide. */
    comprobantesSinConfirmar(
      contexto: Parameters<Lector>[0],
    ): Promise<RDeConsulta<readonly ComprobanteSinConfirmar[]>> {
      return leer(contexto, ["compras.corregir"], async (tx) =>
        ok(
          await tx.confirmacionesFiscales.pendientes(
            contexto.empresaId,
            await tx.autorizacion.sucursalesDelActor(contexto),
            contexto.personaId,
            LIMITE,
          ),
        ),
      ).then((r) => (r.ok ? r.valor : r));
    },
  };
}
