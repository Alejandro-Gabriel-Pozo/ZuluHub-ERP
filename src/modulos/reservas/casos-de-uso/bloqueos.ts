import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { motivoDeBloqueoDesdeTexto } from "../../../primitivas/texto/motivo-de-bloqueo";
import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import {
  desdeCuandoSeLevanta,
  esPorHora,
  horarioDelBloqueo,
  instantesDelBloqueo,
  marcarNoches,
  nochesEfectivas,
  type TramoDeNoches,
} from "../dominio/bloqueos";
import type { Bloqueo } from "../persistencia/repositorio-de-bloqueos";
import type { Estadia } from "../persistencia/repositorio-de-estadias";
import { habitacionBloqueada } from "./habitaciones";
import { dejarConstancia, ES_UUID, exigirLaSucursal, hoyDelPedido, prepararCaso } from "./comun";
import type { DependenciasDeReservas, TxDeReservas } from "./contrato";
import type { ErrorDeReservas } from "./errores";
import { traducirErrores } from "./traducir";

type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;

export type EntradaDeCrearBloqueo = Readonly<{
  /** Lo genera la pantalla por intento: es el id del bloqueo y la clave de idempotencia del alta. */
  id: string;
  habitacionId: string;
  /** La primera noche bloqueada (`AAAA-MM-DD`). */
  desde: string;
  /** El primer día libre otra vez (`AAAA-MM-DD`): la noche de ese día NO se bloquea. Con hora, el día en que termina. Sin fin no se manda. */
  hasta?: string | undefined;
  /** `HH:MM` de Argentina. Van las dos, o ninguna; sin fin, la de inicio es opcional. */
  horaDesde?: string | undefined;
  horaHasta?: string | undefined;
  /** Bloqueada hasta que alguien la levante. */
  sinFin?: boolean | undefined;
  motivo: string;
  /**
   * Las reservas que la persona vio en esas noches y sobre las que bloquea igual. Sin esto, con reservas es `RECURSO_OCUPADO`; si hay alguna que no vio (entró mientras tanto),
   * `RESERVAS_CAMBIARON`.
   */
  reservasAceptadas?: readonly string[] | undefined;
}>;
export type SalidaDeCrearBloqueo = Readonly<{ bloqueo: Bloqueo; yaExistia: boolean }>;

const tramoDe = (b: Parameters<typeof instantesDelBloqueo>[0]): [Date, Date | null] => {
  const { inicio, fin } = instantesDelBloqueo(b);
  return [inicio, fin];
};

/** Lo que identifica a un pedido de alta: el mismo id con otro contenido no es una repetición. */
function mismoPedido(
  existente: Bloqueo,
  entrada: Readonly<{
    habitacionId: string;
    desde: string;
    hasta: string;
    horaDesde: string | null;
    horaHasta: string | null;
    sinFin: boolean;
    motivo: string;
  }>,
): boolean {
  return (
    existente.habitacionId === entrada.habitacionId &&
    existente.desde === entrada.desde &&
    existente.hasta === entrada.hasta &&
    existente.horaDesde === entrada.horaDesde &&
    existente.horaHasta === entrada.horaHasta &&
    existente.sinFin === entrada.sinFin &&
    existente.motivo === entrada.motivo
  );
}

/**
 * Bloquear una habitación por noches (guard `bloqueos.crear`; la sucursal de la habitación en el alcance): `[desde, hasta)`, con motivo obligatorio. No se bloquea una noche que ya pasó ni una
 * habitación dada de baja en esas noches. El bloqueo y su ocupación de agenda entran juntos y con la constancia, en la misma transacción. Repetición (`CLAVE_DE_IDEMPOTENCIA`, el id que manda
 * la pantalla): el mismo pedido devuelve el bloqueo ya cargado (`yaExistia`) sin escribir ni auditar; el mismo id con otro contenido es `CLAVE_REUTILIZADA`. Concurrencia: la base no deja
 * dos ocupaciones vigentes de la habitación sobre la misma noche; quien llega segundo, aunque pida a la vez, recibe `RECURSO_OCUPADO` y no se guarda nada (nunca se decide leyendo).
 * Con reservas abiertas en esas noches (acta A-112 punto 11) se bloquea solo si el pedido acepta CADA una: no cancela ni mueve ninguna; sus noches dentro del bloqueo quedan marcadas y la reserva
 * pasa a «Para resolver». Orden de candados: estadías (por id), habitación, bloqueo.
 */
export function armarCrearBloqueo(dependencias: DependenciasDeReservas) {
  return async function crearBloqueo(
    contexto: ContextoOperativo,
    entrada: EntradaDeCrearBloqueo,
  ): Promise<R<SalidaDeCrearBloqueo>> {
    const { empresaId } = contexto;
    if (!ES_UUID.test(entrada.id) || !ES_UUID.test(entrada.habitacionId)) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    const motivo = motivoDeBloqueoDesdeTexto(entrada.motivo);
    if (!motivo.ok) return err("MOTIVO_INVALIDO");
    const hoy = hoyDelPedido(contexto);
    if (!hoy.ok) return hoy;
    const horario = horarioDelBloqueo(entrada, hoy.valor, contexto.ahora);
    if (!horario.ok) return horario;
    const pedido = {
      habitacionId: entrada.habitacionId,
      desde: horario.valor.desde,
      hasta: horario.valor.hasta,
      horaDesde: horario.valor.horaDesde,
      horaHasta: horario.valor.horaHasta,
      sinFin: horario.valor.sinFin,
      motivo: motivo.valor,
    };
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeCrearBloqueo>> => {
          const previo = await prepararCaso(tx, contexto, dependencias.reglas, "bloqueos.crear");
          if (!previo.ok) return previo;
          // Uno de horas dentro del mismo día no saca ninguna noche: no toca reservas ni ocupación.
          const sacaNoches = pedido.desde < pedido.hasta;
          const enEsasNoches = sacaNoches
            ? await tx.estadias.abiertasConNochesEn(
                empresaId,
                pedido.habitacionId,
                pedido.desde,
                pedido.hasta,
              )
            : [];
          // Con la estadía tomada se vuelve a mirar: cancelarla o mudarla a la vez pudo sacarla de estas noches.
          const afectadas = await conNochesEn(
            tx,
            contexto,
            await estadiasTomadas(tx, contexto, enEsasNoches),
            (t) =>
              t.habitacionId === pedido.habitacionId &&
              t.desde < pedido.hasta &&
              t.hasta > pedido.desde,
          );
          // La habitación se toma FOR UPDATE: darla de baja a la vez espera, y después se ve.
          const habitacion = await habitacionBloqueada(tx, contexto, pedido.habitacionId);
          if (!habitacion.ok) return habitacion;
          const yaCargado = async (): Promise<R<SalidaDeCrearBloqueo> | null> => {
            const existente = await tx.bloqueos.porId(empresaId, entrada.id);
            if (existente === null) return null;
            return mismoPedido(existente, pedido)
              ? ok({ bloqueo: existente, yaExistia: true })
              : err("CLAVE_REUTILIZADA");
          };
          const repetido = await yaCargado();
          if (repetido !== null) return repetido;
          const baja = habitacion.valor.inactivoDesde;
          if (baja !== null && baja <= pedido.desde) return err("HABITACION_DADA_DE_BAJA");
          // SUPUESTO (DEC-RES-224): un bloqueo no pisa una retención viva; primero se libera o se elige otra habitación.
          if (
            sacaNoches &&
            (await tx.consultas.hayRetencionViva(
              empresaId,
              pedido.habitacionId,
              pedido.desde,
              pedido.hasta,
              contexto.ahora,
            ))
          ) {
            return err("RECURSO_RETENIDO");
          }
          const vistas = new Set((entrada.reservasAceptadas ?? []).map((v) => v.toLowerCase()));
          // Con hora o sin fin, además, quien está (o llega) en esas horas aunque no tenga una noche adentro. Se lee con la habitación ya tomada; es un aviso de la aplicación, la base no lo impide.
          const presentes = esPorHora(pedido)
            ? await tx.estadias.presentesEntre(empresaId, pedido.habitacionId, ...tramoDe(pedido))
            : [];
          if ([...afectadas.map((e) => e.id), ...presentes].some((e) => !vistas.has(e))) {
            // Sin poder ver las estadías no hay qué aceptar: se dice qué permiso falta.
            const ve = await exigirAccion(dependencias.reglas, "estadias.ver", () =>
              tx.autorizacion.delActor(contexto),
            );
            if (!ve.ok) return ve;
            return err(vistas.size === 0 ? "RECURSO_OCUPADO" : "RESERVAS_CAMBIARON");
          }
          const creado = await tx.bloqueos.insertar(empresaId, {
            id: entrada.id,
            sucursalId: habitacion.valor.sucursalId,
            habitacionId: pedido.habitacionId,
            desde: pedido.desde,
            hasta: pedido.hasta,
            horaDesde: pedido.horaDesde,
            horaHasta: pedido.horaHasta,
            sinFin: pedido.sinFin,
            motivo: pedido.motivo,
            creadoPor: previo.valor.persona,
            dadoDeAltaEn: contexto.ahora,
          });
          // No escribió: otra alta con ese id ganó (se lee lo hecho) o el id es de otra empresa (no se ve: lo trata como no escrito).
          if (creado === undefined) return (await yaCargado()) ?? err("CLAVE_REUTILIZADA");
          // Primero se parten las reservas (sin marcar chocarían con la ocupación del bloqueo).
          for (const e of afectadas) {
            await reocupar(tx, contexto, e, "BLOQUEO_CARGADO", (tramos) =>
              tramos.flatMap((t) =>
                t.habitacionId === creado.habitacionId ? marcarNoches([t], creado, creado.id) : [t],
              ),
            );
            await dejarConstancia(tx, contexto, previo.valor.persona, {
              accion: "ESTADIA_BAJO_BLOQUEO",
              entidad: "estadia",
              entidadId: e.id,
              despues: { bloqueoId: creado.id, desde: creado.desde, hasta: creado.hasta },
            });
          }
          // Si la habitación ya está ocupada esas noches, la base rechaza acá (exclusión) y no queda nada a medias: la transacción se revierte entera.
          if (sacaNoches) {
            await tx.bloqueos.ocupar(empresaId, {
              sucursalId: creado.sucursalId,
              habitacionId: creado.habitacionId,
              bloqueoId: creado.id,
              desde: creado.desde,
              hasta: creado.hasta,
              creadaEn: contexto.ahora,
            });
          }
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "BLOQUEO_CREADO",
            entidad: "bloqueo",
            entidadId: creado.id,
            despues: {
              sucursalId: creado.sucursalId,
              habitacionId: creado.habitacionId,
              desde: creado.desde,
              hasta: creado.hasta,
              ...(creado.horaDesde === null ? {} : { horaDesde: creado.horaDesde }),
              ...(creado.horaHasta === null ? {} : { horaHasta: creado.horaHasta }),
              ...(creado.sinFin ? { sinFin: true } : {}),
              motivo: creado.motivo,
            },
          });
          return ok({ bloqueo: creado, yaExistia: false });
        },
      ),
      [
        "RECURSO_OCUPADO",
        "HORA_INVALIDA",
        "HABITACION_NO_ENCONTRADA",
        "MOTIVO_INVALIDO",
        "RANGO_DE_NOCHES_INVALIDO",
      ],
    );
  };
}

export type EntradaDeLevantarBloqueo = Readonly<{ bloqueoId: string }>;
export type SalidaDeLevantarBloqueo = Readonly<{ bloqueo: Bloqueo; yaEstaba: boolean }>;

/** Las estadías tomadas `FOR UPDATE`, en el orden pedido (por id: dos pedidos que se cruzan no se abrazan). */
async function estadiasTomadas(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  ids: readonly string[],
): Promise<readonly Estadia[]> {
  const tomadas: Estadia[] = [];
  for (const id of ids) {
    const estadia = await tx.estadias.bloquear(contexto.empresaId, id);
    if (estadia !== null) tomadas.push(estadia);
  }
  return tomadas;
}

/** De las estadías tomadas, las que hoy tienen alguna noche que cumple `toca`. */
async function conNochesEn(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  estadias: readonly Estadia[],
  toca: (tramo: TramoDeNoches) => boolean,
): Promise<readonly Estadia[]> {
  const quedan: Estadia[] = [];
  for (const e of estadias) {
    const tramos = await tx.estadias.ocupacionesVigentes(contexto.empresaId, e.id);
    if (tramos.some(toca)) quedan.push(e);
  }
  return quedan;
}

/** Libera las noches de la estadía y las vuelve a ocupar partidas como diga `partir` (mismas noches y habitaciones; cambia qué está bajo un bloqueo). */
async function reocupar(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  estadia: Estadia,
  motivo: "BLOQUEO_CARGADO" | "BLOQUEO_RETIRADO",
  partir: (tramos: readonly TramoDeNoches[]) => readonly TramoDeNoches[],
): Promise<void> {
  const tramos = await tx.estadias.ocupacionesVigentes(contexto.empresaId, estadia.id);
  await tx.estadias.liberarOcupaciones(contexto.empresaId, estadia.id, motivo, contexto.ahora);
  for (const t of partir(tramos)) {
    await tx.estadias.ocupar(contexto.empresaId, {
      ...t,
      sucursalId: estadia.sucursalId,
      estadiaId: estadia.id,
      creadaEn: contexto.ahora,
    });
  }
}

/** El bloqueo tomado `FOR UPDATE` y con su sucursal en el alcance de quien actúa. */
async function bloqueoBloqueado(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  bloqueoId: string,
): Promise<R<Bloqueo>> {
  const bloqueo = await tx.bloqueos.bloquear(contexto.empresaId, bloqueoId);
  if (bloqueo === null) return err("BLOQUEO_NO_ENCONTRADO");
  const alcance = await exigirLaSucursal(tx, contexto, bloqueo.sucursalId);
  if (!alcance.ok) return alcance;
  return ok(bloqueo);
}

/**
 * Levantar un bloqueo desde hoy (guard `bloqueos.levantar`; la sucursal en el alcance): lo que ya pasó queda bloqueado y desde hoy (o desde su primera noche, si todavía no empezó) la
 * habitación vuelve a estar libre. Libera la ocupación y, si ya habían pasado noches, deja una ocupación solo con esas noches, en la misma transacción y con la constancia. Repetición
 * (`YA_ESTABA`): levantar uno ya levantado devuelve `yaEstaba` sin escribir ni auditar. Un bloqueo que ya terminó no tiene qué levantar (`BLOQUEO_TERMINADO`). Concurrencia: dos
 * levantamientos a la vez se serializan en el bloqueo; el segundo ve lo hecho por el primero.
 */
export function armarLevantarBloqueo(dependencias: DependenciasDeReservas) {
  return async function levantarBloqueo(
    contexto: ContextoOperativo,
    entrada: EntradaDeLevantarBloqueo,
  ): Promise<R<SalidaDeLevantarBloqueo>> {
    if (!ES_UUID.test(entrada.bloqueoId)) return err("IDENTIFICADOR_INVALIDO");
    const hoy = hoyDelPedido(contexto);
    if (!hoy.ok) return hoy;
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeLevantarBloqueo>> => {
          const previo = await prepararCaso(tx, contexto, dependencias.reglas, "bloqueos.levantar");
          if (!previo.ok) return previo;
          // Estadías, habitación y recién después el bloqueo: el mismo orden que quien reprograma o registra una salida.
          const visto = await tx.bloqueos.porId(contexto.empresaId, entrada.bloqueoId);
          if (visto === null) return err("BLOQUEO_NO_ENCONTRADO");
          const marcadas = await estadiasTomadas(
            tx,
            contexto,
            await tx.estadias.marcadasPorElBloqueo(contexto.empresaId, visto.id),
          );
          const habitacion = await habitacionBloqueada(tx, contexto, visto.habitacionId);
          if (!habitacion.ok) return habitacion;
          const actual = await bloqueoBloqueado(tx, contexto, entrada.bloqueoId);
          if (!actual.ok) return actual;
          const b = actual.valor;
          if (b.levantadoDesde !== null) return ok({ bloqueo: b, yaEstaba: true });
          const desdeCuando = desdeCuandoSeLevanta(b, hoy.valor, contexto.ahora);
          if (desdeCuando === null) return err("BLOQUEO_TERMINADO");
          const levantado = await tx.bloqueos.levantar(contexto.empresaId, b.id, {
            desde: desdeCuando,
            por: previo.valor.persona,
            en: contexto.ahora,
          });
          // Con el bloqueo tomado FOR UPDATE nadie más lo levantó entre medio: si no escribió, es un estado imposible y no se confirma nada.
          if (levantado === null) throw new Error("el bloqueo no se pudo levantar estando tomado");
          await tx.bloqueos.liberarOcupaciones(contexto.empresaId, b.id, contexto.ahora);
          const quedan = nochesEfectivas(b.desde as FechaCivil, b.hasta as FechaCivil, desdeCuando);
          if (quedan !== null) {
            await tx.bloqueos.ocupar(contexto.empresaId, {
              sucursalId: b.sucursalId,
              habitacionId: b.habitacionId,
              bloqueoId: b.id,
              desde: quedan.desde,
              hasta: quedan.hasta,
              creadaEn: contexto.ahora,
            });
          }
          // Lo marcado desde que queda libre vuelve a ser una ocupación normal, en la misma transacción (la base no confirma lo contrario).
          for (const e of await conNochesEn(
            tx,
            contexto,
            marcadas,
            (t) => t.bajoBloqueoId === b.id && t.hasta > desdeCuando,
          )) {
            await reocupar(tx, contexto, e, "BLOQUEO_RETIRADO", (tramos) =>
              tramos.flatMap((t) =>
                t.bajoBloqueoId === b.id
                  ? marcarNoches([t], { desde: desdeCuando, hasta: b.hasta }, null)
                  : [t],
              ),
            );
            await dejarConstancia(tx, contexto, previo.valor.persona, {
              accion: "ESTADIA_BLOQUEO_RETIRADO",
              entidad: "estadia",
              entidadId: e.id,
              despues: { bloqueoId: b.id, desde: desdeCuando, hasta: b.hasta },
            });
          }
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "BLOQUEO_LEVANTADO",
            entidad: "bloqueo",
            entidadId: b.id,
            antes: { levantadoDesde: null },
            despues: { levantadoDesde: desdeCuando },
          });
          return ok({ bloqueo: levantado, yaEstaba: false });
        },
      ),
      ["RECURSO_OCUPADO"],
    );
  };
}
