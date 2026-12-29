import { exigirSucursal } from "../../../capacidades/permisos/alcance";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { comprobarQueOpera } from "../../../contexto/estados";
import {
  importeATexto,
  importeCero,
  importeDesdeTexto,
  sumar,
} from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import { sucursalId as aSucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { fechaCivilDesdeTexto, type FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import { hoyEnArgentina } from "../../../primitivas/tiempo/fecha-civil-hasta-hoy";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { cargarEstadosDeLaEmpresa } from "../../empresas/publico";
import { ES_UUID, hoyDelPedido } from "../casos-de-uso/comun";
import type { DependenciasDeReservas, TxDeReservas } from "../casos-de-uso/contrato";
import { elRenglonSePuedePasar } from "../casos-de-uso/cuenta-en-tx";
import type { ErrorDeReservas } from "../casos-de-uso/errores";
import { cargosPorFacturar } from "../dominio/cargos-por-facturar";
import type { CursorDeEstadiasPendientes } from "../persistencia/repositorio-de-pendientes-de-facturar";
import { cobrosDeSenaDeLaEstadiaEnTx } from "./cobros-en-tx";
import { DECLARACIONES_DE_CONSULTAS_DE_RESERVAS as D } from "./declaraciones";
import { nombresDeLoCobrado } from "./precio";

/**
 * «Pendientes de facturar», lo de las estadías de UNA sucursal (guard «Emitir comprobantes»): lo que ya está en la cuenta sin factura que valga, las noches que ya se pueden pasar y no se pasaron, y las
 * señas sin factura. No escribe ni bloquea filas. Los importes los calcula el servidor. El orden (entrada, id) es estable entre páginas.
 */
export type EntradaDeEstadiasPendientes = Readonly<{
  sucursalId: string;
  despuesDe?: CursorDeEstadiasPendientes | undefined;
  limite?: number | undefined;
}>;

export type EstadiaPendiente = Readonly<{
  estadiaId: string;
  reservaId: string | null;
  titular: string;
  habitacion: string;
  entrada: string;
  salida: string;
  /** Lo de la cuenta que todavía no está en ninguna factura; `null` si no hay. */
  porFacturar: string | null;
  /** Las noches que ya se pueden pasar a la cuenta, con lo que cobra cada una. */
  sinPasar: readonly Readonly<{ noche: string; productos: readonly string[] }>[];
  senas: readonly Readonly<{ cobroId: string; fecha: string; importe: string }>[];
}>;

export type EstadiasPendientes = Readonly<{
  estadias: readonly EstadiaPendiente[];
  siguiente: CursorDeEstadiasPendientes | null;
}>;

type R = Resultado<
  EstadiasPendientes,
  ErrorDeReservas | ErrorDePersistencia | "LIMITE_INVALIDO" | "FECHA_INVALIDA"
>;

const POR_DEFECTO = 25;
const MAXIMO = 50;
/** Como en las ventas: si el prefiltro trae de más, se sigue leyendo, con un tope; `siguiente` retoma desde lo último mirado. */
const MAXIMO_DE_VUELTAS = 10;

const hayImporte = (importe: string) => importeDesdeTexto(ARS, importe).unidades !== 0n;
const total = (importes: readonly string[]) =>
  importes.reduce((s, i) => sumar(s, importeDesdeTexto(ARS, i)), importeCero(ARS));

/**
 * El total de la cuenta que se puede facturar. Mismo criterio que la pantalla de facturar (`vista-previa-de-la-factura-de-estadia`): un consumo con su ticket y distinto de cero, y las noches con algún
 * importe; una cortesía sola no queda pendiente. `null`: nada. `test/integracion/pendientes-de-facturar-estadias.test.ts` compara los dos.
 */
async function porFacturarDe(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  estadiaId: string,
): Promise<string | null> {
  const cuenta = await tx.cuentasDeEstadia.principalDe(contexto.empresaId, estadiaId);
  if (cuenta === null) return null;
  const facturados = await tx.facturacionDeEstadia.cargosConFactura(contexto.empresaId, cuenta.id);
  const pendientes = cargosPorFacturar(
    await tx.cuentasDeEstadia.cargos(contexto.empresaId, cuenta.id),
    estadiaId,
    facturados,
  );
  const nochesConImporte = new Set(
    pendientes.flatMap((c) =>
      c.origen !== "CONSUMO" && c.noche !== null && hayImporte(c.importe) ? [c.noche] : [],
    ),
  );
  const facturables = pendientes.filter((c) =>
    c.origen === "CONSUMO"
      ? c.ticketId !== null && hayImporte(c.importe)
      : c.noche !== null && nochesConImporte.has(c.noche),
  );
  return facturables.length === 0 ? null : importeATexto(total(facturables.map((c) => c.importe)));
}

async function sinPasarDe(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  estadia: Readonly<{ id: string; estado: string; entrada: string }>,
  hoy: FechaCivil,
): Promise<EstadiaPendiente["sinPasar"]> {
  const renglones = (await tx.renglonesPactados.vigentes(contexto.empresaId, estadia.id)).filter(
    (r) =>
      r.liquidacionId === null && hayImporte(r.importe) && elRenglonSePuedePasar(r, estadia, hoy),
  );
  if (renglones.length === 0) return [];
  const nombres = new Map(
    (await nombresDeLoCobrado(tx, contexto, renglones)).map((p) => [p.id, p.nombre]),
  );
  const noches = new Map<string, Set<string>>();
  for (const r of renglones) {
    const productos = noches.get(r.noche) ?? new Set<string>();
    const nombre = nombres.get(r.productoId);
    if (nombre !== undefined) productos.add(nombre);
    noches.set(r.noche, productos);
  }
  return [...noches]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([noche, productos]) => ({ noche, productos: [...productos] }));
}

async function pendienteDe(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  sucursalId: string,
  estadiaId: string,
  hoy: FechaCivil,
): Promise<EstadiaPendiente | null> {
  const fila = await tx.estadias.deLaListaPorId(contexto.empresaId, estadiaId);
  if (fila === null) return null;
  const porFacturar = await porFacturarDe(tx, contexto, estadiaId);
  const sinPasar = await sinPasarDe(tx, contexto, fila, hoy);
  const cobros = (await cobrosDeSenaDeLaEstadiaEnTx(tx, contexto, { estadiaId, sucursalId })) ?? [];
  if (porFacturar === null && sinPasar.length === 0 && cobros.length === 0) return null;
  return {
    estadiaId,
    reservaId: fila.reservaId,
    titular: fila.titular,
    habitacion: fila.habitacion,
    entrada: fila.entrada,
    salida: fila.salida,
    porFacturar,
    sinPasar,
    senas: cobros.map((c) => {
      const dia = hoyEnArgentina(c.creadoEn);
      if (!dia.ok) throw new RangeError(`un cobro sin fecha: ${dia.error}`);
      return { cobroId: c.cobroId, fecha: dia.valor, importe: c.total.monto };
    }),
  };
}

export function crearConsultaDePendientesDeFacturar(dependencias: DependenciasDeReservas) {
  return {
    estadiasPendientesDeFacturar: async (
      contexto: ContextoOperativo,
      entrada: EntradaDeEstadiasPendientes,
    ): Promise<R> => {
      const { sucursalId, despuesDe } = entrada;
      const limite = entrada.limite ?? POR_DEFECTO;
      if (!Number.isInteger(limite) || limite < 1 || limite > MAXIMO) return err("LIMITE_INVALIDO");
      if (
        !ES_UUID.test(sucursalId) ||
        (despuesDe !== undefined &&
          (!ES_UUID.test(despuesDe.estadiaId) || !fechaCivilDesdeTexto(despuesDe.entrada).ok))
      ) {
        return err("IDENTIFICADOR_INVALIDO");
      }
      const hoy = hoyDelPedido(contexto);
      if (!hoy.ok) return hoy;
      return dependencias.transacciones.ejecutar(
        { contexto, soloLectura: true },
        async (tx): Promise<R> => {
          const permiso = await exigirAccion(
            dependencias.reglas,
            D.estadiasPendientesDeFacturar.accion,
            () => tx.autorizacion.delActor(contexto),
          );
          if (!permiso.ok) return permiso;
          const opera = comprobarQueOpera(
            contexto.empresaId,
            await cargarEstadosDeLaEmpresa(tx, contexto.empresaId),
          );
          if (!opera.ok) return opera;
          const alcance = exigirSucursal(
            await tx.autorizacion.sucursalesDelActor(contexto),
            aSucursalId(sucursalId),
          );
          if (!alcance.ok) return alcance;

          const juntadas: (EstadiaPendiente & { cursor: CursorDeEstadiasPendientes })[] = [];
          let cursor = despuesDe ?? null;
          let quedan = false;
          for (let vuelta = 0; vuelta < MAXIMO_DE_VUELTAS; vuelta++) {
            const candidatas = await tx.pendientesDeFacturar.candidatas(contexto.empresaId, {
              sucursalId,
              despuesDe: cursor,
              limite: limite + 1,
            });
            for (const c of candidatas) {
              const p = await pendienteDe(tx, contexto, sucursalId, c.estadiaId, hoy.valor);
              if (p !== null) juntadas.push({ ...p, cursor: c });
              cursor = c;
            }
            quedan = candidatas.length > limite;
            if (!quedan || juntadas.length > limite) break;
          }
          const pagina = juntadas.slice(0, limite);
          const siguiente =
            juntadas.length > limite
              ? (pagina[pagina.length - 1]?.cursor ?? null)
              : quedan
                ? cursor
                : null;
          return ok({ estadias: pagina.map(({ cursor: _, ...estadia }) => estadia), siguiente });
        },
      );
    },
  };
}
