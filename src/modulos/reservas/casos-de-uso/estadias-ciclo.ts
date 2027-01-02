import { habitacionBloqueada } from "./habitaciones";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { motivoDeCancelacionDesdeTexto } from "../../../primitivas/texto/motivo-de-cancelacion-de-estadia";
import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { diasEntre } from "../dominio/bloqueos";
import { puedeMarcarNoShow, puedeRegistrarEntrada, salidaAcortada } from "../dominio/estadias";
import type { Estadia } from "../persistencia/repositorio-de-estadias";
import { dejarConstancia, ES_UUID, hoyDelPedido, prepararCaso } from "./comun";
import { jornadaDeHoy } from "./jornada";
import { bloquearCuentaYEstadia } from "./cuenta-en-tx";
import { faltaCobrarDirectoEnTx } from "./falta-cobrar-directo-en-tx";
import type { DependenciasDeReservas } from "./contrato";
import type { ErrorDeReservas } from "./errores";
import { resumenParaLaConstancia } from "./constancia-de-estadia";
import { estadiaBloqueada } from "./estadias";
import { anularPorCambio, marcarLasNoDormidas } from "./precio-por-cambio";
import { fichaDelHuespedEnTx, fichaYaVinculada, type FichaDelHuesped } from "./ficha-del-huesped";
import { traducirErrores } from "./traducir";

type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;

export type EntradaDeUnaEstadia = Readonly<{ estadiaId: string }>;
export type SalidaDeUnCambioDeEstado = Readonly<{ estadia: Estadia; yaEstaba: boolean }>;
export type SalidaDeRegistrarEntrada = SalidaDeUnCambioDeEstado &
  /** `null` en una repetición de una entrada cuya estadía no tiene ficha: no se vuelve a escribir. */
  Readonly<{ ficha: FichaDelHuesped | null }>;

/**
 * Registrar la entrada (check-in) de una estadía confirmada (guard `estadias.registrar_entrada`; la sucursal en el alcance): pasa a EN_CASA con quién y cuándo. Rige desde el día de la
 * entrada y hasta la noche anterior a la salida (`ENTRADA_ANTES_DE_FECHA`, `ESTADIA_VENCIDA`). Repetición (`YA_ESTABA`): una estadía que ya está en casa devuelve `yaEstaba` sin escribir ni
 * auditar; desde cualquier otro estado, `TRANSICION_NO_PERMITIDA`. Concurrencia: la estadía se toma `FOR UPDATE` y el cambio es un `UPDATE` condicionado al estado.
 * En la misma transacción arma la ficha del huésped (`fichaDelHuespedEnTx`, DEC-RES-105), que nunca traba la entrada.
 */
export function armarRegistrarEntrada(dependencias: DependenciasDeReservas) {
  return async function registrarEntrada(
    contexto: ContextoOperativo,
    entrada: EntradaDeUnaEstadia,
  ): Promise<R<SalidaDeRegistrarEntrada>> {
    if (!ES_UUID.test(entrada.estadiaId)) return err("IDENTIFICADOR_INVALIDO");
    const hoy = hoyDelPedido(contexto);
    if (!hoy.ok) return hoy;
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeRegistrarEntrada>> => {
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
          if (e.estado === "EN_CASA") {
            return ok({ estadia: e, yaEstaba: true, ficha: fichaYaVinculada(e) });
          }
          if (e.estado !== "CONFIRMADA") return err("TRANSICION_NO_PERMITIDA");
          const puede = puedeRegistrarEntrada(
            hoy.valor,
            e.entrada as FechaCivil,
            e.salida as FechaCivil,
          );
          if (!puede.ok) return puede;
          // La habitación se toma FOR UPDATE (orden estadía → habitación → bloqueo): cargar un bloqueo a la vez espera, y el que ya entró se ve. Bloqueada a esta hora, no se entra (DEC-RES-175).
          const habitacion = await habitacionBloqueada(tx, contexto, e.habitacionId);
          if (!habitacion.ok) return habitacion;
          if (await tx.bloqueos.vigenteAhora(contexto.empresaId, e.habitacionId, contexto.ahora)) {
            return err("HABITACION_BLOQUEADA");
          }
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
          const ficha = await fichaDelHuespedEnTx(
            tx,
            contexto,
            dependencias.reglas,
            previo.valor.persona,
            e,
          );
          // Vincular la ficha sube la versión de la estadía: se devuelve la vigente, no la de antes del vínculo.
          if (ficha.estado !== "VINCULADA") {
            return ok({ estadia: cambiada, yaEstaba: false, ficha });
          }
          const vigente = await estadiaBloqueada(tx, contexto, e.id);
          if (!vigente.ok) return vigente;
          return ok({ estadia: vigente.valor, yaEstaba: false, ficha });
        },
      ),
      ["TRANSICION_NO_PERMITIDA"],
    );
  };
}

/** Con saldo sin cobrar, la salida pide confirmar lo que se vio. `saldo`: `null` para quien no puede ver cuentas. */
export type SalidaConSaldo = Readonly<{ codigo: "SALIDA_CON_SALDO"; saldo: string | null }>;
/** Lo que confirma quien no puede ver cuentas: sabe que queda un saldo, no cuánto. */
export const SALDO_SIN_IMPORTE = "SIN_IMPORTE";
export type EntradaDeRegistrarSalida = EntradaDeUnaEstadia &
  /** Lo que la persona vio al confirmar «registrar la salida igual»: el importe, o `SIN_IMPORTE`. Sin saldo no hace falta. */
  Readonly<{ saldoVisto?: string | undefined }>;

export type SalidaDeRegistrarSalida = SalidaDeUnCambioDeEstado &
  Readonly<{ nochesLiberadas: number }>;

/**
 * Registrar la salida (check-out) de una estadía en casa (guard `estadias.registrar_salida`; la sucursal en el alcance): pasa a FINALIZADA. Si es antes de la salida prevista (salida
 * anticipada) la estadía se acorta hasta hoy, pero siempre queda al menos la primera noche, y las noches que sobran se liberan con su motivo y su precio queda marcado como no dormido (se cobra igual), todo en la misma transacción. Repetición
 * (`YA_ESTABA`): una estadía ya finalizada devuelve `yaEstaba` sin escribir ni auditar; desde otro estado que no sea en casa, `TRANSICION_NO_PERMITIDA`. Concurrencia: la cuenta y la estadía se
 * toman `FOR UPDATE` (el orden del cobro); dos salidas a la vez se serializan y la segunda ve lo hecho por la primera.
 * Con saldo sin cobrar avisa y DEJA SEGUIR (no lo traba): sin `saldoVisto` igual a lo que falta en ese momento no escribe nada y devuelve `SALIDA_CON_SALDO`; con él sale y la constancia guarda el
 * saldo. Un cobro o un consumo simultáneo cambia lo que falta y vuelve a preguntar.
 */
export function armarRegistrarSalida(dependencias: DependenciasDeReservas) {
  return async function registrarSalida(
    contexto: ContextoOperativo,
    entrada: EntradaDeRegistrarSalida,
  ): Promise<
    Resultado<SalidaDeRegistrarSalida, ErrorDeReservas | ErrorDePersistencia | SalidaConSaldo>
  > {
    if (!ES_UUID.test(entrada.estadiaId)) return err("IDENTIFICADOR_INVALIDO");
    const hoy = hoyDelPedido(contexto);
    if (!hoy.ok) return hoy;
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (
          tx,
        ): Promise<
          Resultado<SalidaDeRegistrarSalida, ErrorDeReservas | ErrorDePersistencia | SalidaConSaldo>
        > => {
          const previo = await prepararCaso(
            tx,
            contexto,
            dependencias.reglas,
            "estadias.registrar_salida",
          );
          if (!previo.ok) return previo;
          const tomadas = await bloquearCuentaYEstadia(tx, contexto, entrada.estadiaId);
          if (!tomadas.ok) return tomadas;
          const { estadia: e, cuenta } = tomadas.valor;
          if (e.estado === "FINALIZADA")
            return ok({ estadia: e, yaEstaba: true, nochesLiberadas: 0 });
          if (e.estado !== "EN_CASA") return err("TRANSICION_NO_PERMITIDA");
          const { directo: falta } = await faltaCobrarDirectoEnTx(tx, contexto, e, cuenta);
          if (falta !== "0.00") {
            const veCuentas = (
              await exigirAccion(dependencias.reglas, "folios.ver", () =>
                tx.autorizacion.delActor(contexto),
              )
            ).ok;
            if (entrada.saldoVisto !== (veCuentas ? falta : SALDO_SIN_IMPORTE)) {
              return err({
                codigo: "SALIDA_CON_SALDO" as const,
                saldo: veCuentas ? falta : null,
              });
            }
          }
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
                bajoBloqueoId: t.bajoBloqueoId,
              });
            }
            nochesLiberadas = diasEntre(acortada, e.salida as FechaCivil);
            // Mudado y se va sin haber dormido en la habitación nueva: la base exige que la última noche sea de la habitación de la estadía, y al finalizar ya no se puede cambiar; se vuelve antes, en la misma transacción.
            const dondeDurmio = tramos.filter((t) => t.desde < acortada).at(-1)?.habitacionId;
            if (dondeDurmio !== undefined && dondeDurmio !== e.habitacionId) {
              const devuelta = await tx.estadias.reprogramar(contexto.empresaId, e.id, e.version, {
                habitacionId: dondeDurmio,
                entrada: e.entrada,
                salida: acortada,
              });
              if (devuelta === null)
                throw new Error("la habitación no se pudo fijar estando tomada");
            }
            await marcarLasNoDormidas(tx, contexto, previo.valor.persona, e, acortada);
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
            despues: {
              ...resumenParaLaConstancia(cambiada),
              ...(falta === "0.00" ? {} : { saldoPendiente: falta }),
            },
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
 * constancia. Desde la jornada siguiente a la de la entrada; en la jornada de la entrada pide además `estadias.marcar_no_show_anticipado` (de gerencia); antes, `NO_SHOW_ANTICIPADO` (DEC-RES-140). Repetición (`YA_ESTABA`): una ya marcada devuelve `yaEstaba` sin escribir ni auditar;
 * desde otro estado, `TRANSICION_NO_PERMITIDA`. Concurrencia: la estadía se toma `FOR UPDATE`.
 */
export function armarMarcarNoShow(dependencias: DependenciasDeReservas) {
  return async function marcarNoShow(
    contexto: ContextoOperativo,
    entrada: EntradaDeUnaEstadia,
  ): Promise<R<SalidaDeUnCambioDeEstado>> {
    if (!ES_UUID.test(entrada.estadiaId)) return err("IDENTIFICADOR_INVALIDO");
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
          const jornada = await jornadaDeHoy(tx, contexto, e.sucursalId);
          if (!jornada.ok) return jornada;
          const puede = puedeMarcarNoShow(jornada.valor, e.entrada as FechaCivil);
          if (!puede.ok) return puede;
          if (puede.valor === "ANTES_DE_HORA") {
            const permiso = await exigirAccion(
              dependencias.reglas,
              "estadias.marcar_no_show_anticipado",
              () => tx.autorizacion.delActor(contexto),
            );
            if (!permiso.ok) return permiso;
          }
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
