import { accionesDeCaso } from "../../../capacidades/permisos/declaracion";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { esUuid } from "../dominio/identificadores";
import type { ConAlmacen } from "./adjuntos";
import { autorizar, exigirAlcanceDeTodas, traducir } from "./comun";
import type { DependenciasDeCompras } from "./contrato";
import { DECLARACIONES } from "./declaraciones";
import type { ErrorDeCompras } from "./errores";

/**
 * BAJAR UN ARCHIVO RECIBIDO POR CORREO (0280). Pide ver pedidos Y pagar (los comprobantes los ve quien paga) y alcance sobre TODAS las sucursales. El archivo tiene que ser de la empresa del contexto y de la respuesta (o correo) que dice la pantalla; uno
 * ajeno, rechazado o inexistente es `ADJUNTO_NO_ENCONTRADO`. Queda registrado quién la pidió y cuándo, en la misma transacción. La URL vale 60 s, sale como descarga con el tipo que el servidor VERIFICÓ al guardarlo (nunca el que dijo el remitente) y no se
 * guarda ni se registra.
 */
export function armarDescargarAdjuntoRecibido(dependencias: DependenciasDeCompras & ConAlmacen) {
  return async function descargarAdjuntoRecibido(
    contexto: ContextoOperativo,
    entrada: Readonly<{ respuestaId: string; adjuntoId: string }>,
  ): Promise<Resultado<Readonly<{ url: string }>, ErrorDeCompras>> {
    const { empresaId, personaId } = contexto;
    if (personaId === null) return err("SIN_PERMISO");
    if (!esUuid(entrada.adjuntoId) || !esUuid(entrada.respuestaId)) {
      return err("ADJUNTO_NO_ENCONTRADO");
    }
    const { almacen } = dependencias;
    if (almacen === undefined) return err("ALMACEN_NO_DISPONIBLE");
    return traducir(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<Resultado<Readonly<{ url: string }>, ErrorDeCompras>> => {
          const permiso = await autorizar(
            tx,
            contexto,
            dependencias.reglas,
            accionesDeCaso(DECLARACIONES.descargarAdjuntoRecibido),
          );
          if (!permiso.ok) return permiso;
          const alcance = await exigirAlcanceDeTodas(tx, contexto);
          if (!alcance.ok) return alcance;
          const adjunto = await tx.adjuntosDeRespuesta.obtener(empresaId, entrada.adjuntoId);
          if (
            adjunto === null ||
            adjunto.origenId !== entrada.respuestaId.toLowerCase() ||
            adjunto.clave === null ||
            adjunto.tipo === null
          ) {
            return err("ADJUNTO_NO_ENCONTRADO");
          }
          let url: string;
          try {
            url = almacen.firmarDescarga({
              clave: adjunto.clave,
              tipoDeContenido: adjunto.tipo,
              nombreParaMostrar: adjunto.nombre,
            });
          } catch {
            return err("ALMACEN_NO_DISPONIBLE");
          }
          await tx.auditoria.registrar({
            empresaId,
            actorPersonaId: personaId,
            accion: "ADJUNTO_DE_RESPUESTA_DESCARGADO",
            entidad: "adjunto_de_respuesta",
            entidadId: adjunto.id,
            despues: { origen: adjunto.origenId },
          });
          return ok({ url });
        },
      ),
    );
  };
}
