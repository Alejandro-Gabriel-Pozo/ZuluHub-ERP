import type { ContextoOperativo } from "../../../contexto/contexto";
import {
  importeATexto,
  importeCero,
  importeDesdeTexto,
  sumar,
} from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import { hoyEnArgentina } from "../../../primitivas/tiempo/fecha-civil-hasta-hoy";
import type { TxDeReservas } from "../casos-de-uso/contrato";
import { cargosPorFacturar, elRenglonSePuedePasar } from "../casos-de-uso/cuenta-en-tx";
import {
  retencionesDeLaEstadiaEnTx,
  senasDeLaEstadiaEnTx,
} from "../casos-de-uso/facturacion-en-tx";
import type { CursorDeEstadiasPendientes } from "../persistencia/repositorio-de-pendientes-de-facturar";
import { senasFacturablesEnTx } from "./sena-para-facturar";
import { nombresDeLoCobrado } from "./precio";

/**
 * «Pendientes de facturar», lo de las estadías de UNA sucursal: lo que ya está en la cuenta sin factura que valga, las noches que ya se pueden pasar y no se pasaron, y las señas sin factura. Lectura DENTRO
 * de la transacción de quien llama; sin guard (el permiso y la sucursal los exige la composición, como en la vista previa); sí el filtro por empresa y sucursal. No bloquea filas. Los importes los calcula
 * el servidor. El orden (entrada, id) es estable entre páginas.
 */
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
  /** Lo retenido de una seña que todavía no se facturó (A-112 punto 12). */
  retenciones: readonly Readonly<{
    resolucionId: string;
    cobroId: string;
    fecha: string;
    importe: string;
  }>[];
}>;

export type EstadiasPendientes = Readonly<{
  estadias: readonly EstadiaPendiente[];
  siguiente: CursorDeEstadiasPendientes | null;
}>;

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

/** Las señas que se pueden facturar (`sena-para-facturar.ts`) y no tienen una factura que siga valiendo. El recibo no las saca. */
async function senasSinFacturaDe(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  estadiaId: string,
  sucursalId: string,
) {
  const cobros = await senasFacturablesEnTx(tx, contexto, { estadiaId, sucursalId });
  if (cobros.length === 0) return cobros;
  const facturadas = new Set(
    (await senasDeLaEstadiaEnTx(tx, contexto, estadiaId)).flatMap((s) =>
      s.factura === null ? [] : [s.cobroId],
    ),
  );
  return cobros.filter((c) => !facturadas.has(c.cobroId));
}

/** El día de Argentina en que se cobró o se retuvo. */
function diaDe(momento: Date): string {
  const dia = hoyEnArgentina(momento);
  if (!dia.ok) throw new RangeError(`un movimiento sin fecha: ${dia.error}`);
  return dia.valor;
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
  const sinFactura = await senasSinFacturaDe(tx, contexto, estadiaId, sucursalId);
  const retenidas = (await retencionesDeLaEstadiaEnTx(tx, contexto, estadiaId)).filter(
    (r) => r.comprobanteId === null && !r.senaFacturada,
  );
  if ([sinPasar, sinFactura, retenidas].every((l) => l.length === 0) && porFacturar === null) {
    return null;
  }
  return {
    estadiaId,
    reservaId: fila.reservaId,
    titular: fila.titular,
    habitacion: fila.habitacion,
    entrada: fila.entrada,
    salida: fila.salida,
    porFacturar,
    sinPasar,
    senas: sinFactura.map((c) => ({
      cobroId: c.cobroId,
      fecha: diaDe(c.creadoEn),
      importe: c.total.monto,
    })),
    retenciones: retenidas.map((r) => ({
      resolucionId: r.resolucionId,
      cobroId: r.cobroId,
      fecha: diaDe(r.retenidaEn),
      importe: r.importe,
    })),
  };
}

export async function estadiasPendientesDeFacturarEnTx(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  dato: Readonly<{
    sucursalId: string;
    hoy: FechaCivil;
    despuesDe: CursorDeEstadiasPendientes | null;
    limite: number;
  }>,
): Promise<EstadiasPendientes> {
  const { sucursalId, hoy, limite } = dato;
  const juntadas: { estadia: EstadiaPendiente; cursor: CursorDeEstadiasPendientes }[] = [];
  let cursor = dato.despuesDe;
  let quedan = false;
  for (let vuelta = 0; vuelta < MAXIMO_DE_VUELTAS; vuelta++) {
    const candidatas = await tx.pendientesDeFacturar.candidatas(contexto.empresaId, {
      sucursalId,
      despuesDe: cursor,
      limite: limite + 1,
    });
    for (const c of candidatas) {
      const p = await pendienteDe(tx, contexto, sucursalId, c.estadiaId, hoy);
      if (p !== null) juntadas.push({ estadia: p, cursor: c });
      cursor = c;
    }
    quedan = candidatas.length > limite;
    if (!quedan || juntadas.length > limite) break;
  }
  const pagina = juntadas.slice(0, limite);
  const siguiente =
    juntadas.length > limite ? (pagina[pagina.length - 1]?.cursor ?? null) : quedan ? cursor : null;
  return { estadias: pagina.map((j) => j.estadia), siguiente };
}
