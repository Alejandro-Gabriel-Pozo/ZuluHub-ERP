import { exigirAcciones } from "../../../capacidades/permisos/exigir";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ConAlmacen } from "../casos-de-uso/adjuntos";
import type { DependenciasDeConsultasDeCompras } from "../casos-de-uso/contrato";
import type { MotivoDeRechazoDelAdjunto } from "../dominio/adjunto-recibido";
import type { ErrorDeCompras } from "../casos-de-uso/errores";
import { esUuid } from "../persistencia/filas";
import type {
  EstadoDeRespuesta,
  RespuestaGuardada,
} from "../persistencia/repositorio-de-respuestas";
import { type Lector } from "./comun";

/**
 * Lo que se ve de una respuesta por correo a un pedido de pago (0206): lo que escribió un TERCERO (Administración u otra persona). Se muestra siempre como TEXTO, nunca como HTML. Nunca sale el token del pedido ni el id del correo en el proveedor.
 */
export type RespuestaDeLista = Readonly<{
  respuestaId: string;
  /** `null`: llegó sin dirección de pedido. */
  pedidoId: string | null;
  numeroDelPedido: number | null;
  /** `ASIGNADA`: la mandó el destinatario del pedido; `SIN_ASIGNAR`: otra dirección (dudosa). */
  estado: EstadoDeRespuesta;
  remitente: string;
  /** Si pasó la verificación del correo (DEC-COM-206): solo una etiqueta; sin dato es `DESCONOCIDA`, nunca confiable. */
  autenticidad: RespuestaGuardada["autenticidad"];
  asunto: string | null;
  cuerpo: string | null;
  recibidaEn: string;
  /** Los archivos que traía el correo (0280). Solo para quien tiene el permiso de pagos (dueño, 25/12/2026: los comprobantes los ve quien paga); para los demás, vacío. */
  adjuntos: readonly AdjuntoDeRespuestaDeLista[];
}>;

export type AdjuntoDeRespuestaDeLista = Readonly<{
  adjuntoId: string;
  nombre: string;
  /** `null` si se guardó; si no, por qué no. */
  motivo: MotivoDeRechazoDelAdjunto | null;
}>;

export type DescargaDeAdjuntoDeRespuesta = Readonly<{
  nombre: string;
  tipo: string;
  /** Un permiso al portador de 60 segundos: no se registra ni se guarda. */
  url: string;
}>;

/** Lo que además se pide para ver y bajar los archivos recibidos. */
const ACCION_DE_PAGOS = ["comprobantes_de_proveedor.pagar"] as const;

const ACCION = ["pedidos_de_pago.ver"] as const;
/**
 * SUPUESTO (DEC-COM-204): las respuestas se muestran los últimos 30 días contados por la fecha en que se recibieron; pasado ese plazo «se archivan» (siguen guardadas: nada se borra, solo dejan de listarse). El plazo no salió de una decisión del dueño: se
 * cambia acá, en un solo lugar.
 */
export const DIAS_DE_RESPUESTAS_A_LA_VISTA = 30;
/** Cuántas respuestas trae la lista como máximo. */
export const MAXIMO_DE_RESPUESTAS_EN_LA_LISTA = 100;
const MILISEGUNDOS_POR_DIA = 86_400_000;

/**
 * Las respuestas por correo de los pedidos de pago de la empresa, de la más nueva a la más vieja, de los últimos `DIAS_DE_RESPUESTAS_A_LA_VISTA` días (hasta 100), con el filtro opcional de un pedido. Pide `pedidos_de_pago.ver` (gerente y administrador) y
 * alcance sobre TODAS las sucursales (falla cerrado: un rol propio con alcance parcial no las ve, como el resto de los pedidos). Las SIN_ASIGNAR salen para esos mismos roles. Nada sale de otra empresa.
 */
export function armarConsultasDeRespuestasDePedidos(
  leer: Lector,
  d: DependenciasDeConsultasDeCompras & ConAlmacen,
) {
  return {
    listarRespuestasDePedidos(
      contexto: Parameters<Lector>[0],
      entrada: Readonly<{ pedidoId?: string | undefined }> = {},
    ) {
      return leer(
        contexto,
        ACCION,
        async (tx): Promise<Resultado<readonly RespuestaDeLista[], ErrorDeCompras>> => {
          if ((await tx.autorizacion.sucursalesDelActor(contexto)) !== "TODAS") {
            return err("SUCURSAL_FUERA_DE_ALCANCE");
          }
          if (entrada.pedidoId !== undefined && !esUuid(entrada.pedidoId)) {
            return err("PEDIDO_DE_PAGO_NO_ENCONTRADO");
          }
          const desde = new Date(
            contexto.ahora.getTime() - DIAS_DE_RESPUESTAS_A_LA_VISTA * MILISEGUNDOS_POR_DIA,
          );
          const recibidas = await tx.respuestasDePedido.recibidasDesde(
            contexto.empresaId,
            desde,
            MAXIMO_DE_RESPUESTAS_EN_LA_LISTA,
          );
          // Lo que llegó sin pedido solo se muestra en la lista general, junto con las respuestas, de lo más nuevo a lo más viejo.
          const sueltos =
            entrada.pedidoId === undefined
              ? await tx.correosSinPedido.recibidosDesde(
                  contexto.empresaId,
                  desde,
                  MAXIMO_DE_RESPUESTAS_EN_LA_LISTA,
                )
              : [];
          const deLosPedidos =
            entrada.pedidoId === undefined
              ? recibidas
              : recibidas.filter((r) => r.pedidoId === entrada.pedidoId);
          const filtradas = [
            ...deLosPedidos,
            ...sueltos.map((x) => ({ ...x, pedidoId: null, estado: "SIN_ASIGNAR" as const })),
          ]
            .sort((a, b) => b.recibidaEn.getTime() - a.recibidaEn.getTime())
            .slice(0, MAXIMO_DE_RESPUESTAS_EN_LA_LISTA);
          const numeros = new Map<string, number | null>();
          for (const id of new Set(filtradas.flatMap((r) => (r.pedidoId ? [r.pedidoId] : [])))) {
            numeros.set(id, (await tx.pedidosDePago.porId(contexto.empresaId, id))?.numero ?? null);
          }
          const puedePagar = await exigirAcciones(d.reglas, ACCION_DE_PAGOS, () =>
            tx.autorizacion.delActor(contexto),
          );
          const adjuntos = puedePagar.ok
            ? await tx.adjuntosDeRespuesta.deLosOrigenes(
                contexto.empresaId,
                filtradas.map((r) => r.id),
              )
            : [];
          return ok(
            filtradas.map((r) => ({
              respuestaId: r.id,
              pedidoId: r.pedidoId,
              numeroDelPedido: r.pedidoId === null ? null : (numeros.get(r.pedidoId) ?? null),
              estado: r.estado,
              remitente: r.remitente,
              autenticidad: r.autenticidad,
              asunto: r.asunto,
              cuerpo: r.cuerpo,
              recibidaEn: r.recibidaEn.toISOString(),
              adjuntos: adjuntos
                .filter((a) => a.origenId === r.id)
                .map((a) => ({ adjuntoId: a.id, nombre: a.nombre, motivo: a.motivo })),
            })),
          );
        },
      ).then((r) => (r.ok ? r.valor : r));
    },
    /** La URL firmada (60 s) de un archivo recibido. Pide ver pedidos, pagar y alcance sobre TODAS; uno de otra empresa, rechazado o inexistente es «no encontrado». */
    descargarAdjuntoDeRespuesta(
      contexto: Parameters<Lector>[0],
      entrada: Readonly<{ adjuntoId: string }>,
    ) {
      return leer(
        contexto,
        ACCION,
        async (tx): Promise<Resultado<DescargaDeAdjuntoDeRespuesta, ErrorDeCompras>> => {
          const puedePagar = await exigirAcciones(d.reglas, ACCION_DE_PAGOS, () =>
            tx.autorizacion.delActor(contexto),
          );
          if (!puedePagar.ok) return err("SIN_PERMISO");
          if ((await tx.autorizacion.sucursalesDelActor(contexto)) !== "TODAS") {
            return err("SUCURSAL_FUERA_DE_ALCANCE");
          }
          const adjunto = await tx.adjuntosDeRespuesta.obtener(
            contexto.empresaId,
            entrada.adjuntoId,
          );
          if (adjunto === null || adjunto.clave === null || adjunto.tipo === null) {
            return err("ADJUNTO_NO_ENCONTRADO");
          }
          if (d.almacen === undefined) return err("ALMACEN_NO_DISPONIBLE");
          try {
            const url = d.almacen.firmarDescarga({
              clave: adjunto.clave,
              tipoDeContenido: adjunto.tipo,
              nombreParaMostrar: adjunto.nombre,
            });
            return ok({ nombre: adjunto.nombre, tipo: adjunto.tipo, url });
          } catch {
            return err("ALMACEN_NO_DISPONIBLE");
          }
        },
      ).then((r) => (r.ok ? r.valor : r));
    },
  };
}
