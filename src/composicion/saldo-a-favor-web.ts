import { errorDeCodigo, type Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import { ARS } from "../primitivas/dinero/moneda";
import { instanteIsoEnArgentina } from "../primitivas/tiempo/instante-en-argentina";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import { aRespuesta, aRespuestaDeExcepcion, type DependenciasDeRespuesta } from "./a-respuesta";
import type {
  crearCobranzaACuenta,
  crearConsultasDeLaCobranzaACuenta,
  crearLecturasDeSenasAplicadas,
} from "./cobranza-a-cuenta";
import type { SenaAplicadaDelCliente } from "../modulos/cuenta_corriente/publico";
import type { DeudaAbiertaParaLaPantalla } from "./cobranza-a-cuenta-web";
import { entradaDeLaFicha } from "./entradas-de-cuenta-corriente";
import {
  entradaDeAnularCobranzaACuenta,
  entradaDeAplicarSaldoAFavor,
  entradaDeDeshacerAplicacion,
  entradaDeDeshacerSena,
} from "./entradas-de-saldo-a-favor";
import { traducirErrorDeCobrar } from "./errores-de-cobrar";

/**
 * Las acciones de la web del saldo a favor y de la anulación de una cobranza a cuenta (T1b-2b; DEC-CCL-012 a 014): la hoja de «Aplicar saldo a favor» (el saldo, las deudas abiertas y lo ya aplicado),
 * aplicar, deshacer una aplicación y anular una cobranza a cuenta. La acción del servidor resuelve el CONTEXTO; del navegador vienen solo ids, la clave, el monto a aplicar (texto decimal; la moneda la
 * pone el servidor) y el motivo. Lo que el navegador NO decide:
 *  - qué saldo a favor se aplica: lo ELIGE a mano quien cobra, siempre (DEC-CCL-017, dueño 15/12/2026); el servidor no elige solo: valida que sea un saldo a favor abierto DE ESE cliente (y de esta empresa) y que alcance para el monto;
 *  - cuánto se deshace: TODO lo aplicado hoy de ese saldo a favor a esa deuda, leído del libro (el par tiene que ser de este cliente).
 * Idempotencia: la clave la genera la pantalla al abrir el formulario y la repite en cada reintento. Permisos: los exige cada caso de uso. Errores: el genérico (`errores-de-cobrar.ts`).
 * Chequeo: `test/integracion/saldo-a-favor-web.test.ts`.
 */

type Importe = Readonly<{ moneda: string; monto: string }>;

const MONEDA = ARS;

export type DependenciasDeSaldoAFavorWeb = Readonly<{
  cobranza: () => Pick<
    ReturnType<typeof crearCobranzaACuenta>,
    | "aplicarSaldoAFavor"
    | "deshacerAplicacionDeSaldoAFavor"
    | "deshacerSenaAplicada"
    | "anularCobranzaACuenta"
  >;
  consultasDeLaCobranza: () => Pick<
    ReturnType<typeof crearConsultasDeLaCobranzaACuenta>,
    "hojaParaAplicarSaldo"
  >;
  lecturasDeSenas: () => ReturnType<typeof crearLecturasDeSenasAplicadas>;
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

/** Un saldo a favor abierto del cliente, para que quien cobra elija cuál usar: cuándo se registró (día en Argentina) y lo que le queda por aplicar. */
export type SaldoAFavorParaElegir = Readonly<{
  creditoId: string;
  fecha: string;
  pendiente: Importe;
}>;

export type HojaDeSaldoAFavorParaLaPantalla = Readonly<{
  cliente: Readonly<{ id: string; nombre: string | null }>;
  saldoAFavor: Importe;
  creditos: readonly SaldoAFavorParaElegir[];
  deudas: readonly DeudaAbiertaParaLaPantalla[];
  aplicaciones: readonly AplicacionParaLaPantalla[];
  /** Las señas aplicadas a facturas: vacío para quien no ve la cuenta (DEC-CCL-058). */
  senas: readonly SenaAplicadaDelCliente[];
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
    const hoja = await d.consultasDeLaCobranza().hojaParaAplicarSaldo(contexto, { clienteId });
    if (!hoja.ok) return hoja;
    const h = hoja.valor;
    const aplicadas = new Map(h.aplicadas.map((a) => [a.cargoId, a]));
    const senas = await d
      .lecturasDeSenas()
      .senasAplicadasDelCliente(contexto, { clienteId: h.cliente.id });
    // Sin la acción de ver la cuenta esos renglones no viajan; cualquier otro rechazo corta la hoja.
    if (!senas.ok && senas.error !== "SIN_PERMISO") return senas;
    return ok({
      senas: senas.ok ? senas.valor : [],
      cliente: h.cliente,
      saldoAFavor: h.saldoAFavor.total,
      creditos: h.saldoAFavor.creditos.map((c) => ({
        creditoId: c.creditoId,
        fecha: instanteIsoEnArgentina(new Date(c.registradoEn)).slice(0, 10),
        pendiente: c.pendiente,
      })),
      deudas: h.deudas,
      aplicaciones: h.saldoAFavor.aplicaciones.map((a) => {
        const deuda = aplicadas.get(a.cargoId);
        return {
          creditoId: a.creditoId,
          cargoId: a.cargoId,
          importe: a.importe,
          deuda: deuda === undefined ? null : { fecha: deuda.fecha, ticket: deuda.ticket },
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
      .hojaParaAplicarSaldo(contexto, { clienteId: e.clienteId });
    if (!aFavor.ok) return aFavor;
    // El crédito lo eligió la persona: tiene que ser un saldo a favor DE ESTE cliente (la lista sale del libro de la empresa): uno abierto o uno que ya tiene aplicaciones (si se aplicó del todo, ya no figura
    // abierto y repetir el mismo pedido tiene que devolver lo hecho, no rechazarse). Uno de otro cliente u otra empresa no está: es el genérico, sin decir si existe.
    // El tope («que alcance») NO se adelanta acá: lo impone el libro en la base, en la misma transacción, y así un reintento con la misma clave sigue siendo idempotente aunque el saldo ya haya bajado.
    const esDelCliente =
      aFavor.valor.saldoAFavor.creditos.some((c) => c.creditoId === e.creditoId) ||
      aFavor.valor.saldoAFavor.aplicaciones.some((a) => a.creditoId === e.creditoId);
    if (!esDelCliente) return err("SALDO_A_FAVOR_NO_ENCONTRADO");
    const r = await d.cobranza().aplicarSaldoAFavor(contexto, {
      claveDeIdempotencia: e.claveIdempotencia,
      creditoId: e.creditoId,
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
      .hojaParaAplicarSaldo(contexto, { clienteId: e.clienteId });
    if (!aFavor.ok) return aFavor;
    const aplicacion = aFavor.valor.saldoAFavor.aplicaciones.find(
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

/** Lo que la persona puede entender de un rechazo al deshacer una seña; lo demás, como siempre. */
const RECHAZOS_DE_LA_SENA: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  SENA_NO_APLICADA: { codigo: "RESERVAS_SENA_APLICADA_CAMBIO" },
  DESHACER_SUPERA_LO_IMPUTADO: { codigo: "RESERVAS_SENA_APLICADA_CAMBIO" },
  FACTURA_CON_NOTA_DE_CREDITO: { codigo: "RESERVAS_SENA_APLICADA_CON_NOTA" },
  MOTIVO_INVALIDO: { codigo: "RESERVAS_SENA_APLICADA_MOTIVO", campo: "motivo" },
};

/** Deshace lo que una seña cubre de una factura: entero, con motivo. */
export async function deshacerLaSena(
  d: DependenciasDeSaldoAFavorWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ yaExistia: boolean }>>> {
  const entrada = entradaDeDeshacerSena(crudo);
  if (!entrada.ok) return { ok: false, error: GENERICO };
  const e = entrada.valor;
  return conTraduccion(d, async () => {
    const r = await d.cobranza().deshacerSenaAplicada(contexto, {
      claveDeIdempotencia: e.claveIdempotencia,
      senaId: e.senaId,
      cargoId: e.cargoId,
      importe: { moneda: MONEDA, monto: e.monto },
      motivo: e.motivo,
    });
    if (r.ok) return ok({ yaExistia: r.valor.yaExistia });
    const propio = typeof r.error === "string" ? RECHAZOS_DE_LA_SENA[r.error] : undefined;
    return propio === undefined ? r : err(propio);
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
