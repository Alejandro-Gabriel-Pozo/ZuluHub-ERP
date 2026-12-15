import { errorDeCodigo, type Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import { importeDesdeTexto } from "../primitivas/dinero/importe";
import { ARS } from "../primitivas/dinero/moneda";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import { aRespuesta, aRespuestaDeExcepcion, type DependenciasDeRespuesta } from "./a-respuesta";
import type { crearCobranzaACuenta, crearConsultasDeLaCobranzaACuenta } from "./cobranza-a-cuenta";
import type { DeudaAbiertaParaLaPantalla } from "./cobranza-a-cuenta-web";
import { entradaDeLaFicha } from "./entradas-de-cuenta-corriente";
import {
  entradaDeAnularCobranzaACuenta,
  entradaDeAplicarSaldoAFavor,
  entradaDeDeshacerAplicacion,
} from "./entradas-de-saldo-a-favor";
import { traducirErrorDeCobrar } from "./errores-de-cobrar";
import type { Web } from "./web";

/**
 * Las acciones de la web del saldo a favor y de la anulación de una cobranza a cuenta (T1b-2b; DEC-CCL-012 a 014): la hoja de «Aplicar saldo a favor» (el saldo, las deudas abiertas y lo ya aplicado),
 * aplicar, deshacer una aplicación y anular una cobranza a cuenta. La acción del servidor resuelve el CONTEXTO; del navegador vienen solo ids, la clave, el monto a aplicar (texto decimal; la moneda la
 * pone el servidor) y el motivo. Lo que el navegador NO decide:
 *  - qué saldo a favor se aplica: el MÁS ANTIGUO que alcance para el monto (si ninguno alcanza, el más antiguo, y el libro rechaza con el genérico) — SUPUESTO (DEC-CCL-017), reversible: la pantalla no elige crédito;
 *  - cuánto se deshace: TODO lo aplicado hoy de ese saldo a favor a esa deuda, leído del libro (el par tiene que ser de este cliente).
 * Idempotencia: la clave la genera la pantalla al abrir el formulario y la repite en cada reintento. Permisos: los exige cada caso de uso. Errores: el genérico (`errores-de-cobrar.ts`).
 * Chequeo: `test/integracion/saldo-a-favor-web.test.ts`.
 */

type Importe = Readonly<{ moneda: string; monto: string }>;

const MONEDA = ARS;

export type DependenciasDeSaldoAFavorWeb = Readonly<{
  cobranza: () => Pick<
    ReturnType<typeof crearCobranzaACuenta>,
    "aplicarSaldoAFavor" | "deshacerAplicacionDeSaldoAFavor" | "anularCobranzaACuenta"
  >;
  consultasDeLaCobranza: () => Pick<
    ReturnType<typeof crearConsultasDeLaCobranzaACuenta>,
    "saldoAFavorDelCliente"
  >;
  cuenta: () => Pick<ReturnType<Web["consultasDeCuentaCorriente"]>, "verEstadoDeCuenta">;
  respuesta: DependenciasDeRespuesta;
}>;

const GENERICO = errorDeCodigo("CAJA_ACCION_NO_PERMITIDA");

async function conTraduccion<T>(
  d: DependenciasDeSaldoAFavorWeb,
  trabajo: () => Promise<Resultado<T, unknown>>,
): Promise<Respuesta<T>> {
  try {
    const r = await trabajo();
    return aRespuesta(r.ok ? r : err(traducirErrorDeCobrar(r.error)), d.respuesta, (x) => x);
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

export type AplicacionParaLaPantalla = Readonly<{
  creditoId: string;
  cargoId: string;
  importe: Importe;
  /** La deuda a la que se aplicó, con su ticket (si nació de uno); `null` si ya no figura en el estado de cuenta. */
  deuda: Readonly<{
    fecha: string;
    ticket: DeudaAbiertaParaLaPantalla["ticket"];
  }> | null;
}>;

export type HojaDeSaldoAFavorParaLaPantalla = Readonly<{
  cliente: Readonly<{ id: string; nombre: string | null }>;
  saldoAFavor: Importe;
  deudas: readonly DeudaAbiertaParaLaPantalla[];
  aplicaciones: readonly AplicacionParaLaPantalla[];
}>;

/** La hoja de «Aplicar saldo a favor» de un cliente con ficha. Son LECTURAS. Uno ajeno, inexistente o mal escrito es el genérico. */
export async function hojaDelSaldoAFavor(
  d: DependenciasDeSaldoAFavorWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<HojaDeSaldoAFavorParaLaPantalla>> {
  const entrada = entradaDeLaFicha(crudo);
  if (!entrada.ok) return { ok: false, error: GENERICO };
  const clienteId = entrada.valor.parteId;
  return conTraduccion(d, async () => {
    const estado = await d.cuenta().verEstadoDeCuenta(contexto, { parteId: clienteId });
    if (!estado.ok) return estado;
    const e = estado.valor;
    const aFavor = await d.consultasDeLaCobranza().saldoAFavorDelCliente(contexto, { clienteId });
    if (!aFavor.ok) return aFavor;
    const linea = new Map(e.lineas.map((l) => [l.asientoId, l]));
    return ok({
      cliente: { id: e.cuenta.parteId, nombre: e.cliente.nombre },
      saldoAFavor: aFavor.valor.total,
      deudas: e.cargosPendientes.map((c) => ({
        cargoId: c.asientoId,
        fecha: c.fechaDeNegocio,
        venceEl: c.venceEl,
        vencida: c.vencida,
        pendiente: c.pendiente,
        ticket: linea.get(c.asientoId)?.ticket ?? null,
      })),
      aplicaciones: aFavor.valor.aplicaciones.map((a) => {
        const l = linea.get(a.cargoId);
        return {
          creditoId: a.creditoId,
          cargoId: a.cargoId,
          importe: a.importe,
          deuda: l === undefined ? null : { fecha: l.fechaDeNegocio, ticket: l.ticket },
        };
      }),
    });
  });
}

/** Aplica `monto` del saldo a favor a una deuda del cliente. Repetir con la misma clave devuelve lo hecho. */
export async function aplicarElSaldoAFavor(
  d: DependenciasDeSaldoAFavorWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ yaExistia: boolean }>>> {
  const entrada = entradaDeAplicarSaldoAFavor(crudo);
  if (!entrada.ok) return { ok: false, error: GENERICO };
  const e = entrada.valor;
  return conTraduccion(d, async () => {
    const aFavor = await d
      .consultasDeLaCobranza()
      .saldoAFavorDelCliente(contexto, { clienteId: e.clienteId });
    if (!aFavor.ok) return aFavor;
    const creditos = aFavor.valor.creditos;
    // El más antiguo que alcance; si ninguno alcanza, el más antiguo (el libro rechaza: nunca se aplica de más).
    const credito =
      creditos.find((c) => alcanza(c.pendiente.monto, e.monto)) ?? creditos[0] ?? null;
    if (credito === null) return err("SIN_SALDO_A_FAVOR");
    const r = await d.cobranza().aplicarSaldoAFavor(contexto, {
      claveDeIdempotencia: e.claveIdempotencia,
      creditoId: credito.creditoId,
      cargoId: e.cargoId,
      importe: { moneda: MONEDA, monto: e.monto },
    });
    return r.ok ? ok({ yaExistia: r.valor.yaExistia }) : r;
  });
}

/** Deshace TODO lo aplicado hoy de un saldo a favor a una deuda del cliente (el importe lo lee el servidor). */
export async function deshacerLaAplicacion(
  d: DependenciasDeSaldoAFavorWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ yaExistia: boolean }>>> {
  const entrada = entradaDeDeshacerAplicacion(crudo);
  if (!entrada.ok) return { ok: false, error: GENERICO };
  const e = entrada.valor;
  return conTraduccion(d, async () => {
    const aFavor = await d
      .consultasDeLaCobranza()
      .saldoAFavorDelCliente(contexto, { clienteId: e.clienteId });
    if (!aFavor.ok) return aFavor;
    const aplicacion = aFavor.valor.aplicaciones.find(
      (a) => a.creditoId === e.creditoId && a.cargoId === e.cargoId,
    );
    // Sin aplicación vigente (ya deshecha, de otro cliente o inventada): si la clave ya hizo esto, el caso de uso devuelve lo hecho; si no, el genérico.
    if (aplicacion === undefined) return err("APLICACION_NO_ENCONTRADA");
    const r = await d.cobranza().deshacerAplicacionDeSaldoAFavor(contexto, {
      claveDeIdempotencia: e.claveIdempotencia,
      creditoId: aplicacion.creditoId,
      cargoId: aplicacion.cargoId,
      importe: aplicacion.importe,
    });
    return r.ok ? ok({ yaExistia: r.valor.yaExistia }) : r;
  });
}

/** Anula una cobranza a cuenta del cliente: la plata sale de la caja por los mismos medios y las deudas vuelven a quedar abiertas. */
export async function anularLaCobranzaACuenta(
  d: DependenciasDeSaldoAFavorWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ yaExistia: boolean }>>> {
  const entrada = entradaDeAnularCobranzaACuenta(crudo);
  if (!entrada.ok) return { ok: false, error: GENERICO };
  const e = entrada.valor;
  return conTraduccion(d, async () => {
    const r = await d.cobranza().anularCobranzaACuenta(contexto, {
      claveDeIdempotencia: e.claveIdempotencia,
      ingresoId: e.ingresoId,
      motivo: e.motivo,
    });
    return r.ok ? ok({ yaExistia: r.valor.yaExistia }) : r;
  });
}

/** ¿`pendiente` alcanza para `monto`? En centavos exactos (`primitivas/dinero`); un monto que no es un importe no alcanza (el caso de uso lo rechaza después). */
function alcanza(pendiente: string, monto: string): boolean {
  try {
    return importeDesdeTexto(ARS, pendiente).unidades >= importeDesdeTexto(ARS, monto).unidades;
  } catch {
    return false;
  }
}
