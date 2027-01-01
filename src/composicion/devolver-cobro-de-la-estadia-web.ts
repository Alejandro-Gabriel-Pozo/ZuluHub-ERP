import { z } from "zod";
import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { MedioParaCorregir } from "../capacidades/experiencia/vista-del-cierre";
import type { ContextoOperativo } from "../contexto/contexto";
import { ARS } from "../primitivas/dinero/moneda";
import { ok } from "../primitivas/resultado/resultado";
import { aRespuesta, aRespuestaDeExcepcion, errDelRechazo } from "./a-respuesta";
import { presentarLasCajas, type CajasParaCobrarParaLaPantalla } from "./cobrar-web";
import type { crearDevolucionDeCobroDeReservas } from "./devolucion-de-cobro-de-reservas";
import { identificador, leer, texto } from "./entradas-de-facturacion-lectura";
import { montoDeLaPantalla } from "./entradas-de-devolver";
import { confirmacionDeEfectivoNegativo, traducirErrorDeCaja } from "./errores-de-caja";
import { respuestaGenericaDeReservas, traducirErrorDeReservas } from "./errores-de-reservas";
import { mediosParaElegir } from "./lectura-del-cierre";
import { conError, type DependenciasDeReservasWeb } from "./reservas-web-listas";
import { esEstadiaDeLaSucursal } from "./reservas-web-pertenencia";
import type { Web } from "./web";

/**
 * «Devolver» una seña desde la cuenta de la estadía: lo que la hoja ofrece (cajas y medios de la sucursal) y la devolución. La SUCURSAL la pone el servidor; del navegador vienen la estadía, el cobro,
 * la clave del intento, la caja, el medio, la cuenta, el importe y el motivo. Permisos, tope, caja abierta y estado del cobro los decide el servidor.
 * Previene: devolver la seña de una estadía de otra sucursal y devolver dos veces por un doble toque.
 */
export type DependenciasDeDevolverElCobroWeb = DependenciasDeReservasWeb &
  Readonly<{
    devolucion: () => ReturnType<typeof crearDevolucionDeCobroDeReservas>;
    cajas: () => Pick<ReturnType<Web["consultasDeVentas"]>, "estadoDeCajasParaCobrar">;
    medios: () => Pick<
      ReturnType<Web["consultasDeCaja"]>,
      "listarMediosDePago" | "listarCuentasDeCobro"
    >;
  }>;

export type HojaDeDevolverLaSena = Readonly<{
  cajas: CajasParaCobrarParaLaPantalla["cajas"];
  jornadaActual: CajasParaCobrarParaLaPantalla["jornadaActual"];
  /** Cualquier medio activo de la empresa, con las cuentas de la sucursal que admite (DEC-CAJ-122). */
  medios: readonly MedioParaCorregir[];
}>;

/** Es una LECTURA: no escribe ni audita. */
export async function verLaDevolucionDeSena(
  d: DependenciasDeDevolverElCobroWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
): Promise<Respuesta<HojaDeDevolverLaSena>> {
  if (sucursalId === "") return respuestaGenericaDeReservas();
  try {
    const estado = await d.cajas().estadoDeCajasParaCobrar(contexto, { sucursalId });
    if (!estado.ok) return conError(estado.error, d);
    const medios = await mediosParaElegir(d.medios(), contexto, sucursalId);
    if (!medios.ok) return conError(medios.error, d);
    const cajas = presentarLasCajas(estado.valor);
    return {
      ok: true,
      dato: { cajas: cajas.cajas, jornadaActual: cajas.jornadaActual, medios: medios.valor },
    };
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

/** La forma de la hoja «Devolver» de Caja, que se reusa: `ingresoId` es acá el id del cobro. */
const forma = z.strictObject({
  estadiaId: identificador,
  claveDeIdempotencia: identificador,
  ingresoId: identificador,
  cajaId: identificador,
  medioDePagoId: identificador,
  cuentaDeCobroId: identificador.nullable(),
  importe: montoDeLaPantalla,
  motivo: texto,
  confirmaEfectivoNegativo: z.boolean().optional(),
});

const SIN_TURNO: ReadonlySet<unknown> = new Set(["CAJA_EN_CIERRE", "SIN_SESION_ABIERTA"]);

/** Los rechazos de la Caja (caja cerrada, sin efectivo, el aviso de caja en negativo) con los textos que ya usa Caja; los del cobro, por Reservas. */
const traducirErrorDeDevolver = (error: unknown): unknown => {
  // La caja entró en cierre o perdió el turno con la hoja abierta: es un «no» definitivo (como en «Anular»), no un resultado sin saber.
  if (
    typeof error === "object" &&
    error !== null &&
    SIN_TURNO.has((error as { codigo?: unknown }).codigo)
  ) {
    return { codigo: "CAJA_ACCION_NO_PERMITIDA" };
  }
  const deCaja = traducirErrorDeCaja(error);
  return deCaja === error ? traducirErrorDeReservas(error) : deCaja;
};

export async function devolverElCobroDeLaEstadia(
  d: DependenciasDeDevolverElCobroWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ yaEstaba: boolean }>>> {
  const pedido = leer(forma, crudo);
  if (sucursalId === "" || !pedido.ok) return respuestaGenericaDeReservas();
  const e = pedido.valor;
  try {
    const suya = await esEstadiaDeLaSucursal(d, contexto, sucursalId, e.estadiaId);
    if (suya.ok && !suya.valor) return respuestaGenericaDeReservas();
    const hecho = suya.ok
      ? await d.devolucion().devolverCobroDeEstadia(contexto, {
          id: e.claveDeIdempotencia,
          estadiaId: e.estadiaId,
          cobroId: e.ingresoId,
          cajaId: e.cajaId,
          medioDePagoId: e.medioDePagoId,
          cuentaDeCobroId: e.cuentaDeCobroId,
          importe: { moneda: ARS, monto: e.importe },
          motivo: e.motivo,
          ...confirmacionDeEfectivoNegativo(e.confirmaEfectivoNegativo),
        })
      : suya;
    return aRespuesta(
      hecho.ok
        ? ok(hecho.valor)
        : errDelRechazo(d.respuesta, "reservas", hecho.error, traducirErrorDeDevolver),
      d.respuesta,
      (s) => ({ yaEstaba: s.yaEstaba }),
    );
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}
