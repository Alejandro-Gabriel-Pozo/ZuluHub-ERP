import { createHash } from "node:crypto";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { AlmacenDeArchivos } from "../../../puertos/almacen-de-archivos";
import { TAMANO_MAXIMO_DE_ARCHIVO_EN_BYTES } from "../../../puertos/almacen-de-archivos";
import type { ManejadorDeTrabajo, ResultadoDeManejador } from "../../../puertos/cola-de-trabajos";
import type { AdjuntoAnunciado, LectorDeAdjuntosRecibidos } from "../../../puertos/correo-recibido";
import type { Transacciones } from "../../../puertos/transacciones";
import {
  claveDelAdjuntoRecibido,
  MAXIMO_DE_ADJUNTOS_POR_CORREO,
  nombreDelAdjuntoRecibido,
  tipoDelContenido,
  type MotivoDeRechazoDelAdjunto,
  type OrigenDeAdjunto,
} from "../dominio/adjunto-recibido";
import { esUuid } from "../dominio/identificadores";
import type { AdjuntoRecibidoNuevo } from "../persistencia/repositorio-de-adjuntos-de-respuesta";
import type { TxDeCompras } from "./contrato";

/**
 * GUARDAR LOS ADJUNTOS DE UNA RESPUESTA POR CORREO (0280; dueño, 25/12/2026: «que no se pierdan»). Trabajo de la cola con datos `{ origen, id }` (una respuesta o un correo sin pedido), lo encola la ingesta en la misma transacción que guarda la respuesta, y el repaso del cron para las que quedaron
 * sin revisar (el proveedor los conserva unos 30 días). Corre con el contexto de sistema de la empresa:
 *  1. Si la respuesta no existe o ya está revisada, termina. 2. Fuera de toda transacción pide la lista y, de cada adjunto que falte: lo baja con tope, mira su CONTENIDO, lo guarda en el almacén y recién entonces anota la fila (con auditoría, en la misma
 * transacción). Lo que no sirve se anota como RECHAZADO con su motivo: nada desaparece en silencio. 3. Marca la respuesta como revisada.
 * Repetirlo (o dos a la vez) no duplica: la clave del objeto sale del contenido y las filas son únicas por el id del adjunto. Una falla pasajera (proveedor, almacén) se reintenta y lo ya guardado queda.
 * El nombre, el contenido y la dirección de descarga nunca van a la cola, a la auditoría ni a los errores del trabajo.
 */
export const TRABAJO_GUARDAR_ADJUNTOS_DE_RESPUESTA = "guardar_adjuntos_de_respuesta";
/** Un trabajo por respuesta y por día: si un día falló del todo, el repaso del día siguiente lo vuelve a intentar. */
export const claveDelGuardadoDeAdjuntos = (origenId: string, ahora: Date): string =>
  `compras.adjuntos_de_respuesta:${origenId}:${ahora.toISOString().slice(0, 10)}`;

export type TxDeAdjuntosDeRespuesta = Pick<
  TxDeCompras,
  "respuestasDePedido" | "correosSinPedido" | "adjuntosDeRespuesta" | "auditoria"
>;
export type DependenciasDeGuardarAdjuntos = Readonly<{
  transacciones: Transacciones<TxDeAdjuntosDeRespuesta>;
  lector: LectorDeAdjuntosRecibidos;
  almacen: Pick<AlmacenDeArchivos, "guardar">;
}>;

const reintentar = (error: string): ResultadoDeManejador => ({
  tipo: "ERROR",
  error,
  definitivo: false,
});

export function crearManejadorDeGuardarAdjuntos(
  d: DependenciasDeGuardarAdjuntos,
): ManejadorDeTrabajo {
  return async (trabajo, ahora) => {
    const { origen: tipoDeOrigen, id } = trabajo.datos;
    if (
      (tipoDeOrigen !== "RESPUESTA" && tipoDeOrigen !== "SIN_PEDIDO") ||
      typeof id !== "string" ||
      !esUuid(id) ||
      trabajo.empresaId === null
    ) {
      return { tipo: "ERROR", error: "los datos del trabajo no sirven", definitivo: true };
    }
    const origen: OrigenDeAdjunto = { tipo: tipoDeOrigen, id };
    const entidad = tipoDeOrigen === "RESPUESTA" ? "respuesta_de_pedido" : "correo_sin_pedido";
    const empresaId: EmpresaId = trabajo.empresaId;
    const contexto: ContextoOperativo = {
      tipo: "OPERATIVO",
      empresaId,
      personaId: null,
      marcaDeEntrada: null,
      ahora,
    };

    const leido = await d.transacciones.ejecutar({ contexto }, async (tx) => {
      const de = origen.tipo === "RESPUESTA" ? tx.respuestasDePedido : tx.correosSinPedido;
      const mensaje = await de.mensajeExternoDe(empresaId, origen.id);
      if (mensaje === null || (await tx.adjuntosDeRespuesta.estaRevisada(empresaId, origen))) {
        return { ok: true as const, valor: null };
      }
      const hechos = await tx.adjuntosDeRespuesta.idsExternosDe(empresaId, origen);
      return { ok: true as const, valor: { mensaje, hechos: new Set(hechos) } };
    });
    if (!leido.ok) return reintentar("la base no estaba disponible");
    if (leido.valor === null) return { tipo: "HECHO" };
    const { mensaje, hechos } = leido.valor;

    const lista = await d.lector.listar(mensaje);
    if (!lista.ok && lista.error === "NO_DISPONIBLE") {
      return reintentar("el proveedor de correo no respondió la lista de adjuntos");
    }
    // Un correo que el proveedor ya no tiene no se puede recuperar: se marca revisado y queda en la auditoría.
    const anunciados = lista.ok ? lista.valor : [];

    for (const [posicion, adjunto] of anunciados.entries()) {
      if (hechos.has(adjunto.idExterno)) continue;
      const fila = await resolver(d, empresaId, origen, adjunto, posicion);
      if (fila === null) return reintentar("no se pudo bajar o guardar un adjunto");
      const anotado = await d.transacciones.ejecutar({ contexto }, async (tx) => {
        const hecho = await tx.adjuntosDeRespuesta.insertar(empresaId, fila);
        if (hecho.creado) {
          await tx.auditoria.registrar({
            empresaId,
            actorPersonaId: null,
            accion:
              fila.resultado === "GUARDADO"
                ? "ADJUNTO_DE_RESPUESTA_GUARDADO"
                : "ADJUNTO_DE_RESPUESTA_RECHAZADO",
            entidad,
            entidadId: origen.id,
            despues:
              fila.resultado === "GUARDADO"
                ? { adjunto: fila.idExterno, tipo: fila.tipo, huella: fila.huella }
                : { adjunto: fila.idExterno, motivo: fila.motivo },
          });
        }
        return { ok: true as const, valor: null };
      });
      if (!anotado.ok) return reintentar("la base no estaba disponible");
    }

    const marcada = await d.transacciones.ejecutar({ contexto }, async (tx) => {
      await tx.adjuntosDeRespuesta.marcarRevisada(
        empresaId,
        origen,
        Math.min(anunciados.length, 100),
      );
      if (!lista.ok) {
        await tx.auditoria.registrar({
          empresaId,
          actorPersonaId: null,
          accion: "ADJUNTOS_DE_RESPUESTA_YA_NO_DISPONIBLES",
          entidad,
          entidadId: origen.id,
          despues: { mensaje },
        });
      }
      return { ok: true as const, valor: null };
    });
    return marcada.ok ? { tipo: "HECHO" } : reintentar("la base no estaba disponible");
  };
}

/** Baja, revisa y guarda UN adjunto; `null` si hay que reintentar. */
async function resolver(
  d: DependenciasDeGuardarAdjuntos,
  empresa: EmpresaId,
  origen: OrigenDeAdjunto,
  adjunto: AdjuntoAnunciado,
  posicion: number,
): Promise<AdjuntoRecibidoNuevo | null> {
  const comun = { origen, idExterno: adjunto.idExterno, incrustado: adjunto.incrustado };
  const rechazado = (motivo: MotivoDeRechazoDelAdjunto): AdjuntoRecibidoNuevo => ({
    ...comun,
    nombre: nombreDelAdjuntoRecibido(adjunto.nombre, null),
    resultado: "RECHAZADO",
    motivo,
  });
  if (posicion >= MAXIMO_DE_ADJUNTOS_POR_CORREO) return rechazado("CUPO");
  if ((adjunto.tamanoAnunciado ?? 0) > TAMANO_MAXIMO_DE_ARCHIVO_EN_BYTES)
    return rechazado("TAMANO");
  const bajado = await d.lector.bajar(adjunto, TAMANO_MAXIMO_DE_ARCHIVO_EN_BYTES);
  if (!bajado.ok) return bajado.error === "DEMASIADO_GRANDE" ? rechazado("TAMANO") : null;
  const tipo = tipoDelContenido(bajado.valor);
  if (!tipo.ok) return rechazado(tipo.error);
  const huella = createHash("sha256").update(bajado.valor).digest("hex");
  const clave = claveDelAdjuntoRecibido(empresa, origen.id, huella);
  const guardado = await d.almacen.guardar({
    clave,
    bytes: bajado.valor,
    tipoDeContenido: tipo.valor,
  });
  if (guardado.tipo !== "GUARDADO") return null;
  return {
    ...comun,
    nombre: nombreDelAdjuntoRecibido(adjunto.nombre, tipo.valor),
    resultado: "GUARDADO",
    tipo: tipo.valor,
    tamanoEnBytes: bajado.valor.length,
    huella,
    clave,
  };
}
