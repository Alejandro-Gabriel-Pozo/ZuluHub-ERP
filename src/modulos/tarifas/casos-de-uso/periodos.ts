import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok } from "../../../primitivas/resultado/resultado";
import { nochesDelPeriodo } from "../dominio/tarifas";
import type { Periodo, Tarifa } from "../persistencia/repositorio-de-tarifas";
import {
  cerrarCarga,
  dejarConstancia,
  esId,
  esVersion,
  prepararCaso,
  tarifaBloqueada,
  type R,
} from "./comun";
import type { DependenciasDeTarifas } from "./contrato";
import { traducirErrores } from "./traducir";

export type EntradaDeAgregarPeriodo = Readonly<{
  /** Lo genera la pantalla por intento: es el id del período y la clave de idempotencia. */
  id: string;
  tarifaId: string;
  versionEsperada: number;
  /** La primera noche (`AAAA-MM-DD`). */
  desde: string;
  /** El día siguiente a la última noche (`AAAA-MM-DD`). */
  hasta: string;
}>;
export type SalidaDeCargaEnTarifa<T> = Readonly<{ tarifa: Tarifa; yaExistia: boolean } & T>;

/**
 * Agregar un período (temporada) a una tarifa (guard `tarifas.editar`): `[desde, hasta)`, de 1 a 366 noches. Los períodos vigentes de una tarifa no se pisan: la base los excluye
 * (`PERIODO_SUPERPUESTO`), también pedidos a la vez. Con la versión de la tarifa (dos ediciones a la vez: la segunda, `VERSION_DESACTUALIZADA`). Repetición (`CLAVE_DE_IDEMPOTENCIA`): el
 * mismo pedido devuelve el período ya cargado sin escribir ni auditar, aunque la versión haya cambiado por esa misma carga; el mismo id con otro contenido es `CLAVE_REUTILIZADA`.
 */
export function armarAgregarPeriodo(dependencias: DependenciasDeTarifas) {
  return async function agregarPeriodo(
    contexto: ContextoOperativo,
    entrada: EntradaDeAgregarPeriodo,
  ): Promise<R<SalidaDeCargaEnTarifa<{ periodo: Periodo }>>> {
    if (!esId(entrada.id) || !esId(entrada.tarifaId)) return err("IDENTIFICADOR_INVALIDO");
    if (!esVersion(entrada.versionEsperada)) return err("VERSION_DESACTUALIZADA");
    const noches = nochesDelPeriodo(entrada.desde, entrada.hasta);
    if (!noches.ok) return noches;
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeCargaEnTarifa<{ periodo: Periodo }>>> => {
          const previo = await prepararCaso(tx, contexto, dependencias.reglas, "tarifas.editar");
          if (!previo.ok) return previo;
          const actual = await tarifaBloqueada(tx, contexto, entrada.tarifaId);
          if (!actual.ok) return actual;
          const tarifa = actual.valor;
          const existente = await tx.tarifas.periodoPorId(contexto.empresaId, entrada.id);
          if (existente !== null) {
            const mismo =
              existente.tarifaId === tarifa.id &&
              existente.desde === noches.valor.desde &&
              existente.hasta === noches.valor.hasta;
            return mismo
              ? ok({ tarifa, periodo: existente, yaExistia: true })
              : err("CLAVE_REUTILIZADA");
          }
          const cerrada = await cerrarCarga(tx, contexto, tarifa, entrada.versionEsperada);
          if (!cerrada.ok) return cerrada;
          const periodo = await tx.tarifas.insertarPeriodo(contexto.empresaId, {
            id: entrada.id,
            sucursalId: tarifa.sucursalId,
            tarifaId: tarifa.id,
            desde: noches.valor.desde,
            hasta: noches.valor.hasta,
            cargadoEn: contexto.ahora,
            cargadoPor: previo.valor.persona,
          });
          // Con la tarifa tomada nadie insertó ese id entre medio en esta empresa; si no escribió, el id es de otra empresa.
          if (periodo === undefined) return err("CLAVE_REUTILIZADA");
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "PERIODO_DE_TARIFA_AGREGADO",
            entidad: "periodo_de_tarifa",
            entidadId: periodo.id,
            despues: { tarifaId: tarifa.id, desde: periodo.desde, hasta: periodo.hasta },
          });
          return ok({ tarifa: cerrada.valor, periodo, yaExistia: false });
        },
      ),
      ["PERIODO_SUPERPUESTO", "RANGO_DE_NOCHES_INVALIDO"],
    );
  };
}

export type EntradaDeDarDeBajaPeriodo = Readonly<{
  tarifaId: string;
  periodoId: string;
  versionEsperada: number;
}>;
export type SalidaDeBajaDePeriodo = Readonly<{
  tarifa: Tarifa;
  periodo: Periodo;
  yaEstaba: boolean;
}>;

/**
 * Dar de baja un período (guard `tarifas.editar`): deja de cotizar sus noches y libera esas noches para otro período; sus valores y reglas quedan como historia. Lo ya reservado no
 * cambia (tiene su precio copiado). Con la versión de la tarifa. Repetición (`YA_ESTABA`): darlo de baja dos veces devuelve `yaEstaba` sin escribir ni auditar.
 */
export function armarDarDeBajaPeriodo(dependencias: DependenciasDeTarifas) {
  return async function darDeBajaPeriodo(
    contexto: ContextoOperativo,
    entrada: EntradaDeDarDeBajaPeriodo,
  ): Promise<R<SalidaDeBajaDePeriodo>> {
    if (!esId(entrada.tarifaId) || !esId(entrada.periodoId)) return err("IDENTIFICADOR_INVALIDO");
    if (!esVersion(entrada.versionEsperada)) return err("VERSION_DESACTUALIZADA");
    return dependencias.transacciones.ejecutar(
      { contexto },
      async (tx): Promise<R<SalidaDeBajaDePeriodo>> => {
        const previo = await prepararCaso(tx, contexto, dependencias.reglas, "tarifas.editar");
        if (!previo.ok) return previo;
        const actual = await tarifaBloqueada(tx, contexto, entrada.tarifaId);
        if (!actual.ok) return actual;
        const tarifa = actual.valor;
        const periodo = await tx.tarifas.periodoPorId(contexto.empresaId, entrada.periodoId);
        if (periodo === null || periodo.tarifaId !== tarifa.id) return err("PERIODO_NO_ENCONTRADO");
        if (!periodo.vigente) return ok({ tarifa, periodo, yaEstaba: true });
        const cerrada = await cerrarCarga(tx, contexto, tarifa, entrada.versionEsperada);
        if (!cerrada.ok) return cerrada;
        const dado = await tx.tarifas.darDeBajaPeriodo(contexto.empresaId, periodo.id, {
          por: previo.valor.persona,
          en: contexto.ahora,
        });
        // Con la tarifa tomada nadie lo dio de baja entre medio: si no escribió, es un estado imposible y no se confirma nada.
        if (dado === null)
          throw new Error("el período no se pudo dar de baja estando la tarifa tomada");
        await dejarConstancia(tx, contexto, previo.valor.persona, {
          accion: "PERIODO_DE_TARIFA_DADO_DE_BAJA",
          entidad: "periodo_de_tarifa",
          entidadId: periodo.id,
          antes: { vigente: true },
          despues: { vigente: false },
        });
        return ok({ tarifa: cerrada.valor, periodo: dado, yaEstaba: false });
      },
    );
  };
}
