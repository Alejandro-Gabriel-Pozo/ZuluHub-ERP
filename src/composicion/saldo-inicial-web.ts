import { z } from "zod";
import { errorDeCodigo, type Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import { LARGO_MAXIMO_DE_LA_EXPLICACION } from "../modulos/cierre/publico";
import { importeATexto, importeDesdeTexto } from "../primitivas/dinero/importe";
import { ARS } from "../primitivas/dinero/moneda";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import { instanteIsoEnArgentina } from "../primitivas/tiempo/instante-en-argentina";
import { aRespuesta, aRespuestaDeExcepcion, type DependenciasDeRespuesta } from "./a-respuesta";
import { traducirErrorDeCobrar } from "./errores-de-cobrar";
import type { crearSaldoInicial } from "./saldo-inicial";

/**
 * La web del saldo inicial (0277): leer la pantalla, cargar y anular. Del navegador vienen solo el id del cliente, la clave, el importe (texto decimal; la moneda la pone el servidor) y el motivo; la
 * sucursal la resuelve el servidor. Permisos y reglas los exige cada caso de uso. Errores: el genérico.
 */
export type DependenciasDeSaldoInicialWeb = Readonly<{
  casos: () => ReturnType<typeof crearSaldoInicial>;
  respuesta: DependenciasDeRespuesta;
}>;

const GENERICO = errorDeCodigo("CAJA_ACCION_NO_PERMITIDA");

const texto = z.string();
const formaDeCargar = z.object({ claveIdempotencia: texto, clienteId: texto, monto: texto });
const formaDeAnular = z.object({
  claveIdempotencia: texto,
  clienteId: texto,
  saldoInicialId: texto,
  motivo: texto,
});

async function conTraduccion<T>(
  d: DependenciasDeSaldoInicialWeb,
  trabajo: () => Promise<Resultado<T, unknown>>,
): Promise<Respuesta<T>> {
  try {
    const r = await trabajo();
    return aRespuesta(r.ok ? r : err(traducirErrorDeCobrar(r.error)), d.respuesta, (x) => x);
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

export type HojaDelSaldoInicialParaLaPantalla = Readonly<{
  clienteId: string;
  nombre: string;
  largoDelMotivo: number;
  vigente: Readonly<{ id: string; importe: string; fecha: string; conCobros: boolean }> | null;
}>;

export function hojaDelSaldoInicialWeb(
  d: DependenciasDeSaldoInicialWeb,
  contexto: ContextoOperativo,
  clienteId: string,
): Promise<Respuesta<HojaDelSaldoInicialParaLaPantalla>> {
  return conTraduccion(d, async () => {
    const r = await d.casos().hojaDelSaldoInicial(contexto, { clienteId });
    if (!r.ok) return r;
    // Sin cuenta habilitada no hay dónde cargarlo: se dice de entrada, no con un formulario que siempre rechaza.
    if (!r.valor.conCuenta) return err("CLIENTE_SIN_CUENTA_HABILITADA");
    const v = r.valor.vigente;
    return ok({
      clienteId,
      nombre: r.valor.nombre ?? "",
      largoDelMotivo: LARGO_MAXIMO_DE_LA_EXPLICACION,
      vigente:
        v === null
          ? null
          : {
              id: v.id,
              importe: importeATexto(v.importe),
              fecha: instanteIsoEnArgentina(v.cargadoEn).slice(0, 10),
              conCobros: v.conCobros,
            },
    });
  });
}

export function cargarElSaldoInicial(
  d: DependenciasDeSaldoInicialWeb,
  contexto: ContextoOperativo,
  sucursalDeTrabajo: string,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ yaExistia: boolean }>>> {
  const e = formaDeCargar.safeParse(crudo);
  if (!e.success) return Promise.resolve({ ok: false, error: GENERICO });
  return conTraduccion(d, async () => {
    let importe;
    try {
      importe = importeDesdeTexto(ARS, e.data.monto);
    } catch {
      return err("DATOS_INVALIDOS");
    }
    return d.casos().cargarSaldoInicial(contexto, {
      claveDeIdempotencia: e.data.claveIdempotencia,
      clienteId: e.data.clienteId,
      sucursalId: sucursalDeTrabajo,
      importe,
    });
  });
}

export function anularElSaldoInicial(
  d: DependenciasDeSaldoInicialWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ yaExistia: boolean }>>> {
  const e = formaDeAnular.safeParse(crudo);
  if (!e.success) return Promise.resolve({ ok: false, error: GENERICO });
  return conTraduccion(d, () =>
    d.casos().anularSaldoInicial(contexto, {
      claveDeIdempotencia: e.data.claveIdempotencia,
      clienteId: e.data.clienteId,
      saldoInicialId: e.data.saldoInicialId,
      motivo: e.data.motivo,
    }),
  );
}
