import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { motivoDeCancelacionDesdeTexto } from "../../../primitivas/texto/motivo-de-cancelacion-de-estadia";
import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { diasEntre } from "../dominio/bloqueos";
import {
  nochesDeLaEstadia,
  puedeMarcarNoShow,
  puedeRegistrarEntrada,
  salidaAcortada,
} from "../dominio/estadias";
import type { Estadia } from "../persistencia/repositorio-de-estadias";
import { exigirQueLaHabitacionAdmita } from "./armado-de-la-estadia";
import { dejarConstancia, ES_UUID, hoyDelPedido, prepararCaso } from "./comun";
import type { DependenciasDeReservas } from "./contrato";
import type { ErrorDeReservas } from "./errores";
import { estadiaBloqueada, resumenParaLaConstancia } from "./estadias";
import { habitacionBloqueada } from "./habitaciones";
import { anularPorCambio } from "./precio-en-tx";
import { traducirErrores } from "./traducir";

type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;

export type EntradaDeUnaEstadia = Readonly<{ estadiaId: string }>;
export type SalidaDeUnCambioDeEstado = Readonly<{ estadia: Estadia; yaEstaba: boolean }>;

/**
 * Registrar la entrada (check-in) de una estadía confirmada (guard `estadias.registrar_entrada`; la sucursal en el alcance): pasa a EN_CASA con quién y cuándo. Rige desde el día de la
 * entrada y hasta la noche anterior a la salida (`ENTRADA_ANTES_DE_FECHA`, `ESTADIA_VENCIDA`). Repetición (`YA_ESTABA`): una estadía que ya está en casa devuelve `yaEstaba` sin escribir ni
 * auditar; desde cualquier otro estado, `TRANSICION_NO_PERMITIDA`. Concurrencia: la estadía se toma `FOR UPDATE` y el cambio es un `UPDATE` condicionado al estado.
 */
export function armarRegistrarEntrada(dependencias: DependenciasDeReservas) {
  return async function registrarEntrada(
    contexto: ContextoOperativo,
    entrada: EntradaDeUnaEstadia,
  ): Promise<R<SalidaDeUnCambioDeEstado>> {
    if (!ES_UUID.test(entrada.estadiaId)) return err("IDENTIFICADOR_INVALIDO");
    const hoy = hoyDelPedido(contexto);
    if (!hoy.ok) return hoy;
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeUnCambioDeEstado>> => {
          const previo = await prepararCaso(
            tx,
            contexto,
            dependencias.reglas,
            "estadias.registrar_entrada",
          );
          if (!previo.ok) return previo;
          const actual = await estadiaBloqueada(tx, contexto, entrada.estadiaId);
          if (!actual.ok) return actual;
          const e = actual.valor;
          if (e.estado === "EN_CASA") return ok({ estadia: e, yaEstaba: true });
          if (e.estado !== "CONFIRMADA") return err("TRANSICION_NO_PERMITIDA");
          const puede = puedeRegistrarEntrada(
            hoy.valor,
            e.entrada as FechaCivil,
            e.salida as FechaCivil,
          );
          if (!puede.ok) return puede;
          const cambiada = await tx.estadias.registrarEntrada(contexto.empresaId, e.id, {
            por: previo.valor.persona,
            en: contexto.ahora,
          });
          // Con la estadía tomada FOR UPDATE nadie más la cambió entre medio: si no escribió, es un estado imposible y no se confirma nada.
          if (cambiada === null) throw new Error("la entrada no se pudo registrar estando tomada");
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "ESTADIA_ENTRADA_REGISTRADA",
            entidad: "estadia",
            entidadId: e.id,
            antes: { estado: e.estado },
            despues: { estado: cambiada.estado },
          });
          return ok({ estadia: cambiada, yaEstaba: false });
        },
      ),
      ["TRANSICION_NO_PERMITIDA"],
    );
  };
}

export type SalidaDeRegistrarSalida = SalidaDeUnCambioDeEstado &
  Readonly<{ nochesLiberadas: number }>;

/**
 * Registrar la salida (check-out) de una estadía en casa (guard `estadias.registrar_salida`; la sucursal en el alcance): pasa a FINALIZADA. Si es antes de la salida prevista (salida
 * anticipada) la estadía se acorta hasta hoy, pero siempre queda al menos la primera noche, y las noches que sobran se liberan con su motivo, todo en la misma transacción. Repetición
 * (`YA_ESTABA`): una estadía ya finalizada devuelve `yaEstaba` sin escribir ni auditar; desde otro estado que no sea en casa, `TRANSICION_NO_PERMITIDA`. Concurrencia: la estadía se toma
 * `FOR UPDATE`; dos salidas a la vez se serializan y la segunda ve lo hecho por la primera.
 */
export function armarRegistrarSalida(dependencias: DependenciasDeReservas) {
  return async function registrarSalida(
    contexto: ContextoOperativo,
    entrada: EntradaDeUnaEstadia,
  ): Promise<R<SalidaDeRegistrarSalida>> {
    if (!ES_UUID.test(entrada.estadiaId)) return err("IDENTIFICADOR_INVALIDO");
    const hoy = hoyDelPedido(contexto);
    if (!hoy.ok) return hoy;
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeRegistrarSalida>> => {
          const previo = await prepararCaso(
            tx,
            contexto,
            dependencias.reglas,
            "estadias.registrar_salida",
          );
          if (!previo.ok) return previo;
          const actual = await estadiaBloqueada(tx, contexto, entrada.estadiaId);
          if (!actual.ok) return actual;
          const e = actual.valor;
          if (e.estado === "FINALIZADA")
            return ok({ estadia: e, yaEstaba: true, nochesLiberadas: 0 });
          if (e.estado !== "EN_CASA") return err("TRANSICION_NO_PERMITIDA");
          const acortada = salidaAcortada(
            hoy.valor,
            e.entrada as FechaCivil,
            e.salida as FechaCivil,
          );
          let nochesLiberadas = 0;
          if (acortada !== null) {
            // Se libera todo y se vuelve a ocupar lo que se queda (las noches ya vividas, cada una en su habitación), antes de cerrar la estadía.
            const tramos = await tx.estadias.ocupacionesVigentes(contexto.empresaId, e.id);
            await tx.estadias.liberarOcupaciones(
              contexto.empresaId,
              e.id,
              "SALIDA_ANTICIPADA",
              contexto.ahora,
            );
            for (const t of tramos) {
              if (t.desde >= acortada) continue;
              const hasta = t.hasta < acortada ? t.hasta : acortada;
              await tx.estadias.ocupar(contexto.empresaId, {
                sucursalId: e.sucursalId,
                habitacionId: t.habitacionId,
                estadiaId: e.id,
                desde: t.desde,
                hasta,
                creadaEn: contexto.ahora,
              });
            }
            nochesLiberadas = diasEntre(acortada, e.salida as FechaCivil);
            await anularPorCambio(
              tx,
              contexto,
              previo.valor.persona,
              e,
              { entrada: e.entrada, salida: acortada },
              "SALIDA_ANTICIPADA",
            );
          }
          const cambiada = await tx.estadias.registrarSalida(contexto.empresaId, e.id, {
            por: previo.valor.persona,
            en: contexto.ahora,
            salida: acortada ?? e.salida,
          });
          if (cambiada === null) throw new Error("la salida no se pudo registrar estando tomada");
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "ESTADIA_SALIDA_REGISTRADA",
            entidad: "estadia",
            entidadId: e.id,
            antes: resumenParaLaConstancia(e),
            despues: resumenParaLaConstancia(cambiada),
          });
          return ok({ estadia: cambiada, yaEstaba: false, nochesLiberadas });
        },
      ),
      ["TRANSICION_NO_PERMITIDA"],
    );
  };
}

export type EntradaDeCancelarEstadia = Readonly<{ estadiaId: string; motivo: string }>;

/**
 * Cancelar una estadía confirmada (guard `estadias.cancelar`; la sucursal en el alcance), con su motivo: libera todas las noches en la misma transacción, con la constancia. Cancelar es siempre
 * posible y sin penalidad; una estadía con el huésped adentro no se cancela (se registra la salida). Repetición (`YA_ESTABA`): una ya cancelada devuelve `yaEstaba` sin escribir ni auditar;
 * desde otro estado, `TRANSICION_NO_PERMITIDA`. Concurrencia: la estadía se toma `FOR UPDATE`.
 */
export function armarCancelarEstadia(dependencias: DependenciasDeReservas) {
  return async function cancelarEstadia(
    contexto: ContextoOperativo,
    entrada: EntradaDeCancelarEstadia,
  ): Promise<R<SalidaDeUnCambioDeEstado>> {
    if (!ES_UUID.test(entrada.estadiaId)) return err("IDENTIFICADOR_INVALIDO");
    const motivo =
      typeof entrada.motivo === "string" ? motivoDeCancelacionDesdeTexto(entrada.motivo) : null;
    if (motivo === null || !motivo.ok) return err("MOTIVO_INVALIDO");
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeUnCambioDeEstado>> => {
          const previo = await prepararCaso(tx, contexto, dependencias.reglas, "estadias.cancelar");
          if (!previo.ok) return previo;
          const actual = await estadiaBloqueada(tx, contexto, entrada.estadiaId);
          if (!actual.ok) return actual;
          const e = actual.valor;
          if (e.estado === "CANCELADA") return ok({ estadia: e, yaEstaba: true });
          if (e.estado !== "CONFIRMADA") return err("TRANSICION_NO_PERMITIDA");
          await tx.estadias.liberarOcupaciones(
            contexto.empresaId,
            e.id,
            "ESTADIA_CANCELADA",
            contexto.ahora,
          );
          await anularPorCambio(tx, contexto, previo.valor.persona, e, null, "ESTADIA_CANCELADA");
          const cambiada = await tx.estadias.cancelar(contexto.empresaId, e.id, {
            por: previo.valor.persona,
            en: contexto.ahora,
            motivo: motivo.valor,
          });
          if (cambiada === null) throw new Error("la estadía no se pudo cancelar estando tomada");
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "ESTADIA_CANCELADA",
            entidad: "estadia",
            entidadId: e.id,
            antes: { estado: e.estado },
            despues: { estado: cambiada.estado, motivo: motivo.valor },
          });
          return ok({ estadia: cambiada, yaEstaba: false });
        },
      ),
      ["TRANSICION_NO_PERMITIDA", "MOTIVO_INVALIDO"],
    );
  };
}

/**
 * Marcar que el huésped no se presentó (guard `estadias.marcar_no_show`; la sucursal en el alcance) en una estadía confirmada: libera todas las noches en la misma transacción, con la
 * constancia. Recién desde el día de la entrada (`NO_SHOW_ANTICIPADO`; antes sería una cancelación). Repetición (`YA_ESTABA`): una ya marcada devuelve `yaEstaba` sin escribir ni auditar;
 * desde otro estado, `TRANSICION_NO_PERMITIDA`. Concurrencia: la estadía se toma `FOR UPDATE`.
 */
export function armarMarcarNoShow(dependencias: DependenciasDeReservas) {
  return async function marcarNoShow(
    contexto: ContextoOperativo,
    entrada: EntradaDeUnaEstadia,
  ): Promise<R<SalidaDeUnCambioDeEstado>> {
    if (!ES_UUID.test(entrada.estadiaId)) return err("IDENTIFICADOR_INVALIDO");
    const hoy = hoyDelPedido(contexto);
    if (!hoy.ok) return hoy;
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeUnCambioDeEstado>> => {
          const previo = await prepararCaso(
            tx,
            contexto,
            dependencias.reglas,
            "estadias.marcar_no_show",
          );
          if (!previo.ok) return previo;
          const actual = await estadiaBloqueada(tx, contexto, entrada.estadiaId);
          if (!actual.ok) return actual;
          const e = actual.valor;
          if (e.estado === "NO_SHOW") return ok({ estadia: e, yaEstaba: true });
          if (e.estado !== "CONFIRMADA") return err("TRANSICION_NO_PERMITIDA");
          const puede = puedeMarcarNoShow(hoy.valor, e.entrada as FechaCivil);
          if (!puede.ok) return puede;
          await tx.estadias.liberarOcupaciones(contexto.empresaId, e.id, "NO_SHOW", contexto.ahora);
          await anularPorCambio(tx, contexto, previo.valor.persona, e, null, "NO_SHOW");
          const cambiada = await tx.estadias.marcarNoShow(contexto.empresaId, e.id, {
            por: previo.valor.persona,
            en: contexto.ahora,
          });
          if (cambiada === null) throw new Error("la estadía no se pudo marcar estando tomada");
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "ESTADIA_NO_SHOW",
            entidad: "estadia",
            entidadId: e.id,
            antes: { estado: e.estado },
            despues: { estado: cambiada.estado },
          });
          return ok({ estadia: cambiada, yaEstaba: false });
        },
      ),
      ["TRANSICION_NO_PERMITIDA", "NO_SHOW_ANTICIPADO"],
    );
  };
}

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
              });
            }
          }
          await tx.estadias.ocupar(contexto.empresaId, {
            sucursalId: e.sucursalId,
            habitacionId: entrada.habitacionId,
            estadiaId: e.id,
            desde: desdeCuando,
            hasta: pedido.salida,
            creadaEn: contexto.ahora,
          });
          const cambiada = await tx.estadias.reprogramar(contexto.empresaId, e.id, e.version, {
            habitacionId: entrada.habitacionId,
            entrada: pedido.entrada,
            salida: pedido.salida,
          });
          if (cambiada === null) return err("VERSION_DESACTUALIZADA");
          await anularPorCambio(
            tx,
            contexto,
            previo.valor.persona,
            e,
            { entrada: pedido.entrada, salida: pedido.salida },
            "REPROGRAMADA",
          );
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
