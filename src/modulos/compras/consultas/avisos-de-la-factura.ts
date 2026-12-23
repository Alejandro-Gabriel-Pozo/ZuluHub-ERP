import { exigirSucursal } from "../../../capacidades/permisos/alcance";
import { sucursalId } from "../../../primitivas/identificadores/marca";
import { err } from "../../../primitivas/resultado/resultado";
import {
  avisosDeLaFactura,
  type AvisosDeLaFactura,
  type LineaParaAvisar,
} from "../dominio/avisos-de-la-factura";
import { esUuid } from "../persistencia/filas";
import { NIVELES_DE_RECEPCION_INMEDIATA } from "../persistencia/repositorio-de-recepciones";
import { type Lector, type RDeConsulta } from "./comun";

export type { AvisosDeLaFactura };

export function armarConsultasDeAvisosDeLaFactura(leer: Lector) {
  return {
    /**
     * Los avisos de la factura que se está cargando sobre una compra ya recibida (DEC-COM-212): solo dos sí/no, ningún importe ni cantidad. Acción `comprobantes_de_proveedor.registrar` (la de cargarla). `null` si la compra no
     * existe, es de otra empresa, no es una compra recibida del atajo, está anulada o la sucursal queda fuera del alcance (indistinguibles). No escribe ni frena.
     */
    avisosAlCargarLaFactura(
      contexto: Parameters<Lector>[0],
      entrada: Readonly<{ recepcionId: string; lineas: readonly LineaParaAvisar[] }>,
    ): Promise<RDeConsulta<AvisosDeLaFactura | null>> {
      if (!esUuid(entrada.recepcionId)) return Promise.resolve(err("IDENTIFICADOR_INVALIDO"));
      return leer(contexto, ["comprobantes_de_proveedor.registrar"], async (tx) => {
        const recepcion = await tx.recepciones.obtener(contexto.empresaId, entrada.recepcionId);
        if (
          recepcion === null ||
          recepcion.estado === "ANULADA" ||
          !recepcion.esAtajo ||
          !(NIVELES_DE_RECEPCION_INMEDIATA as readonly string[]).includes(recepcion.nivel)
        ) {
          return null;
        }
        const alcance = exigirSucursal(
          await tx.autorizacion.sucursalesDelActor(contexto),
          sucursalId(recepcion.sucursalId),
        );
        if (!alcance.ok) return null;
        // El renglón es la posición en la compra, la misma numeración que usa el alta de la factura.
        const lineas = await tx.recepciones.lineasDe(contexto.empresaId, recepcion.id);
        return avisosDeLaFactura(entrada.lineas, new Map(lineas.map((l, i) => [i + 1, l])));
      });
    },
  };
}
