import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { Trabajos } from "../../../puertos/trabajos";
import type { Transacciones } from "../../../puertos/transacciones";
import type { AutenticidadDeRespuesta } from "../dominio/autenticidad-de-respuesta";
import {
  asuntoRecibido,
  cuerpoRecibido,
  idDelCorreoDesdeTexto,
  remitenteDesdeCabecera,
} from "../dominio/respuesta-recibida";
import type { TxDeCompras } from "./contrato";
import {
  claveDelGuardadoDeAdjuntos,
  TRABAJO_GUARDAR_ADJUNTOS_DE_RESPUESTA,
} from "./guardar-adjuntos-de-respuesta";

/**
 * EL CORREO QUE LLEGA SIN DIRECCIÓN DE PEDIDO (0280; dueño, 25/12/2026: también se guarda). Solo lo llama la composición de un despliegue de UNA empresa, con el contexto de sistema de ella, después de verificar la firma y que vino a su dominio: no hay
 * persona. Normaliza lo de afuera, lo inserta una sola vez (mismo `email_id`, una fila), audita y deja encargada la bajada de sus adjuntos en la misma transacción. No registra pagos ni asigna nada.
 */
export type TxDelCorreoSinPedido = Pick<TxDeCompras, "correosSinPedido" | "auditoria"> &
  Readonly<{ trabajos?: Trabajos | undefined }>;

export function crearIngestaDeCorreoSinPedido(
  d: Readonly<{ transacciones: Transacciones<TxDelCorreoSinPedido> }>,
) {
  return async function ingerirCorreoSinPedido(
    contexto: ContextoOperativo,
    entrada: Readonly<{
      emailId: string;
      de: string;
      asunto: string | null;
      cuerpo: string | null;
      autenticidad?: AutenticidadDeRespuesta;
      recibidaEn: Date;
    }>,
  ): Promise<
    Resultado<
      Readonly<{ yaExistia: boolean }>,
      "ID_DEL_CORREO_INVALIDO" | "REMITENTE_INVALIDO" | "BASE_NO_DISPONIBLE"
    >
  > {
    const { empresaId } = contexto;
    const emailId = idDelCorreoDesdeTexto(entrada.emailId);
    if (!emailId.ok) return emailId;
    const remitente = remitenteDesdeCabecera(entrada.de);
    if (!remitente.ok) return remitente;
    const autenticidad = entrada.autenticidad ?? "DESCONOCIDA";
    const r = await d.transacciones.ejecutar({ contexto }, async (tx) => {
      const hecho = await tx.correosSinPedido.insertar(empresaId, {
        mensajeExterno: emailId.valor,
        remitente: remitente.valor,
        asunto: asuntoRecibido(entrada.asunto),
        cuerpo: cuerpoRecibido(entrada.cuerpo),
        autenticidad,
        recibidaEn: entrada.recibidaEn,
      });
      if (!hecho.creado || hecho.id === null) return ok({ yaExistia: true });
      await tx.trabajos?.encolar({
        empresaId,
        tipo: TRABAJO_GUARDAR_ADJUNTOS_DE_RESPUESTA,
        datos: { origen: "SIN_PEDIDO", id: hecho.id },
        claveDeIdempotencia: claveDelGuardadoDeAdjuntos(hecho.id, contexto.ahora),
      });
      await tx.auditoria.registrar({
        empresaId,
        actorPersonaId: null,
        accion: "CORREO_SIN_PEDIDO_RECIBIDO",
        entidad: "correo_sin_pedido",
        entidadId: hecho.id,
        despues: { autenticidad, mensaje: emailId.valor },
      });
      return ok({ yaExistia: false });
    });
    return r.ok ? r : err("BASE_NO_DISPONIBLE");
  };
}
