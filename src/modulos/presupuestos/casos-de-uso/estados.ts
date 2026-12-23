import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok } from "../../../primitivas/resultado/resultado";
import { motivoDePresupuestoDesdeTexto } from "../../../primitivas/texto/textos-de-presupuesto";
import { puedePasarA } from "../dominio/estados";
import {
  dejarConstancia,
  esId,
  esVersion,
  prepararCaso,
  presupuestoBloqueado,
  type R,
} from "./comun";
import type { DependenciasDePresupuestos } from "./contrato";
import type { SalidaDeCambio } from "./editar";

export type EntradaDeAnularPresupuesto = Readonly<{
  presupuestoId: string;
  versionEsperada: number;
  motivo: string;
}>;

export type EntradaDeRegistrarRespuesta = Readonly<{
  presupuestoId: string;
  versionEsperada: number;
  respuesta: string;
  /** Solo para un rechazo, y es optativo. */
  motivo: string | null;
}>;

type Cambio = Readonly<{
  presupuestoId: string;
  versionEsperada: number;
  destino: "ANULADO" | "ACEPTADO" | "RECHAZADO";
  motivo: string | null;
}>;

/** Pasa un presupuesto a otro estado. Repetirlo (`YA_ESTABA`) devuelve lo vigente sin escribir ni auditar, aunque la versión sea vieja. */
async function cambiar(
  dependencias: DependenciasDePresupuestos,
  contexto: ContextoOperativo,
  accion: "presupuestos.anular" | "presupuestos.registrar_respuesta",
  cambio: Cambio,
): Promise<R<SalidaDeCambio>> {
  return dependencias.transacciones.ejecutar(
    { contexto },
    async (tx): Promise<R<SalidaDeCambio>> => {
      const previo = await prepararCaso(tx, contexto, dependencias.reglas, [accion]);
      if (!previo.ok) return previo;
      const actual = await presupuestoBloqueado(tx, contexto, cambio.presupuestoId);
      if (!actual.ok) return actual;
      const presupuesto = actual.valor;
      if (presupuesto.estado === cambio.destino) return ok({ presupuesto, yaEstaba: true });
      if (presupuesto.version !== cambio.versionEsperada) return err("VERSION_DESACTUALIZADA");
      if (!puedePasarA(presupuesto.estado, cambio.destino)) return err("ESTADO_NO_LO_PERMITE");
      const marca = { persona: previo.valor.persona, ahora: contexto.ahora };
      const cambiado = await tx.presupuestos.cambiarEstado(
        contexto.empresaId,
        presupuesto,
        cambio.destino === "ANULADO"
          ? // `anular` ya exigió el motivo.
            { estado: "ANULADO", motivo: cambio.motivo as string, ...marca }
          : { estado: cambio.destino, motivo: cambio.motivo, ...marca },
      );
      if (cambiado === null) return err("VERSION_DESACTUALIZADA");
      await dejarConstancia(
        tx,
        contexto,
        previo.valor.persona,
        `PRESUPUESTO_${cambio.destino}`,
        cambiado,
        {
          estado: presupuesto.estado,
        },
      );
      return ok({ presupuesto: cambiado, yaEstaba: false });
    },
  );
}

/** Anular con motivo (guard `presupuestos.anular`): desde borrador, enviado o aceptado. No borra nada. */
export function armarAnularPresupuesto(dependencias: DependenciasDePresupuestos) {
  return async function anularPresupuesto(
    contexto: ContextoOperativo,
    entrada: EntradaDeAnularPresupuesto,
  ): Promise<R<SalidaDeCambio>> {
    if (!esId(entrada.presupuestoId)) return err("IDENTIFICADOR_INVALIDO");
    if (!esVersion(entrada.versionEsperada)) return err("VERSION_DESACTUALIZADA");
    const motivo = motivoDePresupuestoDesdeTexto(entrada.motivo);
    if (!motivo.ok) return err("TEXTO_INVALIDO");
    return cambiar(dependencias, contexto, "presupuestos.anular", {
      presupuestoId: entrada.presupuestoId,
      versionEsperada: entrada.versionEsperada,
      destino: "ANULADO",
      motivo: motivo.valor,
    });
  };
}

/**
 * Registrar que el cliente aceptó o rechazó un presupuesto ENVIADO (guard `presupuestos.registrar_respuesta`). Uno vencido se puede aceptar (SUPUESTO (DEC-VEN-118)): la validez se muestra y
 * no traba.
 */
export function armarRegistrarRespuesta(dependencias: DependenciasDePresupuestos) {
  return async function registrarRespuesta(
    contexto: ContextoOperativo,
    entrada: EntradaDeRegistrarRespuesta,
  ): Promise<R<SalidaDeCambio>> {
    if (!esId(entrada.presupuestoId)) return err("IDENTIFICADOR_INVALIDO");
    if (!esVersion(entrada.versionEsperada)) return err("VERSION_DESACTUALIZADA");
    if (entrada.respuesta !== "ACEPTADO" && entrada.respuesta !== "RECHAZADO") {
      return err("ESTADO_NO_LO_PERMITE");
    }
    let motivo: string | null = null;
    if (entrada.motivo !== null && entrada.motivo.trim() !== "") {
      // Un motivo en una aceptación no tiene dónde guardarse: se rechaza en vez de descartarlo en silencio.
      if (entrada.respuesta === "ACEPTADO") return err("TEXTO_INVALIDO");
      const leido = motivoDePresupuestoDesdeTexto(entrada.motivo);
      if (!leido.ok) return err("TEXTO_INVALIDO");
      motivo = leido.valor;
    }
    return cambiar(dependencias, contexto, "presupuestos.registrar_respuesta", {
      presupuestoId: entrada.presupuestoId,
      versionEsperada: entrada.versionEsperada,
      destino: entrada.respuesta,
      motivo,
    });
  };
}
