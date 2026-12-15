import { errorDeCodigo, type Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import { aRespuesta, aRespuestaDeExcepcion, type DependenciasDeRespuesta } from "./a-respuesta";
import type { crearCobranzaACuenta, crearConsultasDeLaCobranzaACuenta } from "./cobranza-a-cuenta";
import type { CajasParaCobrarParaLaPantalla, OpcionesDeCobroParaLaPantalla } from "./cobrar-web";
import { presentarLasCajas, presentarLasOpciones, sinAusentes } from "./cobrar-web";
import type { crearCobroACuenta } from "./cobro-a-cuenta";
import {
  entradaDeCobrarACuentaDelCliente,
  entradaDeLaVistaPreviaDeLaCobranza,
} from "./entradas-de-cobranza-a-cuenta";
import { entradaDeLaFicha } from "./entradas-de-cuenta-corriente";
import { traducirErrorDeCobrar } from "./errores-de-cobrar";
import type { Web } from "./web";

/**
 * Las acciones de la web de «Cobrar a cuenta» (T1b-2a; DEC-CCL-011 y 012): la hoja (el cliente, su saldo, su saldo a favor, sus deudas abiertas, las cajas y los medios de la sucursal elegida), la vista
 * previa del reparto y el cobro. Vive acá (no en `apps/web`) para probarse con la base real sin levantar Next. La acción del servidor resuelve el CONTEXTO y la SUCURSAL (la de la barra, validada contra
 * el alcance); del navegador vienen solo los ids, la clave y lo que el cliente entrega por medio (el monto, en texto decimal: la moneda la pone el servidor). El reparto NO lo calcula la pantalla: lo
 * calcula el servidor con la misma regla que el cobro (`previsualizarCobranzaACuenta`), y el cobro vuelve a repartir en su transacción.
 *
 * Idempotencia: la clave la genera la pantalla al abrir el formulario y la repite en cada reintento; repetir devuelve lo hecho (`yaExistia`). Permisos: los exige cada caso de uso (cobrar a cuenta y
 * registrar ingresos de Caja; ver la cuenta para la hoja; `ventas.ver` para las cajas y los medios). Errores: los de cobrar en el mostrador (`errores-de-cobrar.ts`), genérico salvo los avisos aprobados
 * de la caja y la jornada. Previene: un reparto distinto entre lo que se ve y lo que se cobra, un cobro doble por un reintento y un error de caja crudo en la pantalla.
 * Chequeo: `src/composicion/cobranza-a-cuenta-web.test.ts` y `test/integracion/cobranza-a-cuenta-web.test.ts`.
 */

type Importe = Readonly<{ moneda: string; monto: string }>;

/** La moneda de la cobranza a cuenta: la del libro del cliente. Una cobranza en otra moneda no existe hoy (CC-010 del dueño). */
const MONEDA = "ARS";

export type DependenciasDeCobranzaACuentaWeb = Readonly<{
  cobranza: () => Pick<ReturnType<typeof crearCobranzaACuenta>, "cobrarACuenta">;
  consultasDeLaCobranza: () => ReturnType<typeof crearConsultasDeLaCobranzaACuenta>;
  cuenta: () => Pick<ReturnType<Web["consultasDeCuentaCorriente"]>, "verEstadoDeCuenta">;
  cajas: () => Pick<
    ReturnType<Web["consultasDeVentas"]>,
    "estadoDeCajasParaCobrar" | "opcionesParaCobrar"
  >;
  cobro: () => Pick<
    ReturnType<typeof crearCobroACuenta>,
    "nombreDeLaSucursal" | "saldoDelClienteACuenta"
  >;
  respuesta: DependenciasDeRespuesta;
}>;

const GENERICO = errorDeCodigo("CAJA_ACCION_NO_PERMITIDA");

async function conTraduccion<T>(
  d: DependenciasDeCobranzaACuentaWeb,
  trabajo: () => Promise<Resultado<T, unknown>>,
): Promise<Respuesta<T>> {
  try {
    const r = await trabajo();
    return aRespuesta(r.ok ? r : err(traducirErrorDeCobrar(r.error)), d.respuesta, (x) => x);
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

export type DeudaAbiertaParaLaPantalla = Readonly<{
  /** El asiento del cargo: la vista previa dice cuánto se le imputa por este id. */
  cargoId: string;
  fecha: string;
  venceEl: string | null;
  vencida: boolean;
  pendiente: Importe;
  ticket: Readonly<{
    numero: number;
    canal: "SALON" | "MOSTRADOR";
    sucursal: string | null;
  }> | null;
}>;

export type HojaDeCobranzaACuentaParaLaPantalla = Readonly<{
  cliente: Readonly<{ id: string; nombre: string | null }>;
  saldo: Importe;
  saldoAFavor: Importe;
  disponible: Importe;
  deudas: readonly DeudaAbiertaParaLaPantalla[];
  /** El nombre de la sucursal elegida (rotula cada caja); `null` si no se pudo leer. */
  sucursal: string | null;
  cajas: CajasParaCobrarParaLaPantalla["cajas"];
  jornadaActual: CajasParaCobrarParaLaPantalla["jornadaActual"];
  /** Medios, cuentas y datos de la sucursal; `null` si la sucursal no tiene cajas. */
  opciones: OpcionesDeCobroParaLaPantalla | null;
}>;

/**
 * La hoja de «Cobrar a cuenta» de un cliente en la sucursal elegida. Son LECTURAS: no escriben ni auditan. El estado de cuenta exige que el cliente tenga ficha de cuenta (la pantalla se abre desde ella);
 * uno ajeno, inexistente o mal escrito es el genérico.
 */
export async function hojaDeLaCobranzaACuenta(
  d: DependenciasDeCobranzaACuentaWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<HojaDeCobranzaACuentaParaLaPantalla>> {
  const entrada = entradaDeLaFicha(crudo);
  if (!entrada.ok) return { ok: false, error: GENERICO };
  const clienteId = entrada.valor.parteId;
  return conTraduccion(d, async () => {
    const estado = await d.cuenta().verEstadoDeCuenta(contexto, { parteId: clienteId });
    if (!estado.ok) return estado;
    const e = estado.valor;
    const aFavor = await d.consultasDeLaCobranza().saldoAFavorDelCliente(contexto, { clienteId });
    if (!aFavor.ok) return aFavor;
    const cajas = await d.cajas().estadoDeCajasParaCobrar(contexto, { sucursalId });
    if (!cajas.ok) return cajas;
    const presentadas = presentarLasCajas(cajas.valor);
    // Las opciones dependen de la sucursal de la caja, no de la caja: alcanza con las de una (la abierta si hay, si no la primera).
    const referencia =
      presentadas.cajas.find((c) => c.estado === "ABIERTA") ?? presentadas.cajas[0];
    let opciones: OpcionesDeCobroParaLaPantalla | null = null;
    if (referencia !== undefined) {
      const leidas = await d.cajas().opcionesParaCobrar(contexto, { cajaId: referencia.cajaId });
      if (!leidas.ok) return leidas;
      opciones = presentarLasOpciones(leidas.valor);
    }
    const sucursal = await d.cobro().nombreDeLaSucursal(contexto, { sucursalId });
    if (!sucursal.ok) return sucursal;
    // El ticket de cada deuda sale de su línea del estado de cuenta (el mismo asiento).
    const ticketDe = new Map(e.lineas.map((l) => [l.asientoId, l.ticket]));
    return ok({
      cliente: { id: e.cuenta.parteId, nombre: e.cliente.nombre },
      saldo: e.saldo,
      saldoAFavor: aFavor.valor.total,
      disponible: e.disponible,
      deudas: e.cargosPendientes.map((c) => ({
        cargoId: c.asientoId,
        fecha: c.fechaDeNegocio,
        venceEl: c.venceEl,
        vencida: c.vencida,
        pendiente: c.pendiente,
        ticket: ticketDe.get(c.asientoId) ?? null,
      })),
      sucursal: sucursal.valor,
      cajas: presentadas.cajas,
      jornadaActual: presentadas.jornadaActual,
      opciones,
    });
  });
}

export type VistaPreviaParaLaPantalla = Readonly<{
  imputaciones: readonly Readonly<{ cargoId: string; pendiente: Importe; seImputa: Importe }>[];
  imputado: Importe;
  aFavor: Importe;
}>;

/** Cómo se repartiría `monto` hoy entre las deudas del cliente y cuánto quedaría a su favor. Solo lectura; no promete nada: el cobro reparte de nuevo. */
export async function previsualizarLaCobranzaACuenta(
  d: DependenciasDeCobranzaACuentaWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<VistaPreviaParaLaPantalla>> {
  const entrada = entradaDeLaVistaPreviaDeLaCobranza(crudo);
  if (!entrada.ok) return { ok: false, error: GENERICO };
  return conTraduccion(d, async () => {
    const vista = await d.consultasDeLaCobranza().previsualizarCobranzaACuenta(contexto, {
      clienteId: entrada.valor.clienteId,
      total: { moneda: MONEDA, monto: entrada.valor.monto },
    });
    if (!vista.ok) return vista;
    return ok({
      imputaciones: vista.valor.imputaciones.map((i) => ({
        cargoId: i.cargoId,
        pendiente: i.pendiente,
        seImputa: i.seImputa,
      })),
      imputado: vista.valor.imputado,
      aFavor: vista.valor.aFavor,
    });
  });
}

export type CobranzaACuentaParaLaPantalla = Readonly<{
  ingresoId: string;
  total: Importe;
  imputado: Importe;
  /** Cuántas deudas se saldaron (total o parcialmente). */
  deudasImputadas: number;
  aFavor: Importe;
  /** El saldo del cliente DESPUÉS del cobro; `null` si no se pudo leer (no esconde el cobro hecho). */
  saldoDelCliente: Importe | null;
  yaExistia: boolean;
}>;

/** Cobra a cuenta: un ingreso de Caja con uno o varios medios y sus asientos, todo o nada (`cobrarACuenta`). Repetir con la misma clave devuelve lo hecho. */
export async function cobrarACuentaDelCliente(
  d: DependenciasDeCobranzaACuentaWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<CobranzaACuentaParaLaPantalla>> {
  const entrada = entradaDeCobrarACuentaDelCliente(crudo);
  if (!entrada.ok) return { ok: false, error: GENERICO };
  const e = entrada.valor;
  return conTraduccion(d, async () => {
    const cobrado = await d.cobranza().cobrarACuenta(contexto, {
      claveDeIdempotencia: e.claveIdempotencia,
      clienteId: e.clienteId,
      cajaId: e.cajaId,
      cobros: e.cobros.map((c) => ({
        medioDePagoId: c.medioDePagoId,
        cuentaDeCobroId: c.cuentaDeCobroId,
        importe: { moneda: MONEDA, monto: c.monto },
        ...(c.datos === undefined ? {} : { datos: sinAusentes(c.datos) }),
      })),
    });
    if (!cobrado.ok) return cobrado;
    // El saldo de después es informativo: si no se puede leer, el cobro ya hecho NO se esconde.
    const saldo = await d.cobro().saldoDelClienteACuenta(contexto, { clienteId: e.clienteId });
    return ok({
      ingresoId: cobrado.valor.ingresoId,
      total: cobrado.valor.total,
      imputado: cobrado.valor.imputado,
      deudasImputadas: cobrado.valor.imputaciones.length,
      aFavor: cobrado.valor.aFavor,
      saldoDelCliente: saldo.ok ? saldo.valor : null,
      yaExistia: cobrado.valor.yaExistia,
    });
  });
}
