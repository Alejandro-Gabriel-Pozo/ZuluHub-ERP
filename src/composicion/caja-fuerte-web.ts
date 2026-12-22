import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { ImporteJson } from "../primitivas/dinero/importe";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import {
  entradaDeAnulacionDeTraspaso,
  entradaDeCajaFuerteNueva,
  entradaDeConteo,
  entradaDeSaldoInicial,
  entradaDeTraspasoDeCajaFuerte,
} from "./entradas-de-caja-fuerte";
import { accionDeCaja } from "./errores-de-caja";
import type { Web } from "./web";

/**
 * Pantalla «Caja fuerte» (E1b-1): leer las de la sucursal, crear una, ponerle el saldo inicial y traspasar con la caja. La sucursal la fija el SERVIDOR (llega como argumento, nunca del pedido);
 * el permiso, la sesión abierta, el piso de cero de los dos lados y la repetición los decide el caso de uso dentro de su transacción. Repetir el saldo inicial o un traspaso con la misma clave
 * devuelve lo hecho (`yaExistia`); crear una con un nombre que ya existe en la sucursal no escribe nada.
 */
export type DependenciasDeCajaFuerteWeb = Readonly<{
  casosDeUso: () => Pick<
    ReturnType<Web["casosDeUsoDeCaja"]>,
    | "crearCajaFuerte"
    | "arrancarCajaFuerte"
    | "traspasarCajaFuerte"
    | "contarCajaFuerte"
    | "anularTraspasoDeCajaFuerte"
  >;
  consultas: () => Pick<
    ReturnType<Web["consultasDeCaja"]>,
    "listarCajasFuertes" | "historialDeCajaFuerte"
  >;
  /** Quién es cada persona (para mostrar el correo de quien hizo cada movimiento). */
  identidad: () => Pick<ReturnType<Web["consultasDeIdentidad"]>, "personasParaMostrar">;
  respuesta: DependenciasDeRespuesta;
}>;

export type CajaFuerteParaLaPantalla = Readonly<{
  id: string;
  nombre: string;
  saldo: ImporteJson;
  arrancada: boolean;
}>;

export function cargarLasCajasFuertes(
  d: DependenciasDeCajaFuerteWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
): Promise<Respuesta<readonly CajaFuerteParaLaPantalla[]>> {
  return accionDeCaja(
    d.respuesta,
    null,
    () => ({ ok: true as const, valor: sucursalId }),
    (sucursal) => d.consultas().listarCajasFuertes(contexto, { sucursalId: sucursal }),
    (salida) =>
      salida.cajasFuertes.map((f) => ({
        id: f.id,
        nombre: f.nombre,
        saldo: f.saldo,
        arrancada: f.arrancada,
      })),
  );
}

export function crearLaCajaFuerte(
  d: DependenciasDeCajaFuerteWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ cajaFuerteId: string; yaExistia: boolean }>>> {
  return accionDeCaja(
    d.respuesta,
    crudo,
    entradaDeCajaFuerteNueva,
    (entrada) => d.casosDeUso().crearCajaFuerte(contexto, { ...entrada, sucursalId }),
    (salida) => ({ cajaFuerteId: salida.cajaFuerteId, yaExistia: salida.yaExistia }),
  );
}

export function ponerElSaldoInicial(
  d: DependenciasDeCajaFuerteWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ movimientoId: string; yaExistia: boolean }>>> {
  return accionDeCaja(
    d.respuesta,
    crudo,
    entradaDeSaldoInicial,
    (entrada) => d.casosDeUso().arrancarCajaFuerte(contexto, entrada),
    (salida) => ({ movimientoId: salida.movimientoId, yaExistia: salida.yaExistia }),
  );
}

export function traspasarConLaCajaFuerte(
  d: DependenciasDeCajaFuerteWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ movimientoId: string; yaExistia: boolean }>>> {
  return accionDeCaja(
    d.respuesta,
    crudo,
    entradaDeTraspasoDeCajaFuerte,
    (entrada) => d.casosDeUso().traspasarCajaFuerte(contexto, entrada),
    (salida) => ({ movimientoId: salida.movimientoId, yaExistia: salida.yaExistia }),
  );
}

export function contarLaCajaFuerte(
  d: DependenciasDeCajaFuerteWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ diferencia: string; yaExistia: boolean }>>> {
  return accionDeCaja(
    d.respuesta,
    crudo,
    entradaDeConteo,
    (entrada) => d.casosDeUso().contarCajaFuerte(contexto, entrada),
    (salida) => ({ diferencia: salida.diferencia, yaExistia: salida.yaExistia }),
  );
}

export function anularElTraspasoDeLaCajaFuerte(
  d: DependenciasDeCajaFuerteWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ yaExistia: boolean }>>> {
  return accionDeCaja(
    d.respuesta,
    crudo,
    entradaDeAnulacionDeTraspaso,
    (entrada) => d.casosDeUso().anularTraspasoDeCajaFuerte(contexto, entrada),
    (salida) => ({ yaExistia: salida.yaExistia }),
  );
}

export type HistorialParaLaPantalla = Readonly<{
  nombre: string;
  filas: readonly Readonly<{
    id: string;
    clase: string;
    importe: string;
    saldo: string;
    contado: string | null;
    motivo: string | null;
    registradoEn: string;
    /** El correo de quien lo hizo; `null` si no se puede mostrar. */
    quien: string | null;
    anulado: boolean;
    anulable: boolean;
  }>[];
  siguiente: Readonly<{ registradoEn: string; id: string }> | null;
}>;

/** El historial de una caja fuerte con el correo de cada persona. Del pedido solo vienen la fuerte y desde dónde seguir: el alcance y el permiso los decide la consulta. */
export async function cargarElHistorialDeCajaFuerte(
  d: DependenciasDeCajaFuerteWeb,
  contexto: ContextoOperativo,
  cajaFuerteId: string,
  antesDe: Readonly<{ registradoEn: string; id: string }> | null,
): Promise<Respuesta<HistorialParaLaPantalla>> {
  const historial = await accionDeCaja(
    d.respuesta,
    null,
    () => ({ ok: true as const, valor: { cajaFuerteId, antesDe } }),
    (entrada) => d.consultas().historialDeCajaFuerte(contexto, entrada),
    (salida) => salida,
  );
  if (!historial.ok) return historial;
  const ids = [...new Set(historial.dato.filas.map((f) => f.registradoPor))];
  const personas = await d.identidad().personasParaMostrar(contexto, { ids });
  const correos = new Map<string, string>();
  if (personas.ok) for (const [id, correo] of personas.valor) correos.set(String(id), correo);
  return {
    ok: true,
    dato: {
      nombre: historial.dato.nombre,
      filas: historial.dato.filas.map((f) => ({
        id: f.id,
        clase: f.clase,
        importe: f.importe.monto,
        saldo: f.saldo.monto,
        contado: f.contado === null ? null : f.contado.monto,
        motivo: f.motivo,
        registradoEn: f.registradoEn,
        quien: correos.get(f.registradoPor) ?? null,
        anulado: f.anulado,
        anulable: f.anulable,
      })),
      siguiente: historial.dato.siguiente,
    },
  };
}
