import { exigirSucursal } from "../capacidades/permisos/alcance";
import type { ReglasDeEmpresa } from "../capacidades/permisos/empresa";
import { exigirAccion } from "../capacidades/permisos/exigir";
import type { ContextoOperativo } from "../contexto/contexto";
import { comprobarQueOpera } from "../contexto/estados";
import { cargarEstadosDeLaEmpresa } from "../modulos/empresas/publico";
import {
  estadiasPendientesDeFacturarEnTx,
  type EstadiasPendientes,
} from "../modulos/reservas/publico";
import { sucursalId as aSucursalId } from "../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import { fechaCivilDesdeTexto } from "../primitivas/tiempo/fecha-civil";
import { hoyEnArgentina } from "../primitivas/tiempo/fecha-civil-hasta-hoy";
import type { Transacciones } from "../puertos/transacciones";
import type { TxDeApp } from "./conexiones";

/**
 * Las estadías y señas pendientes de UNA sucursal. Pide lo mismo que facturarlas («Emitir comprobantes» y la sucursal en el alcance), como la vista previa: el permiso es de Facturación y los datos de
 * Reservas, y la composición es el único lugar donde se juntan. No escribe.
 */
export type DependenciasDeEstadiasPendientes = Readonly<{
  transacciones: Transacciones<TxDeApp>;
  reglas: ReglasDeEmpresa;
}>;

export type EntradaDeEstadiasPendientes = Readonly<{
  sucursalId: string;
  despuesDe?: Readonly<{ entrada: string; estadiaId: string }> | undefined;
  limite?: number | undefined;
}>;

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const POR_DEFECTO = 25;
const MAXIMO = 50;

export async function listarEstadiasPendientes(
  dependencias: DependenciasDeEstadiasPendientes,
  contexto: ContextoOperativo,
  entrada: EntradaDeEstadiasPendientes,
): Promise<Resultado<EstadiasPendientes, unknown>> {
  const { sucursalId, despuesDe } = entrada;
  const limite = entrada.limite ?? POR_DEFECTO;
  if (!Number.isInteger(limite) || limite < 1 || limite > MAXIMO) return err("LIMITE_INVALIDO");
  if (
    !ES_UUID.test(sucursalId) ||
    (despuesDe !== undefined &&
      (!ES_UUID.test(despuesDe.estadiaId) || !fechaCivilDesdeTexto(despuesDe.entrada).ok))
  ) {
    return err("IDENTIFICADOR_INVALIDO");
  }
  const hoy = hoyEnArgentina(contexto.ahora);
  if (!hoy.ok) return err("FECHA_INVALIDA");
  return dependencias.transacciones.ejecutar(
    { contexto, soloLectura: true },
    async (tx): Promise<Resultado<EstadiasPendientes, unknown>> => {
      const permiso = await exigirAccion(dependencias.reglas, "comprobantes.emitir", () =>
        tx.autorizacion.delActor(contexto),
      );
      if (!permiso.ok) return permiso;
      const opera = comprobarQueOpera(
        contexto.empresaId,
        await cargarEstadosDeLaEmpresa(tx, contexto.empresaId),
      );
      if (!opera.ok) return opera;
      const alcance = exigirSucursal(
        await tx.autorizacion.sucursalesDelActor(contexto),
        aSucursalId(sucursalId),
      );
      if (!alcance.ok) return alcance;
      return ok(
        await estadiasPendientesDeFacturarEnTx(tx, contexto, {
          sucursalId,
          hoy: hoy.valor,
          despuesDe: despuesDe ?? null,
          limite,
        }),
      );
    },
  );
}
