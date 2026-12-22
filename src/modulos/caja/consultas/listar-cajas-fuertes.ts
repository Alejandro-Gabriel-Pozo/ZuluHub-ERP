import type { ContextoOperativo } from "../../../contexto/contexto";
import { importeAJson, type ImporteJson } from "../../../primitivas/dinero/importe";
import { ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import {
  alcanceParaMirar,
  exigirPermisoDeConsulta,
  sucursalElegida,
  type ErrorDeConsulta,
} from "./comun";
import type { DependenciasDeConsultasDeCaja } from "./contrato";
import { DECLARACIONES_DE_CONSULTAS } from "./declaraciones";

export type EntradaDeListarCajasFuertes = Readonly<{ sucursalId: string }>;

export type CajaFuerteDeLista = Readonly<{
  id: string;
  sucursalId: string;
  nombre: string;
  saldo: ImporteJson;
  /** `false`: falta el saldo inicial. */
  arrancada: boolean;
}>;

export type CajasFuertesDeLaSucursal = Readonly<{ cajasFuertes: readonly CajaFuerteDeLista[] }>;

export type ErrorAlListarCajasFuertes = ErrorDeConsulta | ErrorDePersistencia;

/** Las cajas fuertes de una sucursal con su saldo (E1a). Pide `caja_fuerte.ver` y que la sucursal sea del alcance de quien mira. Solo lectura, ordenadas por nombre. */
export function armarListarCajasFuertes({ transacciones, reglas }: DependenciasDeConsultasDeCaja) {
  return async function listarCajasFuertes(
    contexto: ContextoOperativo,
    entrada: EntradaDeListarCajasFuertes,
  ): Promise<Resultado<CajasFuertesDeLaSucursal, ErrorAlListarCajasFuertes>> {
    return transacciones.ejecutar(
      { contexto, aislamiento: "read committed", soloLectura: true },
      async (tx): Promise<Resultado<CajasFuertesDeLaSucursal, ErrorDeConsulta>> => {
        const permiso = await exigirPermisoDeConsulta(
          tx,
          contexto,
          reglas,
          DECLARACIONES_DE_CONSULTAS.listarCajasFuertes.accion,
        );
        if (!permiso.ok) return permiso;
        const sucursal = sucursalElegida(await alcanceParaMirar(tx, contexto), entrada.sucursalId);
        if (!sucursal.ok) return sucursal;
        const fuertes = await tx.cajasFuertes.listarDeLaSucursal(
          contexto.empresaId,
          sucursal.valor,
        );
        return ok({
          cajasFuertes: fuertes.map((f) => ({
            id: f.id,
            sucursalId: f.sucursalId,
            nombre: f.nombre,
            saldo: importeAJson(f.saldo),
            arrancada: f.arrancada,
          })),
        });
      },
    );
  };
}
