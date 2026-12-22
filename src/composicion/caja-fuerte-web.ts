import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { ImporteJson } from "../primitivas/dinero/importe";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import {
  entradaDeCajaFuerteNueva,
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
    "crearCajaFuerte" | "arrancarCajaFuerte" | "traspasarCajaFuerte"
  >;
  consultas: () => Pick<ReturnType<Web["consultasDeCaja"]>, "listarCajasFuertes">;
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
