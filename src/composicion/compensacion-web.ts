import { errorDeCodigo, type Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { HojaDeLaCompensacion } from "../modulos/cuenta_corriente/publico";
import { ARS } from "../primitivas/dinero/moneda";
import { ok, err, type Resultado } from "../primitivas/resultado/resultado";
import { aRespuesta, aRespuestaDeExcepcion, type DependenciasDeRespuesta } from "./a-respuesta";
import type { crearCompensacion, crearConsultasDeLaCompensacion } from "./compensacion";
import {
  entradaDeAnularCompensacion,
  entradaDeCompensar,
  entradaDeLaHojaDeCompensacion,
} from "./entradas-de-compensacion";
import { traducirErrorDeCobrar } from "./errores-de-cobrar";

/**
 * Las acciones de la web de «Compensar cuentas» (D; DEC-CCL-023): la hoja (las facturas abiertas de los dos lados con su número y las compensaciones hechas), compensar y anular una compensación. La
 * acción del servidor resuelve el CONTEXTO; del navegador vienen solo ids, la clave del pedido, los importes en texto decimal (la moneda la pone el servidor) y el motivo. Lo que el navegador NO decide:
 *  - que los dos lados sumen lo mismo ni que cada importe entre en lo pendiente de su factura: lo validan SIEMPRE `compensarCuentas` y el libro (la pantalla solo apaga el botón por comodidad);
 *  - de quién son las facturas ni si la persona puede compensar: lo valida el caso de uso (permiso, alcance de sucursal, empresa).
 * Idempotencia: la clave la genera la pantalla al abrir el formulario y la repite en cada reintento. Errores: el genérico (`errores-de-cobrar.ts`).
 * Chequeo: `test/integracion/compensacion-web.test.ts`.
 */
export type DependenciasDeCompensacionWeb = Readonly<{
  casos: () => Pick<
    ReturnType<typeof crearCompensacion>,
    "compensarCuentas" | "anularCompensacion"
  >;
  consultas: () => ReturnType<typeof crearConsultasDeLaCompensacion>;
  respuesta: DependenciasDeRespuesta;
}>;

const GENERICO = errorDeCodigo("CAJA_ACCION_NO_PERMITIDA");

async function conTraduccion<T>(
  d: DependenciasDeCompensacionWeb,
  trabajo: () => Promise<Resultado<T, unknown>>,
): Promise<Respuesta<T>> {
  try {
    const r = await trabajo();
    return aRespuesta(r.ok ? r : err(traducirErrorDeCobrar(r.error)), d.respuesta, (x) => x);
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

/** La hoja de «Compensar cuentas» de una parte con cuenta. Es una LECTURA. Una parte ajena, inexistente o mal escrita es el genérico. */
export async function hojaDeLaCompensacion(
  d: DependenciasDeCompensacionWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<HojaDeLaCompensacion>> {
  const entrada = entradaDeLaHojaDeCompensacion(crudo);
  if (!entrada.ok) return { ok: false, error: GENERICO };
  const parteId = entrada.valor.parteId;
  return conTraduccion(d, () => d.consultas().hojaDeLaCompensacion(contexto, { parteId }));
}

/** Compensa las dos cuentas de la parte por el importe y las facturas elegidas. Repetir con la misma clave devuelve lo hecho. */
export async function compensarLasCuentas(
  d: DependenciasDeCompensacionWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ yaExistia: boolean }>>> {
  const entrada = entradaDeCompensar(crudo);
  if (!entrada.ok) return { ok: false, error: GENERICO };
  const e = entrada.valor;
  const pesos = (monto: string) => ({ moneda: ARS, monto });
  return conTraduccion(d, async () => {
    const r = await d.casos().compensarCuentas(contexto, {
      claveDeIdempotencia: e.claveIdempotencia,
      parteId: e.parteId,
      importe: pesos(e.monto),
      referencia: e.referencia,
      aCobrar: e.aCobrar.map((l) => ({ cargoId: l.cargoId, importe: pesos(l.monto) })),
      aPagar: e.aPagar.map((l) => ({ cargoId: l.cargoId, importe: pesos(l.monto) })),
    });
    return r.ok ? ok({ yaExistia: r.valor.yaExistia }) : r;
  });
}

/** Anula una compensación de la parte: las facturas de los dos lados vuelven a quedar abiertas por lo compensado. */
export async function anularLaCompensacion(
  d: DependenciasDeCompensacionWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ yaExistia: boolean }>>> {
  const entrada = entradaDeAnularCompensacion(crudo);
  if (!entrada.ok) return { ok: false, error: GENERICO };
  const e = entrada.valor;
  return conTraduccion(d, async () => {
    // La compensación tiene que ser de ESTA parte (y de esta empresa, por la base): si no, es el genérico, sin decir si existe.
    const hoja = await d.consultas().hojaDeLaCompensacion(contexto, { parteId: e.parteId });
    if (!hoja.ok) return hoja;
    if (!hoja.valor.compensaciones.some((c) => c.compensacionId === e.compensacionId)) {
      return err("COMPENSACION_NO_ENCONTRADA");
    }
    const r = await d.casos().anularCompensacion(contexto, {
      claveDeIdempotencia: e.claveIdempotencia,
      compensacionId: e.compensacionId,
      motivo: e.motivo,
    });
    return r.ok ? ok({ yaExistia: r.valor.yaExistia }) : r;
  });
}
