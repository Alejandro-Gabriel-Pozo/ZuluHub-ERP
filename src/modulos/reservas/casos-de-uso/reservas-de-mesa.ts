import type { ContextoOperativo } from "../../../contexto/contexto";
import { telefonoDesdeTexto } from "../../../primitivas/contacto/telefono";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { motivoDeCancelacionDesdeTexto } from "../../../primitivas/texto/motivo-de-cancelacion-de-estadia";
import { titularDeEstadiaDesdeTexto } from "../../../primitivas/texto/titular-de-estadia";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { comensalesDeCuenta, excedeLasSillas, type Mesa } from "../../salon/publico";
import {
  configuracionDeMesaValida,
  DURACION_POR_DEFECTO_DE_UNA_MESA_EN_MINUTOS,
  inicioDeLaReserva,
  tramoDeLaReserva,
  type AvisoDeReservaDeMesa,
} from "../dominio/reservas-de-mesa";
import type {
  ConfiguracionDeReservaDeMesa,
  EstadoDeReservaDeMesa,
  ReservaDeMesa,
} from "../persistencia/repositorio-de-reservas-de-mesa";
import { dejarConstancia, ES_UUID, exigirLaSucursal, hoyDelPedido, prepararCaso } from "./comun";
import type { DependenciasDeReservas, TxDeReservas } from "./contrato";
import type { ErrorDeReservas } from "./errores";
import { liberarFranjasEnTx, ocuparFranjasEnTx } from "./franjas-en-tx";
import { traducirErrores } from "./traducir";

type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;

export type EntradaDeDatosDeReservaDeMesa = Readonly<{
  mesaId: string;
  /** `AAAA-MM-DD` y `HH:MM` del comienzo, en Argentina. */
  fecha: string;
  hora: string;
  /** `null`: sin cargar. */
  comensales: number | null;
  titular: string;
  telefono?: string | undefined;
}>;

/** `id` lo genera la pantalla por intento: es el id de la reserva y la clave de idempotencia del alta. */
export type EntradaDeCrearReservaDeMesa = EntradaDeDatosDeReservaDeMesa & Readonly<{ id: string }>;
export type EntradaDeEditarReservaDeMesa = EntradaDeDatosDeReservaDeMesa &
  Readonly<{ reservaId: string; version: number }>;

export type SalidaDeReservaDeMesa = Readonly<{
  reserva: ReservaDeMesa;
  yaEstaba: boolean;
  /** No impiden nada: el sistema avisa y el negocio decide. */
  avisos: readonly AvisoDeReservaDeMesa[];
  /** Los comensales cargados que coinciden en ese horario en la sucursal, contando esta reserva. */
  comensalesEnElHorario: number;
}>;

type Leidos = Readonly<{
  mesaId: string;
  inicio: Date;
  comensales: number | null;
  titular: string;
  telefono: string | null;
}>;

function leerDatos(entrada: EntradaDeDatosDeReservaDeMesa): Resultado<Leidos, ErrorDeReservas> {
  if (!ES_UUID.test(entrada.mesaId)) return err("IDENTIFICADOR_INVALIDO");
  const titular = titularDeEstadiaDesdeTexto(entrada.titular);
  if (!titular.ok) return err("TITULAR_INVALIDO");
  const telefono =
    entrada.telefono === undefined || entrada.telefono.trim() === ""
      ? null
      : telefonoDesdeTexto(entrada.telefono);
  if (telefono !== null && !telefono.ok) return err("CONTACTO_INVALIDO");
  if (entrada.comensales !== null && !comensalesDeCuenta(entrada.comensales).ok) {
    return err("COMENSALES_INVALIDOS");
  }
  const inicio = inicioDeLaReserva(entrada.fecha, entrada.hora);
  if (!inicio.ok) return inicio;
  return ok({
    mesaId: entrada.mesaId.toLowerCase(),
    inicio: inicio.valor,
    comensales: entrada.comensales,
    titular: titular.valor,
    telefono: telefono === null ? null : telefono.valor,
  });
}

/** La mesa del salón, activa y de una sucursal del alcance de quien actúa. */
async function mesaDeSuAlcance(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  mesaId: string,
): Promise<R<Mesa>> {
  const mesa = await tx.mesas.obtener(contexto.empresaId, mesaId);
  if (mesa === null) return err("MESA_NO_ENCONTRADA");
  const alcance = await exigirLaSucursal(tx, contexto, mesa.sucursalId);
  if (!alcance.ok) return alcance;
  return mesa.activa ? ok(mesa) : err("MESA_INACTIVA");
}

async function salidaConAvisos(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  reserva: ReservaDeMesa,
  yaEstaba: boolean,
): Promise<SalidaDeReservaDeMesa> {
  const { empresaId } = contexto;
  const total = await tx.reservasDeMesa.comensalesEnElTramo(
    empresaId,
    reserva.sucursalId,
    reserva.inicio,
    reserva.fin,
  );
  const mesa = await tx.mesas.obtener(empresaId, reserva.mesaId);
  const configuracion = await tx.reservasDeMesa.configuracion(empresaId, reserva.sucursalId);
  const tope = configuracion?.topeDeComensales ?? null;
  const avisos: AvisoDeReservaDeMesa[] = [];
  if (reserva.comensales !== null && excedeLasSillas(reserva.comensales, mesa?.sillas ?? null)) {
    avisos.push("SUPERA_LAS_SILLAS");
  }
  if (tope !== null && total > tope) avisos.push("SUPERA_EL_TOPE");
  return { reserva, yaEstaba, avisos, comensalesEnElHorario: total };
}

const paraLaConstancia = (r: ReservaDeMesa) => ({
  sucursalId: r.sucursalId,
  mesaId: r.mesaId,
  inicio: r.inicio.toISOString(),
  fin: r.fin.toISOString(),
  comensales: r.comensales,
  titular: r.titular,
  telefono: r.telefono,
  estado: r.estado,
});

const mismosDatos = (r: ReservaDeMesa, d: Leidos): boolean =>
  r.mesaId === d.mesaId &&
  r.inicio.getTime() === d.inicio.getTime() &&
  r.comensales === d.comensales &&
  r.titular === d.titular &&
  r.telefono === d.telefono;

const ocupar = (tx: TxDeReservas, contexto: ContextoOperativo, r: ReservaDeMesa) =>
  ocuparFranjasEnTx(tx, contexto.empresaId, {
    dueno: { tipo: "MESA", reservaDeMesaId: r.id },
    franjas: [{ sucursalId: r.sucursalId, recursoId: r.mesaId, inicio: r.inicio, fin: r.fin }],
    ahora: contexto.ahora,
  });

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
            return mismosDatos(r, datos.valor)
              ? ok(await salidaConAvisos(tx, contexto, r, true))
              : err("CLAVE_REUTILIZADA");
          };
          const repetida = await yaCargada();
          if (repetida !== null) return repetida;
          const mesa = await mesaDeSuAlcance(tx, contexto, datos.valor.mesaId);
          if (!mesa.ok) return mesa;
          const sucursalId = mesa.valor.sucursalId;
          const configuracion = await tx.reservasDeMesa.configuracion(empresaId, sucursalId);
          const tramo = tramoDeLaReserva(
            datos.valor.inicio,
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
            ...datos.valor,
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

/** La reserva tomada `FOR UPDATE` y con su sucursal en el alcance. */
async function reservaBloqueada(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  reservaId: string,
): Promise<R<ReservaDeMesa>> {
  const r = await tx.reservasDeMesa.bloquear(contexto.empresaId, reservaId);
  if (r === null) return err("RESERVA_DE_MESA_NO_ENCONTRADA");
  const alcance = await exigirLaSucursal(tx, contexto, r.sucursalId);
  return alcance.ok ? ok(r) : alcance;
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
          if (mismosDatos(antes, datos.valor)) {
            return ok(await salidaConAvisos(tx, contexto, antes, true));
          }
          if (antes.version !== entrada.version) return err("VERSION_DESACTUALIZADA");
          const cambiaElLugar =
            antes.mesaId !== datos.valor.mesaId ||
            antes.inicio.getTime() !== datos.valor.inicio.getTime();
          let fin = antes.fin;
          if (cambiaElLugar) {
            const mesa = await mesaDeSuAlcance(tx, contexto, datos.valor.mesaId);
            if (!mesa.ok) return mesa;
            if (mesa.valor.sucursalId !== antes.sucursalId) return err("MESA_NO_ENCONTRADA");
            const minutos = (antes.fin.getTime() - antes.inicio.getTime()) / 60_000;
            const tramo = tramoDeLaReserva(datos.valor.inicio, minutos, contexto.ahora);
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
            ...datos.valor,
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

export type EntradaDeCambiarEstadoDeReservaDeMesa = Readonly<{
  reservaId: string;
  /** La versión que la persona estaba viendo: un reintento viejo no pisa lo que otro hizo después. */
  version: number;
  motivo?: string | undefined;
}>;

type PasoDeEstado = Readonly<{
  accion: "salon.reservar_mesa" | "salon.cancelar_reserva_de_mesa";
  desde: readonly EstadoDeReservaDeMesa[];
  hasta: EstadoDeReservaDeMesa;
  constancia: string;
}>;

/**
 * Cambiar el estado, con su historial, su ocupación y su constancia en una transacción. Repetición (`YA_ESTABA`): si ya está en el estado pedido no escribe. La fila se toma `FOR UPDATE`.
 */
function armarPasoDeEstado(dependencias: DependenciasDeReservas, paso: PasoDeEstado) {
  return async function cambiarEstado(
    contexto: ContextoOperativo,
    entrada: EntradaDeCambiarEstadoDeReservaDeMesa,
  ): Promise<R<SalidaDeReservaDeMesa>> {
    const { empresaId } = contexto;
    if (!ES_UUID.test(entrada.reservaId)) return err("IDENTIFICADOR_INVALIDO");
    let motivo: string | null = null;
    if (entrada.motivo !== undefined && entrada.motivo.trim() !== "") {
      const leido = motivoDeCancelacionDesdeTexto(entrada.motivo);
      if (!leido.ok) return err("MOTIVO_INVALIDO");
      motivo = leido.valor;
    }
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeReservaDeMesa>> => {
          const previo = await prepararCaso(tx, contexto, dependencias.reglas, paso.accion);
          if (!previo.ok) return previo;
          const actual = await reservaBloqueada(tx, contexto, entrada.reservaId);
          if (!actual.ok) return actual;
          const antes = actual.valor;
          if (antes.estado === paso.hasta) {
            return ok(await salidaConAvisos(tx, contexto, antes, true));
          }
          if (antes.version !== entrada.version) return err("VERSION_DESACTUALIZADA");
          if (!paso.desde.includes(antes.estado)) return err("RESERVA_DE_MESA_NO_EDITABLE");
          const despues = await tx.reservasDeMesa.cambiar(empresaId, antes.id, {
            estado: paso.hasta,
          });
          await tx.reservasDeMesa.anotarEstado(empresaId, despues, {
            por: previo.valor.persona,
            en: contexto.ahora,
            motivo,
          });
          if (paso.hasta === "CONFIRMADA") {
            await ocupar(tx, contexto, despues);
          } else {
            await liberarFranjasEnTx(
              tx,
              empresaId,
              {
                tipo: "MESA",
                reservaDeMesaId: antes.id,
                motivo: paso.hasta === "NO_VINO" ? "MESA_NO_VINO" : "MESA_CANCELADA",
              },
              contexto.ahora,
            );
          }
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: paso.constancia,
            entidad: "reserva_de_mesa",
            entidadId: antes.id,
            antes: { estado: antes.estado },
            despues: { estado: despues.estado },
          });
          return ok(await salidaConAvisos(tx, contexto, despues, false));
        },
      ),
      ["RECURSO_OCUPADO"],
    );
  };
}

export const armarCancelarReservaDeMesa = (dependencias: DependenciasDeReservas) =>
  armarPasoDeEstado(dependencias, {
    accion: "salon.cancelar_reserva_de_mesa",
    desde: ["CONFIRMADA"],
    hasta: "CANCELADA",
    constancia: "RESERVA_DE_MESA_CANCELADA",
  });

/** SUPUESTO (DEC-RES-230): «no vino» solo deja el estado; no cobra nada. */
export const armarMarcarNoVinoReservaDeMesa = (dependencias: DependenciasDeReservas) =>
  armarPasoDeEstado(dependencias, {
    accion: "salon.cancelar_reserva_de_mesa",
    desde: ["CONFIRMADA"],
    hasta: "NO_VINO",
    constancia: "RESERVA_DE_MESA_SIN_PRESENTARSE",
  });

/** Deshacer una cancelación o un «no vino»: vuelve a ocupar la mesa; si ya la tomaron, `RECURSO_OCUPADO` y no cambia nada. */
export const armarDeshacerReservaDeMesa = (dependencias: DependenciasDeReservas) =>
  armarPasoDeEstado(dependencias, {
    accion: "salon.reservar_mesa",
    desde: ["CANCELADA", "NO_VINO"],
    hasta: "CONFIRMADA",
    constancia: "RESERVA_DE_MESA_RECUPERADA",
  });

export type EntradaDeConfigurarReservasDeMesa = Readonly<{
  sucursalId: string;
  duracionMinutos: number;
  /** `null`: sin tope. */
  topeDeComensales: number | null;
  /** La versión que se estaba viendo; `null` si la sucursal nunca guardó. */
  version: number | null;
}>;
export type SalidaDeConfigurarReservasDeMesa = Readonly<{
  configuracion: ConfiguracionDeReservaDeMesa;
  yaEstaba: boolean;
}>;

/**
 * La duración y el tope de una sucursal (guard `salon.configurar_reservas_de_mesa`). No toca las reservas ya cargadas. Repetición (`SIN_CAMBIOS`). Dos a la vez: la segunda recibe `VERSION_DESACTUALIZADA`.
 */
export function armarConfigurarReservasDeMesa(dependencias: DependenciasDeReservas) {
  return async function configurarReservasDeMesa(
    contexto: ContextoOperativo,
    entrada: EntradaDeConfigurarReservasDeMesa,
  ): Promise<R<SalidaDeConfigurarReservasDeMesa>> {
    const { empresaId } = contexto;
    if (!ES_UUID.test(entrada.sucursalId)) return err("IDENTIFICADOR_INVALIDO");
    const valida = configuracionDeMesaValida(entrada.duracionMinutos, entrada.topeDeComensales);
    if (!valida.ok) return valida;
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeConfigurarReservasDeMesa>> => {
          const previo = await prepararCaso(
            tx,
            contexto,
            dependencias.reglas,
            "salon.configurar_reservas_de_mesa",
          );
          if (!previo.ok) return previo;
          const alcance = await exigirLaSucursal(tx, contexto, entrada.sucursalId);
          if (!alcance.ok) return alcance;
          const pedida = {
            duracionMinutos: entrada.duracionMinutos,
            topeDeComensales: entrada.topeDeComensales,
          };
          const igual = (c: ConfiguracionDeReservaDeMesa | null): boolean =>
            c !== null &&
            c.duracionMinutos === pedida.duracionMinutos &&
            c.topeDeComensales === pedida.topeDeComensales;
          const antes = await tx.reservasDeMesa.configuracion(empresaId, entrada.sucursalId);
          if (antes !== null && igual(antes)) return ok({ configuracion: antes, yaEstaba: true });
          const escrita = await tx.reservasDeMesa.guardarConfiguracion(
            empresaId,
            entrada.sucursalId,
            {
              ...pedida,
              version: entrada.version,
              por: previo.valor.persona,
              en: contexto.ahora,
            },
          );
          const despues = await tx.reservasDeMesa.configuracion(empresaId, entrada.sucursalId);
          if (!escrita) {
            // Otro ganó: si dejó exactamente lo pedido, esto ya está hecho.
            return despues !== null && igual(despues)
              ? ok({ configuracion: despues, yaEstaba: true })
              : err("VERSION_DESACTUALIZADA");
          }
          if (despues === null) throw new Error("la configuración recién guardada no se lee");
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "RESERVAS_DE_MESA_CONFIGURADAS",
            entidad: "configuracion_de_reserva_de_mesa",
            entidadId: entrada.sucursalId,
            ...(antes === null
              ? {}
              : {
                  antes: {
                    duracionMinutos: antes.duracionMinutos,
                    topeDeComensales: antes.topeDeComensales,
                  },
                }),
            despues: pedida,
          });
          return ok({ configuracion: despues, yaEstaba: false });
        },
      ),
      ["SUCURSAL_NO_ENCONTRADA"],
    );
  };
}
