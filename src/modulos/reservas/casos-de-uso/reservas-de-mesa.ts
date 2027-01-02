import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok } from "../../../primitivas/resultado/resultado";
import {
  DURACION_POR_DEFECTO_DE_UNA_MESA_EN_MINUTOS,
  tramoDeLaReserva,
} from "../dominio/reservas-de-mesa";
import { dejarConstancia, ES_UUID, exigirLaSucursal, hoyDelPedido, prepararCaso } from "./comun";
import type { DependenciasDeReservas } from "./contrato";
import { liberarFranjasEnTx } from "./franjas-en-tx";
import {
  conInicio,
  leerDatos,
  mesaDeSuAlcance,
  mismosDatos,
  ocupar,
  paraLaConstancia,
  reservaBloqueada,
  salidaConAvisos,
  type EntradaDeDatosDeReservaDeMesa,
  type R,
  type SalidaDeReservaDeMesa,
} from "./reservas-de-mesa-comun";
import { traducirErrores } from "./traducir";

export type {
  EntradaDeDatosDeReservaDeMesa,
  SalidaDeReservaDeMesa,
} from "./reservas-de-mesa-comun";

/** `id` lo genera la pantalla por intento: es el id de la reserva y la clave de idempotencia del alta. */
export type EntradaDeCrearReservaDeMesa = EntradaDeDatosDeReservaDeMesa & Readonly<{ id: string }>;
export type EntradaDeEditarReservaDeMesa = EntradaDeDatosDeReservaDeMesa &
  Readonly<{ reservaId: string; version: number }>;

/**
 * Reservar una mesa (guard `salon.reservar_mesa`; la sucursal de la mesa en el alcance). La reserva, su historial, su ocupación y la constancia entran juntos; la primera reserva de una mesa la deja como recurso reservable.
 * Concurrencia: la base no deja dos ocupaciones vigentes de la misma mesa que se superpongan; el segundo recibe `RECURSO_OCUPADO` y no se guarda nada.
 * Repetición (`CLAVE_DE_IDEMPOTENCIA`): el mismo pedido devuelve la reserva ya cargada sin escribir; el mismo id con otro contenido es `CLAVE_REUTILIZADA`.
 */
export function armarCrearReservaDeMesa(dependencias: DependenciasDeReservas) {
  return async function crearReservaDeMesa(
    contexto: ContextoOperativo,
    entrada: EntradaDeCrearReservaDeMesa,
  ): Promise<R<SalidaDeReservaDeMesa>> {
    const { empresaId } = contexto;
    if (!ES_UUID.test(entrada.id)) return err("IDENTIFICADOR_INVALIDO");
    const datos = leerDatos(entrada);
    if (!datos.ok) return datos;
    const id = entrada.id.toLowerCase();
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeReservaDeMesa>> => {
          const previo = await prepararCaso(
            tx,
            contexto,
            dependencias.reglas,
            "salon.reservar_mesa",
          );
          if (!previo.ok) return previo;
          const yaCargada = async (): Promise<R<SalidaDeReservaDeMesa> | null> => {
            const r = await tx.reservasDeMesa.porId(empresaId, id);
            if (r === null) return null;
            const alcance = await exigirLaSucursal(tx, contexto, r.sucursalId);
            if (!alcance.ok) return alcance;
            const pedida = await conInicio(tx, r.sucursalId, datos.valor);
            if (!pedida.ok) return pedida;
            return mismosDatos(r, pedida.valor)
              ? ok(await salidaConAvisos(tx, contexto, r, true))
              : err("CLAVE_REUTILIZADA");
          };
          const repetida = await yaCargada();
          if (repetida !== null) return repetida;
          const mesa = await mesaDeSuAlcance(tx, contexto, datos.valor.mesaId);
          if (!mesa.ok) return mesa;
          const sucursalId = mesa.valor.sucursalId;
          const pedido = await conInicio(tx, sucursalId, datos.valor);
          if (!pedido.ok) return pedido;
          const configuracion = await tx.reservasDeMesa.configuracion(empresaId, sucursalId);
          const tramo = tramoDeLaReserva(
            pedido.valor.inicio,
            configuracion?.duracionMinutos ?? DURACION_POR_DEFECTO_DE_UNA_MESA_EN_MINUTOS,
            contexto.ahora,
          );
          if (!tramo.ok) return tramo;
          const hoy = hoyDelPedido(contexto);
          if (!hoy.ok) return hoy;
          const autoria = { por: previo.valor.persona, en: contexto.ahora };
          const habilitada = await tx.reservasDeMesa.habilitarMesa(empresaId, {
            mesaId: datos.valor.mesaId,
            sucursalId,
            desde: hoy.valor,
            ...autoria,
          });
          const escrito = await tx.reservasDeMesa.insertar(empresaId, {
            id,
            sucursalId,
            ...pedido.valor,
            fin: tramo.valor.fin,
            ...autoria,
          });
          // No escribió: otra alta con ese id ganó (se lee lo hecho) o el id es de otra empresa (no se ve).
          if (!escrito) return (await yaCargada()) ?? err("CLAVE_REUTILIZADA");
          const reserva = await tx.reservasDeMesa.porId(empresaId, id);
          if (reserva === null) throw new Error("la reserva recién cargada no se lee");
          await tx.reservasDeMesa.anotarEstado(empresaId, reserva, { ...autoria, motivo: null });
          await ocupar(tx, contexto, reserva);
          if (habilitada) {
            await dejarConstancia(tx, contexto, previo.valor.persona, {
              accion: "MESA_HABILITADA_PARA_RESERVAS",
              entidad: "mesa",
              entidadId: reserva.mesaId,
              despues: { sucursalId },
            });
          }
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "RESERVA_DE_MESA_CREADA",
            entidad: "reserva_de_mesa",
            entidadId: id,
            despues: paraLaConstancia(reserva),
          });
          return ok(await salidaConAvisos(tx, contexto, reserva, false));
        },
      ),
      ["RECURSO_OCUPADO"],
    );
  };
}

/**
 * Editar una reserva CONFIRMADA (guard `salon.reservar_mesa`): mesa de la misma sucursal, horario, comensales, titular y teléfono. Conserva lo que duraba. Si cambian la mesa o el horario, libera y vuelve a ocupar en la misma
 * transacción (si el lugar nuevo está ocupado, no cambia nada). Repetición (`SIN_CAMBIOS`): si ya es eso, no escribe. Dos ediciones a la vez: la segunda ve otra versión (`VERSION_DESACTUALIZADA`).
 */
export function armarEditarReservaDeMesa(dependencias: DependenciasDeReservas) {
  return async function editarReservaDeMesa(
    contexto: ContextoOperativo,
    entrada: EntradaDeEditarReservaDeMesa,
  ): Promise<R<SalidaDeReservaDeMesa>> {
    const { empresaId } = contexto;
    if (!ES_UUID.test(entrada.reservaId)) return err("IDENTIFICADOR_INVALIDO");
    const datos = leerDatos(entrada);
    if (!datos.ok) return datos;
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeReservaDeMesa>> => {
          const previo = await prepararCaso(
            tx,
            contexto,
            dependencias.reglas,
            "salon.reservar_mesa",
          );
          if (!previo.ok) return previo;
          const actual = await reservaBloqueada(tx, contexto, entrada.reservaId);
          if (!actual.ok) return actual;
          const antes = actual.valor;
          if (antes.estado !== "CONFIRMADA") return err("RESERVA_DE_MESA_NO_EDITABLE");
          const pedido = await conInicio(tx, antes.sucursalId, datos.valor);
          if (!pedido.ok) return pedido;
          if (mismosDatos(antes, pedido.valor)) {
            return ok(await salidaConAvisos(tx, contexto, antes, true));
          }
          if (antes.version !== entrada.version) return err("VERSION_DESACTUALIZADA");
          const cambiaElLugar =
            antes.mesaId !== datos.valor.mesaId ||
            antes.inicio.getTime() !== pedido.valor.inicio.getTime();
          let fin = antes.fin;
          if (cambiaElLugar) {
            const mesa = await mesaDeSuAlcance(tx, contexto, datos.valor.mesaId);
            if (!mesa.ok) return mesa;
            if (mesa.valor.sucursalId !== antes.sucursalId) return err("MESA_NO_ENCONTRADA");
            const minutos = (antes.fin.getTime() - antes.inicio.getTime()) / 60_000;
            const tramo = tramoDeLaReserva(pedido.valor.inicio, minutos, contexto.ahora);
            if (!tramo.ok) return tramo;
            fin = tramo.valor.fin;
            const hoy = hoyDelPedido(contexto);
            if (!hoy.ok) return hoy;
            const habilitada = await tx.reservasDeMesa.habilitarMesa(empresaId, {
              mesaId: datos.valor.mesaId,
              sucursalId: antes.sucursalId,
              desde: hoy.valor,
              por: previo.valor.persona,
              en: contexto.ahora,
            });
            if (habilitada) {
              await dejarConstancia(tx, contexto, previo.valor.persona, {
                accion: "MESA_HABILITADA_PARA_RESERVAS",
                entidad: "mesa",
                entidadId: datos.valor.mesaId,
                despues: { sucursalId: antes.sucursalId },
              });
            }
            await liberarFranjasEnTx(
              tx,
              empresaId,
              { tipo: "MESA", reservaDeMesaId: antes.id, motivo: "MESA_CAMBIADA" },
              contexto.ahora,
            );
          }
          const despues = await tx.reservasDeMesa.cambiar(empresaId, antes.id, {
            ...pedido.valor,
            fin,
          });
          if (cambiaElLugar) await ocupar(tx, contexto, despues);
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "RESERVA_DE_MESA_EDITADA",
            entidad: "reserva_de_mesa",
            entidadId: antes.id,
            antes: paraLaConstancia(antes),
            despues: paraLaConstancia(despues),
          });
          return ok(await salidaConAvisos(tx, contexto, despues, false));
        },
      ),
      ["RECURSO_OCUPADO"],
    );
  };
}
