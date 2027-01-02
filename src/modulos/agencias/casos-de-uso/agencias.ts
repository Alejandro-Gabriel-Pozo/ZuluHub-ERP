import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok } from "../../../primitivas/resultado/resultado";
import { crearDirectorioDePartes } from "../../clientes/publico";
import { porcentajeDeComisionDesdeTexto } from "../../../primitivas/cantidad/porcentaje-de-comision";
import type { Agencia } from "../persistencia/repositorio-de-agencias";
import { dejarConstancia, esId, prepararCaso, type R } from "./comun";
import type { DependenciasDeAgencias } from "./contrato";
import { DECLARACIONES } from "./declaraciones";

const datos = (a: Agencia) => ({
  parteId: a.parteId,
  porcentaje: a.porcentaje,
  activa: a.activa,
});

export type EntradaDeDarDeAltaAgencia = Readonly<{
  /** Lo genera la pantalla por intento: es el id de la agencia y la clave de idempotencia. */
  id: string;
  parteId: string;
  /** Porcentaje como texto, de 0 a 100 con hasta dos decimales. */
  porcentaje: string;
}>;
export type SalidaDeAlta = Readonly<{ agencia: Agencia; yaExistia: boolean }>;

/**
 * Cargar como agencia a un cliente del directorio (guard `agencias.gestionar`; el cliente activo). Repetición (`CLAVE_DE_IDEMPOTENCIA`): el mismo pedido devuelve la ya cargada sin escribir ni
 * auditar; el mismo id con otros datos es `CLAVE_REUTILIZADA`. Concurrencia: dos altas del mismo cliente dejan una (unicidad de 0510); la otra recibe `AGENCIA_REPETIDA`.
 */
export function armarDarDeAltaAgencia(dependencias: DependenciasDeAgencias) {
  return async function darDeAltaAgencia(
    contexto: ContextoOperativo,
    entrada: EntradaDeDarDeAltaAgencia,
  ): Promise<R<SalidaDeAlta>> {
    if (!esId(entrada.id) || !esId(entrada.parteId)) return err("IDENTIFICADOR_INVALIDO");
    const porcentaje = porcentajeDeComisionDesdeTexto(entrada.porcentaje);
    if (porcentaje === null) return err("PORCENTAJE_INVALIDO");
    const parteId = entrada.parteId.toLowerCase();
    const { empresaId } = contexto;
    return dependencias.transacciones.ejecutar(
      { contexto },
      async (tx): Promise<R<SalidaDeAlta>> => {
        const previo = await prepararCaso(
          tx,
          contexto,
          dependencias.reglas,
          DECLARACIONES.darDeAltaAgencia,
        );
        if (!previo.ok) return previo;
        const repetido = (a: Agencia): R<SalidaDeAlta> =>
          a.parteId === parteId && a.porcentaje === porcentaje
            ? ok({ agencia: a, yaExistia: true })
            : err("CLAVE_REUTILIZADA");
        const existente = await tx.agencias.porId(empresaId, entrada.id);
        if (existente !== null) return repetido(existente);
        const cliente = await crearDirectorioDePartes().parteParaOperacion(
          tx,
          empresaId,
          parteId,
          "CUSTOMER",
        );
        if (!cliente.ok) return err("CLIENTE_INVALIDO");
        const entro = await tx.agencias.insertar(empresaId, {
          id: entrada.id,
          parteId,
          porcentaje,
          por: previo.valor.persona,
          en: contexto.ahora,
        });
        const cargada = await tx.agencias.porId(empresaId, entrada.id);
        if (!entro) return cargada === null ? err("AGENCIA_REPETIDA") : repetido(cargada);
        if (cargada === null) throw new Error("la agencia recién escrita no se puede leer");
        await dejarConstancia(tx, contexto, previo.valor.persona, {
          accion: "AGENCIA_CARGADA",
          entidad: "agencia",
          entidadId: cargada.id,
          antes: null,
          despues: datos(cargada),
        });
        return ok({ agencia: cargada, yaExistia: false });
      },
    );
  };
}

export type EntradaDeCambiarAgencia = Readonly<{
  id: string;
  /** La versión que se estaba mirando. */
  version: number;
  porcentaje: string;
  activa: boolean;
}>;
export type SalidaDeCambio = Readonly<{ agencia: Agencia; yaEstaba: boolean }>;

/**
 * Cambiar la comisión de una agencia o darla de baja y reactivarla (guard `agencias.gestionar`). Lo ya puesto en reservas conserva su porcentaje. Repetición (`YA_ESTABA`): si ya está así, no escribe ni
 * audita. Concurrencia: la agencia se toma `FOR UPDATE` y se compara la versión: dos cambios a la vez dejan uno y el otro recibe `VERSION_DESACTUALIZADA`.
 */
export function armarCambiarAgencia(dependencias: DependenciasDeAgencias) {
  return async function cambiarAgencia(
    contexto: ContextoOperativo,
    entrada: EntradaDeCambiarAgencia,
  ): Promise<R<SalidaDeCambio>> {
    if (!esId(entrada.id)) return err("IDENTIFICADOR_INVALIDO");
    const porcentaje = porcentajeDeComisionDesdeTexto(entrada.porcentaje);
    if (porcentaje === null) return err("PORCENTAJE_INVALIDO");
    if (typeof entrada.activa !== "boolean" || !Number.isSafeInteger(entrada.version)) {
      return err("VERSION_DESACTUALIZADA");
    }
    const { empresaId } = contexto;
    return dependencias.transacciones.ejecutar(
      { contexto },
      async (tx): Promise<R<SalidaDeCambio>> => {
        const previo = await prepararCaso(
          tx,
          contexto,
          dependencias.reglas,
          DECLARACIONES.cambiarAgencia,
        );
        if (!previo.ok) return previo;
        const actual = await tx.agencias.bloquear(empresaId, entrada.id);
        if (actual === null) return err("AGENCIA_NO_ENCONTRADA");
        if (actual.porcentaje === porcentaje && actual.activa === entrada.activa) {
          return ok({ agencia: actual, yaEstaba: true });
        }
        if (actual.version !== entrada.version) return err("VERSION_DESACTUALIZADA");
        const nueva = await tx.agencias.cambiar(empresaId, actual, {
          porcentaje,
          activa: entrada.activa,
        });
        if (nueva === null) return err("VERSION_DESACTUALIZADA");
        await dejarConstancia(tx, contexto, previo.valor.persona, {
          accion: "AGENCIA_CAMBIADA",
          entidad: "agencia",
          entidadId: nueva.id,
          antes: datos(actual),
          despues: datos(nueva),
        });
        return ok({ agencia: nueva, yaEstaba: false });
      },
    );
  };
}
