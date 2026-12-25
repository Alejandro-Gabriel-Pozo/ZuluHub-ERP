import { exigirSucursal, type AlcanceDeSucursales } from "../../../capacidades/permisos/alcance";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { comprobarQueOpera } from "../../../contexto/estados";
import { esUuidCanonico, sucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { fechaCivilDesdeTexto, sumarDiasCiviles } from "../../../primitivas/tiempo/fecha-civil";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { cargarEstadosDeLaEmpresa } from "../../empresas/publico";
import type { InformeDeAnulaciones } from "../persistencia/lecturas-de-anulaciones";
import type { DependenciasDeConsultasDeVentas, TxDeConsultasDeVentas } from "./contrato";

export type EntradaDeInformeDeAnulaciones = Readonly<{
  sucursalId: string;
  desde: string;
  hasta: string;
}>;

/** Lo que la persona puede corregir desde los filtros (DEC-PAN-122). */
export type ErrorDeFiltrosDelInforme =
  | "FECHA_DESDE_INVALIDA"
  | "FECHA_HASTA_INVALIDA"
  | "PERIODO_INVERTIDO"
  | "PERIODO_DEMASIADO_LARGO"
  | "DEMASIADAS_ANULACIONES";

/** El período más largo que se pide de una vez, en días (contando los dos extremos). */
export const DIAS_MAXIMOS_DEL_INFORME = 92;

/**
 * El informe de anulaciones (dueño, 25/12/2026). Permiso PROPIO (`informe_de_anulaciones.ver`: de fábrica gerente y administrador; el
 * operador no) y solo la sucursal pedida, que tiene que estar en el alcance de quien pide (sin sucursal nunca se asumen todas). Solo lee.
 */
export async function informeDeAnulaciones(
  tx: TxDeConsultasDeVentas,
  contexto: ContextoOperativo,
  dependencias: DependenciasDeConsultasDeVentas,
  entrada: EntradaDeInformeDeAnulaciones,
) {
  const permiso = await exigirAccion(dependencias.reglas, "informe_de_anulaciones.ver", () =>
    tx.autorizacion.delActor(contexto),
  );
  if (!permiso.ok) return permiso;
  const opera = comprobarQueOpera(
    contexto.empresaId,
    await cargarEstadosDeLaEmpresa(tx, contexto.empresaId),
  );
  if (!opera.ok) return opera;
  if (!esUuidCanonico(entrada.sucursalId)) return err("IDENTIFICADOR_INVALIDO" as const);
  const sucursal = sucursalId(entrada.sucursalId);
  const alcance: AlcanceDeSucursales = await tx.autorizacion.sucursalesDelActor(contexto);
  const enAlcance = exigirSucursal(alcance, sucursal);
  if (!enAlcance.ok) return enAlcance;
  // Cada error que la persona puede corregir sale con su nombre (DEC-PAN-122): la pantalla dice qué hacer.
  const desde = fechaCivilDesdeTexto(entrada.desde);
  if (!desde.ok) return err("FECHA_DESDE_INVALIDA" as const);
  const hasta = fechaCivilDesdeTexto(entrada.hasta);
  if (!hasta.ok) return err("FECHA_HASTA_INVALIDA" as const);
  if (hasta.valor < desde.valor) return err("PERIODO_INVERTIDO" as const);
  const tope = sumarDiasCiviles(desde.valor, DIAS_MAXIMOS_DEL_INFORME - 1);
  if (!tope.ok || hasta.valor > tope.valor) return err("PERIODO_DEMASIADO_LARGO" as const);
  const informe = await tx.lecturasDeVentas.informeDeAnulaciones(
    contexto.empresaId,
    sucursal,
    desde.valor,
    hasta.valor,
  );
  return informe === null ? err("DEMASIADAS_ANULACIONES" as const) : ok(informe);
}

type ErrorDelInforme = Extract<
  Awaited<ReturnType<typeof informeDeAnulaciones>>,
  { ok: false }
>["error"];
type Respondido = Promise<Resultado<InformeDeAnulaciones, ErrorDelInforme | ErrorDePersistencia>>;

/** El informe como lo llama la aplicación: en su transacción de solo lectura. */
export function consultaDeInformeDeAnulaciones(dependencias: DependenciasDeConsultasDeVentas) {
  return (contexto: ContextoOperativo, entrada: EntradaDeInformeDeAnulaciones): Respondido =>
    dependencias.transacciones.ejecutar(
      // Serializable (de solo lectura) y no «read committed»: el detalle y los dos totales son tres consultas y tienen que ver la misma foto.
      { contexto, aislamiento: "serializable", soloLectura: true },
      (tx): Promise<Resultado<InformeDeAnulaciones, ErrorDelInforme>> =>
        informeDeAnulaciones(tx, contexto, dependencias, entrada),
    );
}
