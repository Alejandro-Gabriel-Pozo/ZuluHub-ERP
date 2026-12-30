import { accionesDeCaso } from "../../../capacidades/permisos/declaracion";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { direccionDeDestinatarioDesdeTexto } from "../dominio/destinatario-de-pedidos";
import { huellaDeComando } from "../dominio/huella";
import { esUuid } from "../dominio/identificadores";
import { motivoDeAnulacionDesdeTexto } from "../dominio/registrar-compra";
import { autorizar, exigirAlcanceDeTodas, traducir } from "./comun";
import type { PedidoGuardado } from "../persistencia/pedidos-guardados";
import type { DependenciasDeCompras, TxDeCompras } from "./contrato";
import { DECLARACIONES } from "./declaraciones";
import type { ErrorDeCompras } from "./errores";

type R<S> = Resultado<S, ErrorDeCompras>;

export type EntradaDeConfigurarDestinatario = Readonly<{ direccion: string }>;
export type SalidaDeConfigurarDestinatario = Readonly<{
  version: number;
  direccion: string;
  yaExistia: boolean;
}>;

/**
 * Fija a quién se piden los pagos (Administración Central). La dirección se valida con el MISMO conjunto que el CHECK de la base ANTES de insertar (una con acento da `DESTINATARIO_INVALIDO`, nunca un 23514 suelto).
 * Repetir la dirección vigente no escribe ni audita (`yaExistia`); una distinta agrega la versión siguiente (las versiones no se editan ni se borran). Dos pedidos a la vez los serializa la base por empresa.
 */
export function armarConfigurarDestinatarioDePedidos(dependencias: DependenciasDeCompras) {
  return async function configurarDestinatarioDePedidos(
    contexto: ContextoOperativo,
    entrada: EntradaDeConfigurarDestinatario,
  ): Promise<R<SalidaDeConfigurarDestinatario>> {
    const { empresaId } = contexto;
    if (contexto.personaId === null) return err("SIN_PERMISO");
    const persona = contexto.personaId;
    const direccion = direccionDeDestinatarioDesdeTexto(entrada.direccion);
    if (!direccion.ok) return err("DESTINATARIO_INVALIDO");
    return traducir(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeConfigurarDestinatario>> => {
          const permiso = await autorizar(
            tx,
            contexto,
            dependencias.reglas,
            accionesDeCaso(DECLARACIONES.configurarDestinatarioDePedidos),
          );
          if (!permiso.ok) return permiso;
          const alcance = await exigirAlcanceDeTodas(tx, contexto);
          if (!alcance.ok) return alcance;
          const anterior = await tx.pedidosDePago.destinatarioVigente(empresaId);
          const hecho = await tx.pedidosDePago.agregarDestinatario(
            empresaId,
            direccion.valor,
            persona,
          );
          if (hecho.creado) {
            await tx.auditoria.registrar({
              empresaId,
              actorPersonaId: persona,
              accion: "DESTINATARIO_DE_PEDIDOS_CONFIGURADO",
              entidad: "destinatario_de_pedidos",
              entidadId: String(hecho.version),
              antes: anterior === null ? null : { direccion: anterior.direccion },
              despues: { version: hecho.version, direccion: hecho.direccion },
            });
          }
          return ok({
            version: hecho.version,
            direccion: hecho.direccion,
            yaExistia: !hecho.creado,
          });
        },
      ),
    );
  };
}

/** El espejo que anula un pedido y su auditoría, en la transacción de quien llama (que ya autorizó, tomó el bloqueo del pedido y vio que no está anulado). */
export async function anularPedidoEnTx(
  tx: Pick<TxDeCompras, "pedidosDePago" | "auditoria">,
  contexto: ContextoOperativo,
  pedido: PedidoGuardado,
  motivo: string,
  persona: NonNullable<ContextoOperativo["personaId"]>,
): Promise<void> {
  const { empresaId } = contexto;
  const id = await tx.pedidosDePago.anular(empresaId, pedido, {
    motivo,
    por: persona,
    clave: `anular-pedido-${pedido.id}`,
    huella: huellaDeComando("anular_pedido_de_pago", [pedido.id, motivo], []),
  });
  await tx.auditoria.registrar({
    empresaId,
    actorPersonaId: persona,
    accion: "PEDIDO_DE_PAGO_ANULADO",
    entidad: "pedido_de_pago",
    entidadId: pedido.id,
    antes: { estado: "VIGENTE", numero: pedido.numero, total: pedido.total },
    despues: { estado: "ANULADO", motivo, espejoId: id },
  });
}

export type EntradaDeAnularPedido = Readonly<{ pedidoId: string; motivo: string }>;
export type SalidaDeAnularPedido = Readonly<{ anulado: true; yaExistia: boolean }>;

/**
 * Anula un pedido de pago: queda una fila espejo con quién, cuándo y por qué (el pedido, sus facturas y el mail ya enviado no se borran ni se «des-envían»). Bajo el bloqueo del pedido (el mismo de registrar un envío):
 * anular y enviar a la vez no se cruzan y el que llega segundo ve el estado del primero. Repetir la misma anulación (misma persona y motivo) devuelve `yaExistia`; otra anulación del mismo pedido es `PEDIDO_DE_PAGO_YA_ANULADO`.
 */
export function armarAnularPedidoDePago(dependencias: DependenciasDeCompras) {
  return async function anularPedidoDePago(
    contexto: ContextoOperativo,
    entrada: EntradaDeAnularPedido,
  ): Promise<R<SalidaDeAnularPedido>> {
    const { empresaId } = contexto;
    if (contexto.personaId === null) return err("SIN_PERMISO");
    const persona = contexto.personaId;
    const motivo = motivoDeAnulacionDesdeTexto(entrada.motivo);
    if (!motivo.ok) return motivo;
    if (!esUuid(entrada.pedidoId)) return err("PEDIDO_DE_PAGO_NO_ENCONTRADO");
    return traducir(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeAnularPedido>> => {
          const permiso = await autorizar(
            tx,
            contexto,
            dependencias.reglas,
            accionesDeCaso(DECLARACIONES.anularPedidoDePago),
          );
          if (!permiso.ok) return permiso;
          const alcance = await exigirAlcanceDeTodas(tx, contexto);
          if (!alcance.ok) return alcance;
          const pedido = await tx.pedidosDePago.porId(empresaId, entrada.pedidoId);
          // Un espejo no es un pedido que se pueda anular.
          if (pedido === null || pedido.anulaA !== null) return err("PEDIDO_DE_PAGO_NO_ENCONTRADO");
          await tx.pedidosDePago.bloquearElPedido(empresaId, pedido.id);
          const espejoId = await tx.pedidosDePago.espejoDe(empresaId, pedido.id);
          if (espejoId !== null) {
            const espejo = await tx.pedidosDePago.porId(empresaId, espejoId);
            return espejo !== null &&
              espejo.registradoPor === persona &&
              espejo.motivoDeAnulacion === motivo.valor
              ? ok({ anulado: true, yaExistia: true })
              : err("PEDIDO_DE_PAGO_YA_ANULADO");
          }
          await anularPedidoEnTx(tx, contexto, pedido, motivo.valor, persona);
          return ok({ anulado: true, yaExistia: false });
        },
      ),
    );
  };
}

export type EntradaDeCerrarPedido = Readonly<{ pedidoId: string }>;
export type SalidaDeCerrarPedido = Readonly<{ cerrado: true; yaExistia: boolean }>;

/**
 * Cierra un pedido de pago para que deje de recibir respuestas por correo (decisión del dueño, 18/12/2026, DEC-COM-205): lo que llegue después se descarta y se cuenta, sin guardarse. Pide el mismo permiso que anular (gerente y administrador) y alcance sobre TODAS. Solo un pedido
 * ORIGINAL (un espejo, uno ajeno o uno inexistente es `PEDIDO_DE_PAGO_NO_ENCONTRADO`); el pedido anulado también se puede cerrar. Cerrar dos veces (también a la vez, también otra persona) deja UNA fila y UNA auditoría y devuelve `yaExistia`. Sin reapertura. La auditoría dice quién cerró.
 */
export function armarCerrarPedidoDePago(dependencias: DependenciasDeCompras) {
  return async function cerrarPedidoDePago(
    contexto: ContextoOperativo,
    entrada: EntradaDeCerrarPedido,
  ): Promise<R<SalidaDeCerrarPedido>> {
    const { empresaId } = contexto;
    if (contexto.personaId === null) return err("SIN_PERMISO");
    const persona = contexto.personaId;
    if (!esUuid(entrada.pedidoId)) return err("PEDIDO_DE_PAGO_NO_ENCONTRADO");
    return traducir(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeCerrarPedido>> => {
          const permiso = await autorizar(
            tx,
            contexto,
            dependencias.reglas,
            accionesDeCaso(DECLARACIONES.cerrarPedidoDePago),
          );
          if (!permiso.ok) return permiso;
          const alcance = await exigirAlcanceDeTodas(tx, contexto);
          if (!alcance.ok) return alcance;
          const pedido = await tx.pedidosDePago.porId(empresaId, entrada.pedidoId);
          if (pedido === null || pedido.anulaA !== null) return err("PEDIDO_DE_PAGO_NO_ENCONTRADO");
          const hecho = await tx.cierresDePedido.cerrar(empresaId, pedido.id, persona);
          if (hecho.creado) {
            await tx.auditoria.registrar({
              empresaId,
              actorPersonaId: persona,
              accion: "PEDIDO_DE_PAGO_CERRADO",
              entidad: "pedido_de_pago",
              entidadId: pedido.id,
              antes: { cerrado: false, numero: pedido.numero },
              despues: { cerrado: true },
            });
          }
          return ok({ cerrado: true, yaExistia: !hecho.creado });
        },
      ),
    );
  };
}
