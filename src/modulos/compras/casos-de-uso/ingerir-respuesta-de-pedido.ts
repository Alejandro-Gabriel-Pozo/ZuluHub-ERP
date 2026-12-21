import type { ContextoOperativo } from "../../../contexto/contexto";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia, Transacciones } from "../../../puertos/transacciones";
import type { AutenticidadDeRespuesta } from "../dominio/autenticidad-de-respuesta";
import { esUuid } from "../dominio/identificadores";
import {
  asuntoRecibido,
  cuerpoRecibido,
  idDelCorreoDesdeTexto,
  remitenteDesdeCabecera,
} from "../dominio/respuesta-recibida";
import type { TxDeCompras } from "./contrato";
import type { EstadoDeRespuesta } from "../persistencia/repositorio-de-respuestas";

/**
 * INGESTA DE UNA RESPUESTA POR CORREO A UN PEDIDO DE PAGO (tramo 4, C3; 0206). Lo llama la composición del webhook DESPUÉS de verificar la firma y de buscar el pedido por su token con la puerta pública (que dice de qué empresa es), con el contexto
 * de SISTEMA de esa empresa: no hay persona ni permiso (nadie inició esto; el único control de entrada es el token y la firma). El caso de uso:
 *  1. NORMALIZA lo de afuera ANTES de insertar (`respuesta-recibida.ts`): un id de correo o un remitente que no sirven se rechazan sin tocar la base; asunto y cuerpo se limpian (nunca hacen fallar el INSERT, que el proveedor reintentaría para siempre).
 *  2. Dentro de UNA transacción: el pedido tiene que ser un ORIGINAL de la empresa (un espejo o uno ajeno es `PEDIDO_NO_ENCONTRADO`); el estado es ASIGNADA si y solo si el remitente es el destinatario del pedido (la base lo vuelve a exigir) y SIN_ASIGNAR en otro caso;
 *     inserta con ON CONFLICT DO NOTHING: el MISMO correo repetido (clave `email_id` de Resend, NO el Message-ID RFC), también a la vez, deja UNA fila; y recién ahí audita (actor «sistema»). Repetirlo no audita ni duplica (`yaExistia`).
 * La auditoría no lleva el asunto, el cuerpo ni la dirección del remitente (datos de un tercero): solo el pedido, el estado y el id del correo.
 */
export type EntradaDeLaIngesta = Readonly<{
  pedidoId: string;
  /** El `email_id` de Resend. */
  emailId: string;
  /** La cabecera «De» tal como vino (con o sin nombre). */
  de: string;
  asunto: string | null;
  cuerpo: string | null;
  /** La verificación DMARC del correo (0208, DEC-COM-206): solo etiqueta; sin dato, DESCONOCIDA. */
  autenticidad?: AutenticidadDeRespuesta;
  recibidaEn: Date;
}>;

export type SalidaDeLaIngesta = Readonly<{ estado: EstadoDeRespuesta; yaExistia: boolean }>;
export type ErrorDeLaIngesta =
  | "ID_DEL_CORREO_INVALIDO"
  | "REMITENTE_INVALIDO"
  | "PEDIDO_NO_ENCONTRADO"
  | "PEDIDO_CERRADO"
  | "BASE_NO_DISPONIBLE";

export type TxDeLaIngesta = Pick<
  TxDeCompras,
  "pedidosDePago" | "respuestasDePedido" | "cierresDePedido" | "auditoria"
>;
export type DependenciasDeLaIngesta = Readonly<{ transacciones: Transacciones<TxDeLaIngesta> }>;

export function crearIngestaDeRespuestaDePedido(d: DependenciasDeLaIngesta) {
  return async function ingerirRespuestaDePedido(
    contexto: ContextoOperativo,
    entrada: EntradaDeLaIngesta,
  ): Promise<Resultado<SalidaDeLaIngesta, ErrorDeLaIngesta>> {
    const empresaId: EmpresaId = contexto.empresaId;
    const emailId = idDelCorreoDesdeTexto(entrada.emailId);
    if (!emailId.ok) return emailId;
    const remitente = remitenteDesdeCabecera(entrada.de);
    if (!remitente.ok) return remitente;
    if (!esUuid(entrada.pedidoId)) return err("PEDIDO_NO_ENCONTRADO");
    const asunto = asuntoRecibido(entrada.asunto);
    const cuerpo = cuerpoRecibido(entrada.cuerpo);
    const autenticidad: AutenticidadDeRespuesta = entrada.autenticidad ?? "DESCONOCIDA";
    const r = await d.transacciones.ejecutar(
      { contexto },
      async (
        tx,
      ): Promise<Resultado<SalidaDeLaIngesta, "PEDIDO_NO_ENCONTRADO" | "PEDIDO_CERRADO">> => {
        const pedido = await tx.pedidosDePago.porId(empresaId, entrada.pedidoId);
        // SUPUESTO (DEC-COM-204): un pedido ANULADO (su original) todavía recibe respuestas; solo el espejo de la anulación no es un pedido al que responder. Costo de revertir: bajo.
        if (pedido === null || pedido.anulaA !== null) return err("PEDIDO_NO_ENCONTRADO");
        // Un pedido CERRADO (DEC-COM-205) ya no recibe respuestas: se descartan y se cuentan, sin guardar nada. Se mira dentro de la misma transacción que el alta: cerrar y recibir a la vez se serializan.
        if ((await tx.cierresDePedido.de(empresaId, pedido.id)) !== null)
          return err("PEDIDO_CERRADO");
        const estado: EstadoDeRespuesta =
          remitente.valor === pedido.destinatario ? "ASIGNADA" : "SIN_ASIGNAR";
        const hecho = await tx.respuestasDePedido.insertar(empresaId, {
          pedidoId: pedido.id,
          mensajeExterno: emailId.valor,
          remitente: remitente.valor,
          asunto,
          cuerpo,
          estado,
          autenticidad,
          recibidaEn: entrada.recibidaEn,
        });
        if (!hecho.creada) return ok({ estado, yaExistia: true });
        await tx.auditoria.registrar({
          empresaId,
          actorPersonaId: null,
          accion: "RESPUESTA_DE_PEDIDO_RECIBIDA",
          entidad: "pedido_de_pago",
          entidadId: pedido.id,
          despues: { estado, autenticidad, mensaje: emailId.valor },
        });
        return ok({ estado, yaExistia: false });
      },
    );
    if (r.ok) return r;
    return err(esDeNegocio(r.error) ? r.error : "BASE_NO_DISPONIBLE");
  };
}

function esDeNegocio(
  e: ErrorDePersistencia | "PEDIDO_NO_ENCONTRADO" | "PEDIDO_CERRADO",
): e is "PEDIDO_NO_ENCONTRADO" | "PEDIDO_CERRADO" {
  return e === "PEDIDO_NO_ENCONTRADO" || e === "PEDIDO_CERRADO";
}
