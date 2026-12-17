import type { ClaveAccion } from "../../../capacidades/modulos/catalogo";
import { exigirAcciones } from "../../../capacidades/permisos/exigir";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ObjetivoDeAdjunto } from "../persistencia/repositorio-de-adjuntos";
import type { ConAlmacen } from "../casos-de-uso/adjuntos";
import type {
  DependenciasDeConsultasDeCompras,
  TxDeConsultasDeCompras,
} from "../casos-de-uso/contrato";
import type { ErrorDeCompras } from "../casos-de-uso/errores";
import { exigirAccesoParaVer } from "../casos-de-uso/guarda-de-adjuntos";
import { esUuid } from "../persistencia/filas";
import { type Lector } from "./comun";

/** Lo que se ve de un adjunto en una lista: nunca la clave del objeto ni una URL (la URL sale solo al pedir la descarga, con el permiso ya chequeado). */
export type AdjuntoDeLista = Readonly<{
  adjuntoId: string;
  nombre: string;
  tipo: string;
  tamanoEnBytes: number;
  /** Cuándo se confirmó (ISO 8601). */
  registradoEn: string;
  registradoPor: string;
}>;

export type DescargaDeAdjunto = Readonly<{
  adjuntoId: string;
  nombre: string;
  tipo: string;
  /** Un permiso al portador de 60 segundos: no se registra ni se guarda. */
  url: string;
}>;

/** La acción declarada es la mínima (ver una factura); `guarda-de-adjuntos.ts` suma las del objetivo (gasto, pago). */
const ACCION = ["comprobantes_de_proveedor.ver"] as const;

/**
 * Las consultas de los adjuntos de Compras (0195): la lista de los vigentes de una factura o un pago y la descarga de uno. Ver es como ver la factura (DEC-COM-177 para un gasto repartido); la guarda es
 * `guarda-de-adjuntos.ts`. La descarga firma un GET de 60 s SOLO después de chequear permiso y alcance dentro de la transacción de lectura, con el tipo y el nombre fijados por nosotros.
 */
export function armarConsultasDeAdjuntos(
  leer: Lector,
  d: DependenciasDeConsultasDeCompras & ConAlmacen,
) {
  const lectura = (tx: TxDeConsultasDeCompras, contexto: ContextoOperativo) => ({
    tx,
    contexto,
    exigir: (acciones: readonly [ClaveAccion, ...ClaveAccion[]]) =>
      exigirAcciones(d.reglas, acciones, () => tx.autorizacion.delActor(contexto)) as Promise<
        Resultado<null, ErrorDeCompras>
      >,
  });

  return {
    /** Los adjuntos vigentes de una factura (`COMPROBANTE`) o de un pago (`PAGO`), del más viejo al más nuevo. */
    listarAdjuntos(
      contexto: Parameters<Lector>[0],
      entrada: Readonly<{ objetivo: ObjetivoDeAdjunto }>,
    ) {
      return leer(
        contexto,
        ACCION,
        async (tx): Promise<Resultado<readonly AdjuntoDeLista[], ErrorDeCompras>> => {
          const acceso = await exigirAccesoParaVer(lectura(tx, contexto), entrada.objetivo);
          if (!acceso.ok) return acceso;
          const vigentes = await tx.adjuntosDeCompras.vigentesDe(
            contexto.empresaId,
            entrada.objetivo,
          );
          return ok(
            vigentes.map((a) => ({
              adjuntoId: a.id,
              nombre: a.nombre,
              tipo: a.tipo,
              tamanoEnBytes: a.tamanoEnBytes,
              registradoEn: a.registradoEn.toISOString(),
              registradoPor: a.registradoPor,
            })),
          );
        },
      ).then((r) => (r.ok ? r.valor : r));
    },
    /** La URL firmada (60 s) para bajar un adjunto vigente. El objetivo se saca del adjunto, nunca del pedido: el permiso se mira sobre el objetivo real. */
    descargarAdjunto(contexto: Parameters<Lector>[0], entrada: Readonly<{ adjuntoId: string }>) {
      return leer(
        contexto,
        ACCION,
        async (tx): Promise<Resultado<DescargaDeAdjunto, ErrorDeCompras>> => {
          if (!esUuid(entrada.adjuntoId)) return err("ADJUNTO_NO_ENCONTRADO");
          const adjunto = await tx.adjuntosDeCompras.porId(contexto.empresaId, entrada.adjuntoId);
          if (adjunto === null || adjunto.anulaA !== null) return err("ADJUNTO_NO_ENCONTRADO");
          const acceso = await exigirAccesoParaVer(lectura(tx, contexto), adjunto.objetivo);
          if (!acceso.ok) return acceso;
          if ((await tx.adjuntosDeCompras.espejoDe(contexto.empresaId, adjunto.id)) !== null) {
            return err("ADJUNTO_NO_ENCONTRADO");
          }
          if (d.almacen === undefined) return err("ALMACEN_NO_DISPONIBLE");
          try {
            const url = d.almacen.firmarDescarga({
              clave: adjunto.claveDelObjeto,
              tipoDeContenido: adjunto.tipo,
              nombreParaMostrar: adjunto.nombre,
            });
            return ok({ adjuntoId: adjunto.id, nombre: adjunto.nombre, tipo: adjunto.tipo, url });
          } catch {
            return err("ALMACEN_NO_DISPONIBLE");
          }
        },
      ).then((r) => (r.ok ? r.valor : r));
    },
  };
}
