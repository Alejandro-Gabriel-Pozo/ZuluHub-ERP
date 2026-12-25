import { contextoDeSistema } from "../modulos/fiscal/publico";
import {
  crearIngestaDeCorreoSinPedido,
  crearIngestaDeRebote,
  crearIngestaDeRespuestaDePedido,
  tokenDeLaDireccionDeRespuesta,
  type DependenciasDeLaIngesta,
  type LecturaPublicaDePedidos,
} from "../modulos/compras/publico";
import { empresaId } from "../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import type {
  CorreoRecibido,
  ErrorDeLaRecepcion,
  MotivoDeDescarte,
  ResultadoDeLaRecepcion,
} from "./tipos-de-la-recepcion-de-correo";
export type {
  CorreoRecibido,
  ErrorDeLaRecepcion,
  MotivoDeDescarte,
  ResultadoDeLaRecepcion,
} from "./tipos-de-la-recepcion-de-correo";
import type { TransaccionesPublicas } from "../puertos/transacciones-publicas";

/**
 * LA RECEPCIÓN DE UN CORREO DE RESPUESTA (tramo 4, C3): lo que la ruta del webhook llama DESPUÉS de verificar la firma (C1). No hay sesión: la empresa sale del TOKEN de la dirección de respuesta (`p-<token>@<dominio>`), que se busca con la puerta pública
 * (`pedernal_publico`, solo lectura, 0206) y recién entonces se escribe con el contexto de SISTEMA de esa empresa (la ingesta normaliza, decide el estado y es idempotente por el `email_id` de Resend).
 *  · Un correo SIN dirección de respuesta válida entre sus destinatarios, o con un token que ningún pedido original tiene, no tiene empresa a la que asignarlo: se DESCARTA y se cuenta (`alDescartar`, solo el motivo: NUNCA el destinatario crudo, el remitente ni el contenido).
 *    El webhook igual contesta bien (Resend no reintenta un correo que no es nuestro).
 *  · Un correo ilegible (id o remitente que no sirven) también se descarta y se cuenta: reintentarlo no lo arregla y Resend lo repetiría para siempre. Un fallo de la base NO se descarta ni se vuelve «sin pedido»: sale como error (la ruta contesta 5xx y Resend reintenta; repetir es seguro por la idempotencia).
 *  · Si el correo trae más de una dirección de respuesta, vale la primera con la forma correcta.
 * Previene: asignar un correo a la empresa equivocada, guardar el contenido de un correo que no es nuestro, y perder una respuesta por una caída de la base. Chequeo: `test/integracion/compras-recepcion-de-respuestas.test.ts`.
 */
export type DependenciasDeLaRecepcion = Readonly<{
  publica: () => TransaccionesPublicas<Readonly<{ pedidosDePago: LecturaPublicaDePedidos }>>;
  ingesta: DependenciasDeLaIngesta;
  /** El dominio donde se reciben las respuestas (el mismo con que se armó el `Reply-To`). */
  dominioDeRespuestas: string;
  /** Solo en un despliegue de UNA empresa: la que se queda con lo que llega al dominio sin dirección de pedido. `null` o ausente: se descarta. */
  empresaDeRecepcion?: string | null;
  ahora: () => Date;
  /** Cuenta un descarte: SOLO el motivo. */
  alDescartar: (motivo: MotivoDeDescarte) => void;
}>;

export function crearRecepcionDeCorreoDeRespuesta(d: DependenciasDeLaRecepcion) {
  const ingerir = crearIngestaDeRespuestaDePedido(d.ingesta);
  const descartar = (motivo: MotivoDeDescarte): Resultado<ResultadoDeLaRecepcion, never> => {
    d.alDescartar(motivo);
    return ok({ tipo: "DESCARTADA", motivo });
  };
  const guardarSinPedido = crearIngestaDeCorreoSinPedido(d.ingesta);
  /** Sin pedido al que asignarlo: si el despliegue es de una empresa y el correo vino a SU dominio, se guarda; si no, se descarta con el motivo. */
  const sinPedido = async (
    correo: CorreoRecibido,
    motivo: MotivoDeDescarte,
  ): Promise<Resultado<ResultadoDeLaRecepcion, ErrorDeLaRecepcion>> => {
    const empresa = d.empresaDeRecepcion ?? null;
    const alDominio = `@${d.dominioDeRespuestas.toLowerCase()}`;
    if (empresa === null || !correo.para.some((x) => x.trim().toLowerCase().endsWith(alDominio))) {
      return descartar(motivo);
    }
    const hecho = await guardarSinPedido(contextoDeSistema(empresaId(empresa), d.ahora()), {
      emailId: correo.emailId,
      de: correo.de,
      asunto: correo.asunto,
      cuerpo: correo.cuerpo,
      ...(correo.autenticidad === undefined ? {} : { autenticidad: correo.autenticidad }),
      recibidaEn: correo.recibidaEn,
    });
    if (!hecho.ok) {
      return hecho.error === "BASE_NO_DISPONIBLE"
        ? err("BASE_NO_DISPONIBLE")
        : descartar("CORREO_ILEGIBLE");
    }
    return ok({ tipo: "RECIBIDA", estado: "SIN_ASIGNAR", yaExistia: hecho.valor.yaExistia });
  };
  return async function recibirCorreoDeRespuesta(
    correo: CorreoRecibido,
  ): Promise<Resultado<ResultadoDeLaRecepcion, ErrorDeLaRecepcion>> {
    const token = correo.para
      .map((direccion) => tokenDeLaDireccionDeRespuesta(direccion, d.dominioDeRespuestas))
      .find((t): t is string => t !== null);
    if (token === undefined) return sinPedido(correo, "SIN_DIRECCION_DE_RESPUESTA");
    const buscado = await d.publica().leer((tx) => tx.pedidosDePago.porToken(token));
    if (!buscado.ok) return err("BASE_NO_DISPONIBLE");
    if (buscado.valor === null) return sinPedido(correo, "TOKEN_DESCONOCIDO");
    const hecho = await ingerir(contextoDeSistema(empresaId(buscado.valor.empresaId), d.ahora()), {
      pedidoId: buscado.valor.pedidoId,
      emailId: correo.emailId,
      de: correo.de,
      asunto: correo.asunto,
      cuerpo: correo.cuerpo,
      ...(correo.autenticidad === undefined ? {} : { autenticidad: correo.autenticidad }),
      recibidaEn: correo.recibidaEn,
    });
    if (!hecho.ok) {
      // Lo permanente se descarta (reintentarlo no lo arregla): un id o remitente que no sirven, o un pedido que ya no es un original.
      if (hecho.error === "BASE_NO_DISPONIBLE") return err("BASE_NO_DISPONIBLE");
      return descartar(
        hecho.error === "PEDIDO_NO_ENCONTRADO" ? "TOKEN_DESCONOCIDO" : "CORREO_ILEGIBLE",
      );
    }
    return ok({ tipo: "RECIBIDA", estado: hecho.valor.estado, yaExistia: hecho.valor.yaExistia });
  };
}

/**
 * EL AVISO DE QUE UN MAIL REBOTÓ (0281): ubica el envío por el identificador del proveedor de correo (puerta pública, solo lectura) y lo anota con el contexto de sistema de esa empresa. Un aviso de otro mail
 * del sistema (una invitación) no encuentra envío y se ignora. Solo falla si la base no está (el proveedor repite).
 */
export function crearRecepcionDeRebote(
  d: Pick<DependenciasDeLaRecepcion, "publica" | "ingesta" | "ahora">,
) {
  const ingerir = crearIngestaDeRebote(d.ingesta);
  return async function recibirRebote(
    aviso: Readonly<{ emailId: string; destinatario: string }>,
  ): Promise<Resultado<null, "BASE_NO_DISPONIBLE">> {
    const buscado = await d.publica().leer((tx) => tx.pedidosDePago.porIdDeEnvio(aviso.emailId));
    if (!buscado.ok) return err("BASE_NO_DISPONIBLE");
    if (buscado.valor === null) return ok(null);
    const hecho = await ingerir(contextoDeSistema(empresaId(buscado.valor.empresaId), d.ahora()), {
      pedidoId: buscado.valor.pedidoId,
      numeroDeEnvio: buscado.valor.numeroDeEnvio,
      destinatarioRebotado: aviso.destinatario,
    });
    return hecho.ok ? ok(null) : err("BASE_NO_DISPONIBLE");
  };
}
