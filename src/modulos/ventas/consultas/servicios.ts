import { exigirSucursal, type ErrorDeAlcance } from "../../../capacidades/permisos/alcance";
import type { DeclaracionDeCaso } from "../../../capacidades/permisos/declaracion";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { EmpresaNoOpera } from "../../../contexto/estados";
import type { ImporteJson } from "../../../primitivas/dinero/importe";
import { sucursalId, type SucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { esUuid } from "../casos-de-uso/calculo";
import type {
  CursorDeServicios,
  CursorDeTicketsDelServicio,
  Servicio as ServicioGuardado,
} from "../persistencia/repositorio-de-servicios";
import { conHabitacion, habitacionesDe, type CargadoAHabitacion } from "./cargado-a-habitaciones";
import { previo } from "./consultas";
import type { DependenciasDeConsultasDeVentas, TxDeConsultasDeVentas } from "./contrato";
import { conSaldado, saldadosParaMostrar, type SaldadoParaMostrar } from "./saldados";

/**
 * Las lecturas del SERVICIO de la sucursal (SAL-SRV): el servicio abierto (la franja «abrir/cerrar el servicio»), la lista de servicios por cursor y el detalle de uno (sus tickets por cursor y el total
 * cobrado). Solo leen, no toman bloqueos, y piden `servicio.ver` (los tres roles) además de lo común de toda consulta de ventas (que la empresa opere y que la sucursal esté en el alcance de quien pide:
 * reusan su `previo`). Viven aparte de `crearConsultasDeVentas` porque ese archivo está en su tope de líneas. Chequeo: `test/integracion/servicio-de-sucursal.test.ts`.
 */
export type ServicioAbierto = Readonly<{
  servicioId: string;
  numero: number;
  fechaNegocio: string;
  abiertoEn: Date;
  abiertoPor: string;
}>;

/** Un servicio tal como lo muestra la lista: `abiertoPor` y `cerradoPor` son ids de persona (el correo lo resuelve la composición). */
export type ServicioDeLaLista = Readonly<{
  servicioId: string;
  numero: number;
  fechaNegocio: string;
  estado: "ABIERTO" | "CERRADO";
  abiertoEn: string;
  abiertoPor: string;
  cerradoEn: string | null;
  cerradoPor: string | null;
}>;

export type PaginaDeServicios = Readonly<{
  servicios: readonly ServicioDeLaLista[];
  /** Con qué se pide la página que sigue; `null` si no hay más. */
  siguiente: CursorDeServicios | null;
}>;

export type TicketDelDetalle = Readonly<{
  ticketId: string;
  numero: number;
  estado: string;
  totalVigente: ImporteJson;
  totalCobrado: ImporteJson;
  emitidoEn: string;
  /** Solo en una venta a cuenta EMITIDO que ya se saldó desde la cuenta; no suma en `totalCobrado`. */
  saldado?: SaldadoParaMostrar;
  /** Cargado a una habitación y sin cobrar (no está «por cobrar» en el bar); la clave falta en los demás. */
  cargadoAHabitacion?: CargadoAHabitacion;
}>;

export type DetalleDelServicio = Readonly<{
  servicio: ServicioDeLaLista;
  /** La suma de lo cobrado de los tickets no anulados del servicio. NO descuenta devoluciones. */
  totalCobrado: ImporteJson;
  tickets: readonly TicketDelDetalle[];
  siguiente: CursorDeTicketsDelServicio | null;
}>;

export type ErrorDeConsultaDeServicio =
  | MotivoDeRechazo
  | EmpresaNoOpera
  | ErrorDeAlcance
  | ErrorDePersistencia
  | "IDENTIFICADOR_INVALIDO"
  | "CURSOR_INVALIDO"
  | "LIMITE_INVALIDO"
  | "SERVICIO_NO_ENCONTRADO";

/** La acción que cada lectura exige al guard. */
export const DECLARACIONES_DE_CONSULTAS_DE_SERVICIO = {
  servicioAbierto: { accion: "servicio.ver" },
  serviciosDeLaSucursal: { accion: "servicio.ver" },
  detalleDelServicio: { accion: "servicio.ver" },
} as const satisfies Record<string, DeclaracionDeCaso>;

/** Cuántos servicios o tickets se entregan por página si no se pide otro número, y el máximo que se acepta. */
export const SERVICIOS_POR_PAGINA = 20;
export const MAXIMO_POR_PAGINA_DE_SERVICIOS = 50;

const importe = (monto: string): ImporteJson => ({ moneda: "ARS", monto });
const ES_UN_INSTANTE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;

function laLista(s: ServicioGuardado): ServicioDeLaLista {
  return {
    servicioId: s.id,
    numero: s.numero,
    fechaNegocio: s.fechaNegocio,
    estado: s.estado,
    abiertoEn: s.abiertoEn.toISOString(),
    abiertoPor: s.abiertoPor,
    cerradoEn: s.cerradoEn === null ? null : s.cerradoEn.toISOString(),
    cerradoPor: s.cerradoPor,
  };
}

function limiteDe(pedido: number | undefined): Resultado<number, "LIMITE_INVALIDO"> {
  const limite = pedido ?? SERVICIOS_POR_PAGINA;
  return Number.isInteger(limite) && limite >= 1 && limite <= MAXIMO_POR_PAGINA_DE_SERVICIOS
    ? ok(limite)
    : err("LIMITE_INVALIDO");
}

export function crearConsultasDeServicio(dependencias: DependenciasDeConsultasDeVentas) {
  const leer = <T>(
    contexto: ContextoOperativo,
    trabajo: (
      tx: TxDeConsultasDeVentas,
      alcance: "TODAS" | readonly SucursalId[],
    ) => Promise<Resultado<T, ErrorDeConsultaDeServicio>>,
  ): Promise<Resultado<T, ErrorDeConsultaDeServicio>> =>
    dependencias.transacciones.ejecutar(
      { contexto, aislamiento: "read committed", soloLectura: true },
      async (tx): Promise<Resultado<T, ErrorDeConsultaDeServicio>> => {
        const permiso = await exigirAccion(dependencias.reglas, "servicio.ver", () =>
          tx.autorizacion.delActor(contexto),
        );
        if (!permiso.ok) return permiso;
        const p = await previo(tx, contexto, dependencias);
        return p.ok ? trabajo(tx, p.valor.alcance) : p;
      },
    );

  return {
    /** El servicio abierto de la sucursal, o `null` si no hay. */
    servicioAbierto: (contexto: ContextoOperativo, entrada: Readonly<{ sucursalId: string }>) =>
      leer<ServicioAbierto | null>(contexto, async (tx, alcance) => {
        if (!esUuid(entrada.sucursalId)) return err("IDENTIFICADOR_INVALIDO");
        const sucursal = sucursalId(entrada.sucursalId);
        const permitida = exigirSucursal(alcance, sucursal);
        if (!permitida.ok) return permitida;
        const abierto = await tx.servicios.abiertoDeLaSucursal(contexto.empresaId, sucursal, "VER");
        return ok(
          abierto === null
            ? null
            : {
                servicioId: abierto.id,
                numero: abierto.numero,
                fechaNegocio: abierto.fechaNegocio,
                abiertoEn: abierto.abiertoEn,
                abiertoPor: abierto.abiertoPor,
              },
        );
      }),

    /** Los servicios de la sucursal, el más reciente primero, por cursor. */
    serviciosDeLaSucursal: (
      contexto: ContextoOperativo,
      entrada: Readonly<{
        sucursalId: string;
        despuesDe?: CursorDeServicios | undefined;
        limite?: number | undefined;
      }>,
    ) =>
      leer<PaginaDeServicios>(contexto, async (tx, alcance) => {
        if (!esUuid(entrada.sucursalId)) return err("IDENTIFICADOR_INVALIDO");
        const sucursal = sucursalId(entrada.sucursalId);
        const permitida = exigirSucursal(alcance, sucursal);
        if (!permitida.ok) return permitida;
        const limite = limiteDe(entrada.limite);
        if (!limite.ok) return limite;
        const cursor = entrada.despuesDe ?? null;
        if (cursor !== null && (!esUuid(cursor.id) || !ES_UN_INSTANTE.test(cursor.abiertoEn))) {
          return err("CURSOR_INVALIDO");
        }
        const filas = await tx.servicios.listar(
          contexto.empresaId,
          sucursal,
          cursor,
          limite.valor + 1,
        );
        const pagina = filas.slice(0, limite.valor);
        const ultimo = pagina.at(-1);
        return ok({
          servicios: pagina.map(laLista),
          siguiente:
            filas.length > limite.valor && ultimo !== undefined
              ? { abiertoEn: ultimo.abiertoEn.toISOString(), id: ultimo.id }
              : null,
        });
      }),

    /** Un servicio con el total cobrado y SOLO sus tickets, por cursor. */
    detalleDelServicio: (
      contexto: ContextoOperativo,
      entrada: Readonly<{
        servicioId: string;
        despuesDe?: CursorDeTicketsDelServicio | undefined;
        limite?: number | undefined;
      }>,
    ) =>
      leer<DetalleDelServicio>(contexto, async (tx, alcance) => {
        if (!esUuid(entrada.servicioId)) return err("IDENTIFICADOR_INVALIDO");
        const limite = limiteDe(entrada.limite);
        if (!limite.ok) return limite;
        const cursor = entrada.despuesDe ?? null;
        if (cursor !== null && (!esUuid(cursor.id) || !ES_UN_INSTANTE.test(cursor.emitidoEn))) {
          return err("CURSOR_INVALIDO");
        }
        const servicio = await tx.servicios.obtener(contexto.empresaId, entrada.servicioId);
        if (servicio === null) return err("SERVICIO_NO_ENCONTRADO");
        const permitida = exigirSucursal(alcance, servicio.sucursalId);
        if (!permitida.ok) return permitida;
        const filas = await tx.servicios.ticketsDelServicio(
          contexto.empresaId,
          servicio.id,
          cursor,
          limite.valor + 1,
        );
        const pagina = filas.slice(0, limite.valor);
        const ultimo = pagina.at(-1);
        const saldados = await saldadosParaMostrar(tx, contexto, pagina);
        const habitaciones = await habitacionesDe(tx, contexto, dependencias, pagina);
        return ok({
          servicio: laLista(servicio),
          totalCobrado: importe(await tx.servicios.totalCobrado(contexto.empresaId, servicio.id)),
          tickets: pagina.map((t) => ({
            ticketId: t.ticketId,
            numero: t.numero,
            estado: t.estado,
            totalVigente: importe(t.totalVigente),
            totalCobrado: importe(t.totalCobrado),
            emitidoEn: t.emitidoEn.toISOString(),
            ...conSaldado(saldados.get(t.ticketId)),
            ...conHabitacion(habitaciones.get(t.ticketId)),
          })),
          siguiente:
            filas.length > limite.valor && ultimo !== undefined
              ? { emitidoEn: ultimo.emitidoEn.toISOString(), id: ultimo.ticketId }
              : null,
        });
      }),
  };
}
