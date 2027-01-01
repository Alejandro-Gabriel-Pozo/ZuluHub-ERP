import { z } from "zod";
import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { PistaDeParecido } from "../modulos/clientes/publico";
import { MAXIMO_DE_COBROS_POR_TICKET } from "../primitivas/dinero/limites-de-cobro";
import { ok, type Resultado } from "../primitivas/resultado/resultado";
import { aRespuesta, aRespuestaDeExcepcion, errDelRechazo } from "./a-respuesta";
import type { crearCobroDeReservas } from "./cobro-de-reservas";
import {
  presentarLasCajas,
  presentarLasOpciones,
  sinAusentes,
  type CajasParaCobrarParaLaPantalla,
  type OpcionesDeCobroParaLaPantalla,
} from "./cobrar-web";
import { datosDelCobro } from "./entradas-de-cobrar";
import { identificador, leer, texto } from "./entradas-de-facturacion-lectura";
import { respuestaGenericaDeReservas, traducirErrorDeReservas } from "./errores-de-reservas";
import { conError, type DependenciasDeReservasWeb } from "./reservas-web-listas";
import { esEstadiaDeLaSucursal } from "./reservas-web-pertenencia";
import type { Web } from "./web";

/**
 * La hoja de «Registrar cobro» de una estadía: lo que se muestra (saldo, cajas y medios de la sucursal), el cobro y la pregunta «¿entró?». Vive acá para probarse con la base real sin levantar Next.
 * La SUCURSAL la pone el servidor; del navegador no viene ni sucursal, ni cliente, ni empresa. El tope, el permiso y la caja los decide el servidor al cobrar.
 * Previene: cobrar una estadía de otra sucursal, mandar de más un dato que el servidor no espera y cobrar dos veces tras un corte.
 */

export type DependenciasDeCobroDeLaEstadiaWeb = DependenciasDeReservasWeb &
  Readonly<{
    cobro: () => ReturnType<typeof crearCobroDeReservas>;
    cajas: () => Pick<
      ReturnType<Web["consultasDeVentas"]>,
      "estadoDeCajasParaCobrar" | "opcionesParaCobrar"
    >;
    /** El nombre de la sucursal sale de las que la persona puede elegir (lo ven los tres roles): no pide permiso de Cuenta corriente ni de administración. */
    sucursales: () => Pick<ReturnType<Web["consultasDeEmpresas"]>, "sucursalesElegibles">;
  }>;

export type HojaDelCobroDeLaEstadia = Readonly<{
  estadiaId: string;
  habitacion: string;
  titular: string;
  /** Lo que le falta pagar al huésped (texto decimal): sin lo facturado a cuenta; negativo, a favor. */
  saldo: string;
  /** Sin cliente no hay de quién sea la seña. */
  conCliente: boolean;
  /** Fichas de clientes parecidas al huésped, para elegir antes de cobrar; vacía si no hay o si la persona no puede ver clientes. */
  parecidas: readonly Readonly<{
    parteId: string;
    nombre: string;
    coincide: readonly ("EMAIL" | "TELEFONO" | "NOMBRE")[];
    /** Con otra que se leería igual: lo que la distingue; `indistinguible`, ni así. */
    pistas: readonly PistaDeParecido[];
    indistinguible: boolean;
  }>[];
  sucursal: string | null;
  cajas: CajasParaCobrarParaLaPantalla["cajas"];
  jornadaActual: CajasParaCobrarParaLaPantalla["jornadaActual"];
  /** `null` si la sucursal no tiene cajas. */
  opciones: OpcionesDeCobroParaLaPantalla | null;
}>;

/** Es una LECTURA: no escribe ni audita. */
export async function verElCobroDeLaEstadia(
  d: DependenciasDeCobroDeLaEstadiaWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  estadiaId: string,
): Promise<Respuesta<HojaDelCobroDeLaEstadia>> {
  if (sucursalId === "") return respuestaGenericaDeReservas();
  try {
    const suya = await esEstadiaDeLaSucursal(d, contexto, sucursalId, estadiaId);
    if (!suya.ok) return conError(suya.error, d);
    if (!suya.valor) return respuestaGenericaDeReservas();
    const cuenta = await d.consultas().cuentaDeLaEstadia(contexto, { estadiaId });
    if (!cuenta.ok) return conError(cuenta.error, d);
    const estado = await d.cajas().estadoDeCajasParaCobrar(contexto, { sucursalId });
    if (!estado.ok) return conError(estado.error, d);
    const cajas = presentarLasCajas(estado.valor);
    // Las opciones dependen de la sucursal de la caja, no de la caja: alcanza con las de una (la abierta si hay).
    const referencia = cajas.cajas.find((c) => c.estado === "ABIERTA") ?? cajas.cajas[0];
    let opciones: OpcionesDeCobroParaLaPantalla | null = null;
    if (referencia !== undefined) {
      const leidas = await d.cajas().opcionesParaCobrar(contexto, { cajaId: referencia.cajaId });
      if (!leidas.ok) return conError(leidas.error, d);
      opciones = presentarLasOpciones(leidas.valor);
    }
    const elegibles = await d.sucursales().sucursalesElegibles(contexto);
    if (!elegibles.ok) return conError(elegibles.error, d);
    const c = cuenta.valor;
    const parecidas = await d.consultas().fichasParecidasParaCobrar(contexto, { estadiaId });
    // Quien no puede registrar cobros ve la hoja con «Cobrar» apagado: no hay nada que elegir.
    if (!parecidas.ok && parecidas.error !== "SIN_PERMISO") return conError(parecidas.error, d);
    return {
      ok: true,
      dato: {
        estadiaId,
        habitacion: c.estadia.habitacion,
        titular: c.estadia.titular,
        // Con saldo a favor se lee ese; si no, solo lo que paga el huésped.
        saldo: c.saldo.startsWith("-") ? c.saldo : c.faltaCobrarDirecto,
        conCliente: c.estadia.parteId !== null,
        parecidas: parecidas.ok ? parecidas.valor : [],
        sucursal: elegibles.valor.find((s) => String(s.id) === sucursalId)?.nombre ?? null,
        cajas: cajas.cajas,
        jornadaActual: cajas.jornadaActual,
        opciones,
      },
    };
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

const cobro = z.strictObject({
  medioDePagoId: identificador,
  cuentaDeCobroId: identificador.nullable(),
  importe: z.strictObject({ moneda: z.literal("ARS"), monto: texto }),
  datos: datosDelCobro.omit({ conQueSePago: true }).optional(),
});
const formaDelCobro = z.strictObject({
  estadiaId: identificador,
  claveIdempotencia: identificador,
  cajaId: identificador,
  cobros: z.array(cobro).min(1).max(MAXIMO_DE_COBROS_POR_TICKET),
  ficha: z.union([z.literal("NUEVA"), identificador]).optional(),
});
const formaDeLaPregunta = z.strictObject({
  estadiaId: identificador,
  claveIdempotencia: identificador,
});

/** La caja sin abrir o en cierre dice qué hacer con sus textos ya aprobados; lo demás, como en Reservas. */
function traducirErrorDelCobro(error: unknown): unknown {
  if (error === "SIN_SESION_ABIERTA") return { codigo: "VENTAS_CAJA_CERRADA" };
  if (error === "CAJA_EN_CIERRE") return { codigo: "VENTAS_CAJA_EN_CIERRE" };
  // Otra persona cobró mientras tanto: lo que se quería cobrar ya no es lo que se debe.
  if (error === "COBRO_SUPERA_EL_SALDO") return { codigo: "VENTAS_DEUDA_CAMBIO" };
  // Las fichas parecidas cambiaron desde que se miró la hoja (o apareció un cliente): se vuelve a mirar y se elige.
  if (error === "HAY_FICHAS_PARECIDAS" || error === "FICHA_ELEGIDA_NO_DISPONIBLE") {
    return { codigo: "FISCAL_VERSION_DESACTUALIZADA" };
  }
  // Apagado para esta empresa: el genérico, como cualquier función que el plan no trae.
  if (
    typeof error === "object" &&
    error !== null &&
    "codigo" in error &&
    error.codigo === "FUNCION_NO_INCLUIDA"
  ) {
    return { codigo: "CATALOGO_ACCION_NO_PERMITIDA" };
  }
  return traducirErrorDeReservas(error);
}

async function correr<E extends Readonly<{ estadiaId: string }>, S, D>(
  d: DependenciasDeCobroDeLaEstadiaWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  pedido: Resultado<E, unknown>,
  hacer: (entrada: E) => Promise<Resultado<S, unknown>>,
  presentar: (salida: S) => D,
): Promise<Respuesta<D>> {
  if (sucursalId === "" || !pedido.ok) return respuestaGenericaDeReservas();
  try {
    const suya = await esEstadiaDeLaSucursal(d, contexto, sucursalId, pedido.valor.estadiaId);
    if (suya.ok && !suya.valor) return respuestaGenericaDeReservas();
    const hecho = suya.ok ? await hacer(pedido.valor) : suya;
    return aRespuesta(
      hecho.ok
        ? ok(hecho.valor)
        : errDelRechazo(d.respuesta, "reservas", hecho.error, traducirErrorDelCobro),
      d.respuesta,
      presentar,
    );
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

export type CobroRegistradoParaLaPantalla = Readonly<{ yaEstaba: boolean }>;

/** Cobrar: repetir con la misma clave devuelve lo hecho (`yaEstaba`), sin cobrar de nuevo. */
export function registrarElCobroDeLaEstadia(
  d: DependenciasDeCobroDeLaEstadiaWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<CobroRegistradoParaLaPantalla>> {
  return correr(
    d,
    contexto,
    sucursalId,
    leer(formaDelCobro, crudo),
    (e) =>
      d.cobro().registrarCobroDeEstadia(contexto, {
        id: e.claveIdempotencia,
        estadiaId: e.estadiaId,
        cajaId: e.cajaId,
        ficha: e.ficha,
        cobros: e.cobros.map((c) => ({
          medioDePagoId: c.medioDePagoId,
          cuentaDeCobroId: c.cuentaDeCobroId,
          importe: c.importe,
          ...(c.datos === undefined ? {} : { datos: sinAusentes(c.datos) }),
        })),
      }),
    (s) => ({ yaEstaba: s.yaEstaba }),
  );
}

/** «¿Entró el cobro de este intento?»: solo pregunta. */
export function preguntarPorElCobro(
  d: DependenciasDeCobroDeLaEstadiaWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ entro: boolean }>>> {
  return correr(
    d,
    contexto,
    sucursalId,
    leer(formaDeLaPregunta, crudo),
    (e) =>
      d.consultas().cobroDeLaClave(contexto, {
        estadiaId: e.estadiaId,
        clave: e.claveIdempotencia,
      }),
    (s) => ({ entro: s.entro }),
  );
}
