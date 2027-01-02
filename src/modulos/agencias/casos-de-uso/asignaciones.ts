import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok } from "../../../primitivas/resultado/resultado";
import type { Asignacion } from "../persistencia/repositorio-de-asignaciones";
import { dejarConstancia, esId, exigirLaSucursal, prepararCaso, type R } from "./comun";
import type { DependenciasDeAgencias, TxDeAgencias } from "./contrato";
import { DECLARACIONES } from "./declaraciones";

/** Una habitación reservada o, si se pide, todas las de su reserva. */
export type DondeVaLaAgencia = Readonly<{ estadiaId: string; todaLaReserva: boolean }>;

type Destino = Readonly<{ estadiaId: string; sucursalId: string; vigente: boolean }>;

/** Toma `FOR UPDATE` las habitaciones que van a llevar (o dejar de llevar) agencia, en el orden del id, y comprueba la sucursal. */
async function tomarDestinos(
  tx: TxDeAgencias,
  contexto: ContextoOperativo,
  donde: DondeVaLaAgencia,
): Promise<R<readonly Destino[]>> {
  const { empresaId } = contexto;
  const pedida = await tx.estadias.porId(empresaId, donde.estadiaId);
  if (pedida === null) return err("ESTADIA_NO_ENCONTRADA");
  const alcance = await exigirLaSucursal(tx, contexto, pedida.sucursalId);
  if (!alcance.ok) return alcance;
  const toda = donde.todaLaReserva && pedida.reservaId !== null;
  if (toda && pedida.reservaId !== null) {
    await tx.estadias.bloquearLasDeLaReserva(empresaId, pedida.reservaId);
  } else {
    await tx.estadias.bloquear(empresaId, pedida.id);
  }
  // Se vuelven a leer con el candado tomado: lo de antes pudo cambiar mientras se esperaba.
  const estadias =
    toda && pedida.reservaId !== null
      ? await tx.estadias.delaReserva(empresaId, pedida.reservaId)
      : await tx.estadias.porIds(empresaId, [pedida.id]);
  return ok(
    estadias.map((e) => ({
      estadiaId: e.id,
      sucursalId: e.sucursalId,
      vigente: e.estado !== "CANCELADA" && e.estado !== "NO_SHOW",
    })),
  );
}

const datosDeLaAsignacion = (a: Pick<Asignacion, "agenciaId" | "porcentaje">) => ({
  agenciaId: a.agenciaId,
  porcentaje: a.porcentaje,
});

async function constancia(
  tx: TxDeAgencias,
  contexto: ContextoOperativo,
  persona: Parameters<typeof dejarConstancia>[2],
  d: Destino,
  antes: Asignacion | null,
  despues: Readonly<{ agenciaId: string; porcentaje: string }> | null,
): Promise<void> {
  await dejarConstancia(tx, contexto, persona, {
    accion: despues === null ? "AGENCIA_QUITADA_DE_RESERVA" : "AGENCIA_PUESTA_EN_RESERVA",
    entidad: "estadia",
    entidadId: d.estadiaId,
    antes: antes === null ? null : datosDeLaAsignacion(antes),
    despues: {
      sucursalId: d.sucursalId,
      agenciaId: despues?.agenciaId ?? null,
      porcentaje: despues?.porcentaje ?? null,
    },
  });
}

async function estaLiquidada(
  tx: TxDeAgencias,
  contexto: ContextoOperativo,
  asignacion: Asignacion,
): Promise<boolean> {
  const libres = await tx.asignacionesDeAgencia.sinLiquidar(
    contexto.empresaId,
    asignacion.agenciaId,
    asignacion.sucursalId,
  );
  return !libres.some((a) => a.id === asignacion.id);
}

const valido = (donde: DondeVaLaAgencia): boolean =>
  esId(donde.estadiaId) && typeof donde.todaLaReserva === "boolean";

export type EntradaDePonerAgencia = Readonly<{ agenciaId: string; donde: DondeVaLaAgencia }>;
export type SalidaDeAsignar = Readonly<{
  /** Cuántas habitaciones cambiaron; 0 si ya estaba así. */
  cambiadas: number;
  yaEstaba: boolean;
}>;

/**
 * Poner una agencia en una habitación reservada o en todas las de su reserva (guard `agencias.asignar`; la sucursal en el alcance). La agencia tiene que estar activa; su porcentaje se copia.
 * Si había otra agencia, se quita y se pone la nueva en la misma transacción (queda la historia). Con «toda la reserva» las canceladas y las que no se presentaron se saltean; pedida una sola así, es
 * `RESERVA_NO_VIGENTE`. Todo o nada: si una ya está liquidada, no cambia ninguna (`AGENCIA_LIQUIDADA`). Repetición (`YA_ESTABA`): la misma agencia no escribe ni audita. Concurrencia: lo que se
 * toca se toma `FOR UPDATE`; dos agencias a la vez se serializan y queda la segunda, con rastro de las dos.
 */
export function armarPonerAgencia(dependencias: DependenciasDeAgencias) {
  return async function ponerAgencia(
    contexto: ContextoOperativo,
    entrada: EntradaDePonerAgencia,
  ): Promise<R<SalidaDeAsignar>> {
    if (!esId(entrada.agenciaId) || !valido(entrada.donde)) return err("IDENTIFICADOR_INVALIDO");
    const agenciaId = entrada.agenciaId.toLowerCase();
    return dependencias.transacciones.ejecutar(
      { contexto },
      async (tx): Promise<R<SalidaDeAsignar>> => {
        const previo = await prepararCaso(
          tx,
          contexto,
          dependencias.reglas,
          DECLARACIONES.ponerAgencia,
        );
        if (!previo.ok) return previo;
        const destinos = await tomarDestinos(tx, contexto, entrada.donde);
        if (!destinos.ok) return destinos;
        const vivos = destinos.valor.filter((d) => d.vigente);
        if (vivos.length === 0) return err("RESERVA_NO_VIGENTE");
        const agencia = await tx.agencias.porId(contexto.empresaId, agenciaId);
        if (agencia === null) return err("AGENCIA_NO_ENCONTRADA");

        const aCambiar: Readonly<{ d: Destino; antes: Asignacion | null }>[] = [];
        for (const d of vivos) {
          const antes = await tx.asignacionesDeAgencia.vigente(contexto.empresaId, d.estadiaId);
          if (antes?.agenciaId === agenciaId) continue;
          if (antes !== null && (await estaLiquidada(tx, contexto, antes))) {
            return err("AGENCIA_LIQUIDADA");
          }
          aCambiar.push({ d, antes });
        }
        if (aCambiar.length === 0) return ok({ cambiadas: 0, yaEstaba: true });
        if (!agencia.activa) return err("AGENCIA_INACTIVA");

        const hecho = { por: previo.valor.persona, en: contexto.ahora };
        for (const { d, antes } of aCambiar) {
          if (antes !== null) {
            await tx.asignacionesDeAgencia.quitar(contexto.empresaId, antes.id, hecho);
          }
          await tx.asignacionesDeAgencia.insertar(contexto.empresaId, {
            sucursalId: d.sucursalId,
            agenciaId,
            estadiaId: d.estadiaId,
            porcentaje: agencia.porcentaje,
            ...hecho,
          });
          await constancia(tx, contexto, previo.valor.persona, d, antes, {
            agenciaId,
            porcentaje: agencia.porcentaje,
          });
        }
        return ok({ cambiadas: aCambiar.length, yaEstaba: false });
      },
    );
  };
}

export type EntradaDeQuitarAgencia = Readonly<{ donde: DondeVaLaAgencia }>;

/**
 * Quitar la agencia (guard `agencias.asignar`; la sucursal en el alcance), también de una cancelada. Todo o nada: si una ya está liquidada, `AGENCIA_LIQUIDADA` y no cambia ninguna. Repetición
 * (`YA_ESTABA`): sin agencia no escribe ni audita. Concurrencia: como al ponerla.
 */
export function armarQuitarAgencia(dependencias: DependenciasDeAgencias) {
  return async function quitarAgencia(
    contexto: ContextoOperativo,
    entrada: EntradaDeQuitarAgencia,
  ): Promise<R<SalidaDeAsignar>> {
    if (!valido(entrada.donde)) return err("IDENTIFICADOR_INVALIDO");
    return dependencias.transacciones.ejecutar(
      { contexto },
      async (tx): Promise<R<SalidaDeAsignar>> => {
        const previo = await prepararCaso(
          tx,
          contexto,
          dependencias.reglas,
          DECLARACIONES.quitarAgencia,
        );
        if (!previo.ok) return previo;
        const destinos = await tomarDestinos(tx, contexto, entrada.donde);
        if (!destinos.ok) return destinos;

        const aQuitar: Readonly<{ d: Destino; antes: Asignacion }>[] = [];
        for (const d of destinos.valor) {
          const antes = await tx.asignacionesDeAgencia.vigente(contexto.empresaId, d.estadiaId);
          if (antes === null) continue;
          if (await estaLiquidada(tx, contexto, antes)) return err("AGENCIA_LIQUIDADA");
          aQuitar.push({ d, antes });
        }
        const hecho = { por: previo.valor.persona, en: contexto.ahora };
        for (const { d, antes } of aQuitar) {
          await tx.asignacionesDeAgencia.quitar(contexto.empresaId, antes.id, hecho);
          await constancia(tx, contexto, previo.valor.persona, d, antes, null);
        }
        return ok({ cambiadas: aQuitar.length, yaEstaba: aQuitar.length === 0 });
      },
    );
  };
}
