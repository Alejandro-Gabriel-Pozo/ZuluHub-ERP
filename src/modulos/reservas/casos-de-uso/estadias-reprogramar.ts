import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { conservarLasMarcas } from "../dominio/bloqueos";
import { nochesDeLaEstadia } from "../dominio/estadias";
import { exigirQueLaHabitacionAdmita } from "./armado-de-la-estadia";
import { dejarConstancia, ES_UUID, hoyDelPedido, prepararCaso } from "./comun";
import type { DependenciasDeReservas } from "./contrato";
import type { ErrorDeReservas } from "./errores";
import { resumenParaLaConstancia } from "./constancia-de-estadia";
import { estadiaBloqueada } from "./estadias";
import type { SalidaDeUnCambioDeEstado } from "./estadias-ciclo";
import { habitacionBloqueada } from "./habitaciones";
import { anularPorCambio, marcarLasNoDormidas, volverADormir } from "./precio-por-cambio";
import { traducirErrores } from "./traducir";

type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;

export type EntradaDeReprogramarEstadia = Readonly<{
  estadiaId: string;
  /** La versión que vio quien reprograma: si cambió mientras tanto, no se pisa. */
  versionEsperada: number;
  /** La habitación de las noches nuevas (la misma, o otra de la misma sucursal). */
  habitacionId: string;
  entrada: string;
  salida: string;
}>;

/**
 * Reprogramar una estadía abierta (guard `estadias.reprogramar`; la sucursal en el alcance): otras fechas y/o otra habitación de la misma sucursal. Confirmada: se cambia todo y todas las
 * noches se ocupan de nuevo. Con el huésped adentro: la entrada ya registrada no se mueve; se puede cambiar la salida (siempre después de hoy) y la habitación, y el cambio rige DESDE HOY:
 * las noches ya vividas quedan en la habitación en que se vivieron y las que siguen pasan a la nueva (cambio de habitación). Se libera lo anterior (`ESTADIA_REPROGRAMADA`) y se ocupa
 * lo nuevo en la misma transacción, con la constancia; si la nueva habitación está ocupada esas noches, la base rechaza (`RECURSO_OCUPADO`) y no queda nada a medias. Repetición
 * (`SIN_CAMBIOS`): pedir lo que la estadía ya tiene devuelve `yaEstaba` sin escribir ni auditar, aunque la versión sea vieja. Concurrencia: la estadía y la habitación se toman `FOR UPDATE`;
 * control de versión (`VERSION_DESACTUALIZADA`).
 */
export function armarReprogramarEstadia(dependencias: DependenciasDeReservas) {
  return async function reprogramarEstadia(
    contexto: ContextoOperativo,
    entrada: EntradaDeReprogramarEstadia,
  ): Promise<R<SalidaDeUnCambioDeEstado>> {
    if (!ES_UUID.test(entrada.estadiaId) || !ES_UUID.test(entrada.habitacionId)) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    if (!Number.isSafeInteger(entrada.versionEsperada) || entrada.versionEsperada < 1) {
      return err("VERSION_DESACTUALIZADA");
    }
    const noches = nochesDeLaEstadia(entrada.entrada, entrada.salida);
    if (!noches.ok) return noches;
    const hoy = hoyDelPedido(contexto);
    if (!hoy.ok) return hoy;
    const pedido = noches.valor;
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeUnCambioDeEstado>> => {
          const previo = await prepararCaso(
            tx,
            contexto,
            dependencias.reglas,
            "estadias.reprogramar",
          );
          if (!previo.ok) return previo;
          const actual = await estadiaBloqueada(tx, contexto, entrada.estadiaId);
          if (!actual.ok) return actual;
          const e = actual.valor;
          if (e.estado !== "CONFIRMADA" && e.estado !== "EN_CASA") return err("ESTADIA_CERRADA");
          const enCasa = e.estado === "EN_CASA";
          if (enCasa && pedido.entrada !== e.entrada) return err("ENTRADA_YA_REGISTRADA");
          if (
            e.habitacionId === entrada.habitacionId &&
            e.entrada === pedido.entrada &&
            e.salida === pedido.salida
          ) {
            return ok({ estadia: e, yaEstaba: true });
          }
          if (e.version !== entrada.versionEsperada) return err("VERSION_DESACTUALIZADA");
          if (enCasa && pedido.salida <= hoy.valor) return err("RANGO_DE_NOCHES_INVALIDO"); // salir antes es registrar la salida
          const habitacion = await habitacionBloqueada(tx, contexto, entrada.habitacionId);
          if (!habitacion.ok) return habitacion;
          const h = habitacion.valor;
          if (h.sucursalId !== e.sucursalId) return err("HABITACION_DE_OTRA_SUCURSAL");
          const admite = await exigirQueLaHabitacionAdmita(tx, contexto, h.id, e.armadoId);
          if (!admite.ok) return admite; // con armado, la habitación nueva tiene que admitirlo
          // Con el huésped adentro, mudarlo a una habitación bloqueada a esta hora es entrar en ella (DEC-RES-175).
          if (
            enCasa &&
            h.id !== e.habitacionId &&
            (await tx.bloqueos.vigenteAhora(contexto.empresaId, h.id, contexto.ahora))
          ) {
            return err("HABITACION_BLOQUEADA");
          }
          // Desde cuándo rige la habitación nueva: con el huésped adentro, desde hoy; si no, desde la entrada.
          const desdeCuando = enCasa ? hoy.valor : pedido.entrada;
          if (desdeCuando < h.activoDesde) return err("HABITACION_AUN_NO_ACTIVA");
          if (h.inactivoDesde !== null && h.inactivoDesde < pedido.salida) {
            return err("HABITACION_DADA_DE_BAJA");
          }
          const tramos = await tx.estadias.ocupacionesVigentes(contexto.empresaId, e.id);
          // Primero se libera (la exclusión no deja dos vigentes en la misma habitación y noche) y después se ocupa lo nuevo.
          await tx.estadias.liberarOcupaciones(
            contexto.empresaId,
            e.id,
            "ESTADIA_REPROGRAMADA",
            contexto.ahora,
          );
          if (enCasa) {
            for (const t of tramos) {
              if (t.desde >= desdeCuando) continue;
              await tx.estadias.ocupar(contexto.empresaId, {
                sucursalId: e.sucursalId,
                habitacionId: t.habitacionId,
                estadiaId: e.id,
                desde: t.desde,
                hasta: t.hasta < desdeCuando ? t.hasta : desdeCuando,
                creadaEn: contexto.ahora,
                bajoBloqueoId: t.bajoBloqueoId,
              });
            }
          }
          // Lo que ya tenía bajo un bloqueo en esa habitación sigue así (0314); una noche bloqueada que no tenía la rechaza la base.
          const nuevo = {
            habitacionId: entrada.habitacionId,
            desde: desdeCuando,
            hasta: pedido.salida,
            bajoBloqueoId: null,
          };
          for (const t of conservarLasMarcas([nuevo], tramos)) {
            await tx.estadias.ocupar(contexto.empresaId, {
              ...t,
              sucursalId: e.sucursalId,
              estadiaId: e.id,
              creadaEn: contexto.ahora,
            });
          }
          const cambiada = await tx.estadias.reprogramar(contexto.empresaId, e.id, e.version, {
            habitacionId: entrada.habitacionId,
            entrada: pedido.entrada,
            salida: pedido.salida,
          });
          if (cambiada === null) return err("VERSION_DESACTUALIZADA");
          const persona = previo.valor.persona;
          if (enCasa) {
            // Acortar con el huésped adentro es una salida anticipada (SUPUESTO DEC-RES-060): las noches que deja de dormir se cobran; si después se alarga, se vuelven a dormir.
            await marcarLasNoDormidas(tx, contexto, persona, e, pedido.salida);
            await volverADormir(tx, contexto, persona, e, pedido.salida);
          } else {
            await anularPorCambio(tx, contexto, persona, e, pedido, "REPROGRAMADA");
          }
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "ESTADIA_REPROGRAMADA",
            entidad: "estadia",
            entidadId: e.id,
            antes: resumenParaLaConstancia(e),
            despues: resumenParaLaConstancia(cambiada),
          });
          return ok({ estadia: cambiada, yaEstaba: false });
        },
      ),
      [
        "RECURSO_OCUPADO",
        "HABITACION_NO_ENCONTRADA",
        "RANGO_DE_NOCHES_INVALIDO",
        "ESTADIA_CERRADA",
        "ENTRADA_YA_REGISTRADA",
        "HABITACION_NO_ADMITE_ARMADO",
      ],
    );
  };
}
