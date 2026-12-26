import { errorDeCodigo, type Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type {
  CobroReciente,
  CobroYaHecho,
  DeudorEncontrado,
  HojaDeLaDeuda,
  RepartoMostrado,
} from "../modulos/cuenta_corriente/publico";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import { aRespuesta, aRespuestaDeExcepcion, type DependenciasDeRespuesta } from "./a-respuesta";
import type { crearCobranzaACuenta, crearLecturasDeCobrarDeuda } from "./cobranza-a-cuenta";
import type { CajasParaCobrarParaLaPantalla, OpcionesDeCobroParaLaPantalla } from "./cobrar-web";
import { presentarLasCajas, presentarLasOpciones, sinAusentes } from "./cobrar-web";
import {
  entradaDeBuscarElCobro,
  entradaDeCobrarDeuda,
  entradaDeCobroReciente,
  entradaDeLaVistaPreviaDeCobrarDeuda,
} from "./entradas-de-cobranza-a-cuenta";
import { traducirErrorDeCobrar } from "./errores-de-cobrar";
import type { Web } from "./web";

/**
 * Las acciones de la web de «Cobrar deuda» (DEC-CCL-030 a 032): buscar quién debe, su hoja (las deudas de las sucursales que ve quien cobra, las cajas y los medios de la sucursal elegida) y el
 * cobro. Vive acá para probarse con la base real sin levantar Next. Del navegador vienen solo el texto buscado, los ids, la clave, las deudas marcadas y lo que el cliente entrega por medio (texto
 * decimal; la moneda la pone el servidor). El alcance «solo lo visible» y el tope no viajan: los fija el caso de uso. Repetir con la misma clave devuelve lo hecho.
 * Chequeo: `test/integracion/cobrar-deuda-web.test.ts`.
 */
type Importe = Readonly<{ moneda: string; monto: string }>;

const MONEDA = "ARS";

export type DependenciasDeCobrarDeudaWeb = Readonly<{
  cobranza: () => Pick<ReturnType<typeof crearCobranzaACuenta>, "cobrarDeuda">;
  lecturas: () => ReturnType<typeof crearLecturasDeCobrarDeuda>;
  cajas: () => Pick<
    ReturnType<Web["consultasDeVentas"]>,
    "estadoDeCajasParaCobrar" | "opcionesParaCobrar"
  >;
  respuesta: DependenciasDeRespuesta;
}>;

const GENERICO = errorDeCodigo("CAJA_ACCION_NO_PERMITIDA");

async function conTraduccion<T>(
  d: DependenciasDeCobrarDeudaWeb,
  trabajo: () => Promise<Resultado<T, unknown>>,
): Promise<Respuesta<T>> {
  try {
    const r = await trabajo();
    return aRespuesta(r.ok ? r : err(traducirErrorDeCobrar(r.error)), d.respuesta, (x) => x);
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

/** Con menos letras que el mínimo no se busca (no es un error para mostrar): la lista sale vacía y `corta` lo dice. */
export type BusquedaDeDeudores = Readonly<{
  clientes: readonly DeudorEncontrado[];
  corta: boolean;
}>;

export async function buscarDeudores(
  d: DependenciasDeCobrarDeudaWeb,
  contexto: ContextoOperativo,
  texto: string,
): Promise<Respuesta<BusquedaDeDeudores>> {
  return conTraduccion<BusquedaDeDeudores>(d, async () => {
    const r = await d.lecturas().buscarClientesConDeuda(contexto, { texto });
    if (r.ok) return ok({ clientes: r.valor, corta: false });
    return r.error === "BUSQUEDA_CORTA" ? ok({ clientes: [], corta: true }) : r;
  });
}

export type HojaDeCobrarDeudaParaLaPantalla = HojaDeLaDeuda &
  Readonly<{
    cajas: CajasParaCobrarParaLaPantalla["cajas"];
    jornadaActual: CajasParaCobrarParaLaPantalla["jornadaActual"];
    opciones: OpcionesDeCobroParaLaPantalla | null;
  }>;

export async function hojaDeCobrarDeuda(
  d: DependenciasDeCobrarDeudaWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  clienteId: string,
): Promise<Respuesta<HojaDeCobrarDeudaParaLaPantalla>> {
  return conTraduccion(d, async () => {
    const deuda = await d.lecturas().deudaParaCobrar(contexto, { clienteId, sucursalId });
    if (!deuda.ok) return deuda;
    const cajas = await d.cajas().estadoDeCajasParaCobrar(contexto, { sucursalId });
    if (!cajas.ok) return cajas;
    const presentadas = presentarLasCajas(cajas.valor);
    const referencia =
      presentadas.cajas.find((c) => c.estado === "ABIERTA") ?? presentadas.cajas[0];
    let opciones: OpcionesDeCobroParaLaPantalla | null = null;
    if (referencia !== undefined) {
      const leidas = await d.cajas().opcionesParaCobrar(contexto, { cajaId: referencia.cajaId });
      if (!leidas.ok) return leidas;
      opciones = presentarLasOpciones(leidas.valor);
    }
    return ok({
      ...deuda.valor,
      cajas: presentadas.cajas,
      jornadaActual: presentadas.jornadaActual,
      opciones,
    });
  });
}

export type DeudaCobradaParaLaPantalla = Readonly<{
  ingresoId: string;
  total: Importe;
  /** A qué deudas se aplicó y cuánto, en el orden en que se saldaron: el recibo. */
  imputaciones: readonly Readonly<{ cargoId: string; importe: Importe }>[];
  yaExistia: boolean;
}>;

export async function cobrarLaDeuda(
  d: DependenciasDeCobrarDeudaWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<DeudaCobradaParaLaPantalla>> {
  const entrada = entradaDeCobrarDeuda(crudo);
  if (!entrada.ok) return { ok: false, error: GENERICO };
  const e = entrada.valor;
  return conTraduccion(d, async () => {
    const cobrado = await d.cobranza().cobrarDeuda(contexto, {
      claveDeIdempotencia: e.claveIdempotencia,
      clienteId: e.clienteId,
      cajaId: e.cajaId,
      cobros: e.cobros.map((c) => ({
        medioDePagoId: c.medioDePagoId,
        cuentaDeCobroId: c.cuentaDeCobroId,
        importe: { moneda: MONEDA, monto: c.monto },
        ...(c.datos === undefined ? {} : { datos: sinAusentes(c.datos) }),
      })),
      ...(e.primero === undefined ? {} : { primero: e.primero }),
      esperado: e.esperado.map((x) => ({
        cargoId: x.cargoId,
        importe: { moneda: MONEDA, monto: x.monto },
      })),
    });
    if (!cobrado.ok) return cobrado;
    return ok({
      ingresoId: cobrado.valor.ingresoId,
      total: cobrado.valor.total,
      imputaciones: cobrado.valor.imputaciones,
      yaExistia: cobrado.valor.yaExistia,
    });
  });
}

/** Antes de confirmar: cuánto va a cada deuda. La calcula el servidor con la misma función que el cobro. */
export async function previsualizarLaDeuda(
  d: DependenciasDeCobrarDeudaWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<RepartoMostrado>> {
  const entrada = entradaDeLaVistaPreviaDeCobrarDeuda(crudo);
  if (!entrada.ok) return { ok: false, error: GENERICO };
  const { clienteId, monto, primero } = entrada.valor;
  return conTraduccion(d, () =>
    d.lecturas().previsualizarCobrarDeuda(contexto, {
      clienteId,
      total: { moneda: MONEDA, monto },
      ...(primero === undefined ? {} : { primero }),
    }),
  );
}

/** «¿Entró el cobro de este intento?» (tras un corte o una recarga). */
export async function buscarElCobro(
  d: DependenciasDeCobrarDeudaWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<CobroYaHecho>> {
  const entrada = entradaDeBuscarElCobro(crudo);
  if (!entrada.ok) return { ok: false, error: GENERICO };
  return conTraduccion(d, () =>
    d.lecturas().cobroDeDeudaPorClave(contexto, {
      claveDeIdempotencia: entrada.valor.claveIdempotencia,
      clienteId: entrada.valor.clienteId,
    }),
  );
}

/** «¿A este cliente ya se le cobró recién?»: solo para avisar antes de cobrar. */
export async function cobroRecienteDelCliente(
  d: DependenciasDeCobrarDeudaWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<CobroReciente>> {
  const entrada = entradaDeCobroReciente(crudo);
  if (!entrada.ok) return { ok: false, error: GENERICO };
  return conTraduccion(d, () => d.lecturas().cobroReciente(contexto, entrada.valor));
}
