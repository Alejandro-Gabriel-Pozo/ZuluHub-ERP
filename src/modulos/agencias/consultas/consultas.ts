import { exigirSucursal } from "../../../capacidades/permisos/alcance";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { importeATexto } from "../../../primitivas/dinero/importe";
import { sucursalId as aSucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok } from "../../../primitivas/resultado/resultado";
import { crearDirectorioDePartes } from "../../clientes/publico";
import { comisionesDe } from "../../../primitivas/dinero/comision";
import { baseDeLaHabitacion } from "../casos-de-uso/base-de-comision";
import { esId, exigirLaSucursal, prepararCaso, type R } from "../casos-de-uso/comun";
import type { DependenciasDeAgencias, TxDeAgencias } from "../casos-de-uso/contrato";
import type { Liquidacion } from "../persistencia/repositorio-de-liquidaciones";
import { DECLARACIONES_DE_CONSULTAS_DE_AGENCIAS as D } from "./declaraciones";

const LECTURA = { soloLectura: true } as const;
/** Cuántas liquidaciones trae la lista, las más nuevas primero. */
export const TOPE_DE_LIQUIDACIONES_EN_LA_LISTA = 100;

/** El nombre de cada agencia; `null` si la ficha del cliente se anonimizó. */
async function nombresDeAgencias(
  tx: TxDeAgencias,
  contexto: ContextoOperativo,
): Promise<
  ReadonlyMap<
    string,
    Readonly<{
      nombre: string | null;
      activa: boolean;
      porcentaje: string;
      version: number;
      parteId: string;
    }>
  >
> {
  const agencias = await tx.agencias.listar(contexto.empresaId);
  const nombres = await crearDirectorioDePartes().nombresParaMostrar(
    tx,
    contexto.empresaId,
    agencias.map((a) => a.parteId),
  );
  return new Map(agencias.map((a) => [a.id, { ...a, nombre: nombres.get(a.parteId) ?? null }]));
}

export type AgenciaDeLaLista = Readonly<{
  id: string;
  parteId: string;
  nombre: string | null;
  porcentaje: string;
  activa: boolean;
  version: number;
  /** Habitaciones con esta agencia que ya salieron y todavía no se liquidaron (de las sucursales del alcance). */
  sinLiquidar: number;
}>;
export type AgenciaParaElegir = Readonly<{ id: string; nombre: string | null }>;

export type HabitacionConAgencia = Readonly<{
  estadiaId: string;
  agencia: AgenciaParaElegir | null;
  liquidada: boolean;
  /** Solo para quien puede ver agencias; para los demás no viene. */
  comision?: Readonly<{ porcentaje: string; estimada: string }>;
}>;

export type PendienteDeLiquidar = Readonly<{
  habitaciones: readonly Readonly<{
    estadiaId: string;
    titular: string;
    entrada: string;
    salida: string;
    base: string;
    porcentaje: string;
    comision: string;
    /** `false`: no tiene precio cargado y no se puede liquidar. */
    conPrecio: boolean;
    /** Sin precio, pero tuvo alguna vez: todavía se le puede cargar en la reserva. Si nunca tuvo, después de la salida ya no (reservas, «precio tras la salida»). */
    sePuedeCargar: boolean;
  }>[];
  /** Lo que se propone pagar por todas: es lo que `liquidar` espera en `calculadoVisto`. */
  total: string;
}>;

export type LiquidacionDeLaLista = Liquidacion &
  Readonly<{
    agencia: string | null;
    habitaciones: number;
    /**
     * Si después se deshizo una salida o cambió un precio: lo que daría HOY el mismo cálculo (una habitación que ya no está finalizada cuenta cero). `null` si no cambió o si está anulada. El sistema
     * avisa y el negocio decide si la anula (DEC-RES-241).
     */
    calculadoHoy: string | null;
  }>;

export function crearConsultasDeAgencias(dependencias: DependenciasDeAgencias) {
  const { transacciones, reglas } = dependencias;

  return {
    async listarAgencias(contexto: ContextoOperativo): Promise<R<readonly AgenciaDeLaLista[]>> {
      return transacciones.ejecutar({ contexto, ...LECTURA }, async (tx) => {
        const previo = await prepararCaso(tx, contexto, reglas, D.listarAgencias);
        if (!previo.ok) return previo;
        const alcance = await tx.autorizacion.sucursalesDelActor(contexto);
        const libres = await tx.asignacionesDeAgencia.todasSinLiquidar(
          contexto.empresaId,
          alcance === "TODAS" ? null : alcance,
        );
        // Solo las que ya salieron: son las que se pueden liquidar.
        const salieron = new Set(
          (
            await tx.estadias.porIds(
              contexto.empresaId,
              libres.map((a) => a.estadiaId),
            )
          )
            .filter((e) => e.estado === "FINALIZADA")
            .map((e) => e.id),
        );
        const pendientes = new Map<string, number>();
        for (const a of libres) {
          if (salieron.has(a.estadiaId)) {
            pendientes.set(a.agenciaId, (pendientes.get(a.agenciaId) ?? 0) + 1);
          }
        }
        return ok(
          [...(await nombresDeAgencias(tx, contexto))].map(([id, a]) => ({
            sinLiquidar: pendientes.get(id) ?? 0,
            id,
            parteId: a.parteId,
            nombre: a.nombre,
            porcentaje: a.porcentaje,
            activa: a.activa,
            version: a.version,
          })),
        );
      });
    },

    async agenciasParaElegir(
      contexto: ContextoOperativo,
    ): Promise<R<readonly AgenciaParaElegir[]>> {
      return transacciones.ejecutar({ contexto, ...LECTURA }, async (tx) => {
        const previo = await prepararCaso(tx, contexto, reglas, D.agenciasParaElegir);
        if (!previo.ok) return previo;
        return ok(
          [...(await nombresDeAgencias(tx, contexto))]
            .filter(([, a]) => a.activa)
            .map(([id, a]) => ({ id, nombre: a.nombre })),
        );
      });
    },

    async agenciasDeLaReserva(
      contexto: ContextoOperativo,
      entrada: Readonly<{ estadiaId: string }>,
    ): Promise<R<readonly HabitacionConAgencia[]>> {
      if (!esId(entrada.estadiaId)) return err("IDENTIFICADOR_INVALIDO");
      return transacciones.ejecutar({ contexto, ...LECTURA }, async (tx) => {
        const previo = await prepararCaso(tx, contexto, reglas, D.agenciasDeLaReserva);
        if (!previo.ok) return previo;
        const pedida = await tx.estadias.porId(contexto.empresaId, entrada.estadiaId);
        if (pedida === null) return err("ESTADIA_NO_ENCONTRADA");
        const alcance = await exigirLaSucursal(tx, contexto, pedida.sucursalId);
        if (!alcance.ok) return alcance;
        const estadias =
          pedida.reservaId === null
            ? [pedida]
            : await tx.estadias.delaReserva(contexto.empresaId, pedida.reservaId);
        const puedeVer = await exigirAccion(reglas, "agencias.ver", () =>
          tx.autorizacion.delActor(contexto),
        );
        const agencias = await nombresDeAgencias(tx, contexto);
        const asignaciones = await tx.asignacionesDeAgencia.vigentesDeEstadias(
          contexto.empresaId,
          estadias.map((e) => e.id),
        );
        const salida: HabitacionConAgencia[] = [];
        for (const estadia of estadias) {
          const a = asignaciones.find((x) => x.estadiaId === estadia.id);
          if (a === undefined) {
            salida.push({ estadiaId: estadia.id, agencia: null, liquidada: false });
            continue;
          }
          const libres = await tx.asignacionesDeAgencia.sinLiquidar(
            contexto.empresaId,
            a.agenciaId,
            a.sucursalId,
          );
          const fila: HabitacionConAgencia = {
            estadiaId: estadia.id,
            agencia: { id: a.agenciaId, nombre: agencias.get(a.agenciaId)?.nombre ?? null },
            liquidada: !libres.some((x) => x.id === a.id),
          };
          if (!puedeVer.ok) {
            salida.push(fila);
            continue;
          }
          const base = await baseDeLaHabitacion(tx, contexto, estadia, a.porcentaje);
          const viva = estadia.estado !== "CANCELADA" && estadia.estado !== "NO_SHOW";
          const { total } = comisionesDe(viva ? [base] : []);
          salida.push({
            ...fila,
            comision: { porcentaje: a.porcentaje, estimada: importeATexto(total) },
          });
        }
        return ok(salida);
      });
    },

    async pendientesDeLiquidar(
      contexto: ContextoOperativo,
      entrada: Readonly<{ agenciaId: string; sucursalId: string }>,
    ): Promise<R<PendienteDeLiquidar>> {
      if (!esId(entrada.agenciaId) || !esId(entrada.sucursalId)) {
        return err("IDENTIFICADOR_INVALIDO");
      }
      return transacciones.ejecutar({ contexto, ...LECTURA }, async (tx) => {
        const previo = await prepararCaso(tx, contexto, reglas, D.pendientesDeLiquidar);
        if (!previo.ok) return previo;
        const alcance = exigirSucursal(
          await tx.autorizacion.sucursalesDelActor(contexto),
          aSucursalId(entrada.sucursalId),
        );
        if (!alcance.ok) return alcance;
        const libres = await tx.asignacionesDeAgencia.sinLiquidar(
          contexto.empresaId,
          entrada.agenciaId,
          entrada.sucursalId,
        );
        const estadias = await tx.estadias.porIds(
          contexto.empresaId,
          libres.map((a) => a.estadiaId),
        );
        const lineas = [];
        for (const a of libres) {
          const e = estadias.find((x) => x.id === a.estadiaId);
          if (e?.estado !== "FINALIZADA") continue;
          const base = await baseDeLaHabitacion(tx, contexto, e, a.porcentaje);
          const sePuedeCargar =
            !base.conPrecio &&
            (await tx.renglonesPactados.productosQueTuvo(contexto.empresaId, e.id)).length > 0;
          lineas.push({ e, base, a, sePuedeCargar });
        }
        const { total, partes } = comisionesDe(lineas.map((l) => l.base));
        return ok({
          habitaciones: lineas.map((l, i) => ({
            estadiaId: l.e.id,
            titular: l.e.titular,
            entrada: l.e.entrada,
            salida: l.e.salida,
            base: importeATexto(l.base.base),
            porcentaje: l.a.porcentaje,
            comision: importeATexto(partes[i] ?? total),
            conPrecio: l.base.conPrecio,
            sePuedeCargar: l.sePuedeCargar,
          })),
          total: importeATexto(total),
        });
      });
    },

    async listarLiquidaciones(
      contexto: ContextoOperativo,
    ): Promise<R<readonly LiquidacionDeLaLista[]>> {
      return transacciones.ejecutar({ contexto, ...LECTURA }, async (tx) => {
        const previo = await prepararCaso(tx, contexto, reglas, D.listarLiquidaciones);
        if (!previo.ok) return previo;
        const alcance = await tx.autorizacion.sucursalesDelActor(contexto);
        const liquidaciones = await tx.liquidacionesDeAgencia.listar(
          contexto.empresaId,
          alcance === "TODAS" ? null : alcance,
          TOPE_DE_LIQUIDACIONES_EN_LA_LISTA,
        );
        const renglones = await tx.liquidacionesDeAgencia.renglones(
          contexto.empresaId,
          liquidaciones.map((l) => l.id),
        );
        const estadias = await tx.estadias.porIds(
          contexto.empresaId,
          renglones.map((r) => r.estadiaId),
        );
        const agencias = await nombresDeAgencias(tx, contexto);
        const salida: LiquidacionDeLaLista[] = [];
        for (const l of liquidaciones) {
          const suyos = renglones.filter((r) => r.liquidacionId === l.id);
          let cambio = false;
          const hoy = [];
          for (const r of l.anuladaEn === null ? suyos : []) {
            const e = estadias.find((x) => x.id === r.estadiaId);
            if (e?.estado !== "FINALIZADA") {
              cambio = true;
              continue;
            }
            const base = await baseDeLaHabitacion(tx, contexto, e, r.porcentaje);
            if (importeATexto(base.base) !== r.base) cambio = true;
            hoy.push(base);
          }
          salida.push({
            ...l,
            agencia: agencias.get(l.agenciaId)?.nombre ?? null,
            habitaciones: suyos.length,
            calculadoHoy: cambio ? importeATexto(comisionesDe(hoy).total) : null,
          });
        }
        return ok(salida);
      });
    },
  };
}

export type ConsultasDeAgencias = ReturnType<typeof crearConsultasDeAgencias>;
