import { exigirSucursal, type AlcanceDeSucursales } from "../../../capacidades/permisos/alcance";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { comprobarQueOpera } from "../../../contexto/estados";
import { esUuidCanonico, sucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { cargarEstadosDeLaEmpresa } from "../../empresas/publico";
import type { InformeDeCortesias } from "../persistencia/lecturas-de-cortesias";
import type { DependenciasDeConsultasDeVentas, TxDeConsultasDeVentas } from "./contrato";
import { periodoDelInforme } from "./periodo-del-informe";

export type EntradaDeInformeDeCortesias = Readonly<{
  sucursalId: string;
  desde: string;
  hasta: string;
}>;

/**
 * El reporte de cortesías por usuario y día (dueño, 17/12 y 29/12/2026, DEC-VEN-182 y 192). Exige `informe_de_cortesias.ver` (de fábrica gerente y administrador) y solo la sucursal pedida, que tiene que
 * estar en el alcance de quien pide (sin sucursal nunca se asumen todas). Solo lee.
 */
export async function informeDeCortesias(
  tx: TxDeConsultasDeVentas,
  contexto: ContextoOperativo,
  dependencias: DependenciasDeConsultasDeVentas,
  entrada: EntradaDeInformeDeCortesias,
) {
  const permiso = await exigirAccion(dependencias.reglas, "informe_de_cortesias.ver", () =>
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
  const periodo = periodoDelInforme(entrada);
  if (!periodo.ok) return periodo;
  const informe = await tx.lecturasDeVentas.informeDeCortesias(
    contexto.empresaId,
    sucursal,
    periodo.valor.desde,
    periodo.valor.hasta,
  );
  return informe === null ? err("DEMASIADAS_CORTESIAS" as const) : ok(informe);
}

type ErrorDelInforme = Extract<
  Awaited<ReturnType<typeof informeDeCortesias>>,
  { ok: false }
>["error"];
type Respondido = Promise<Resultado<InformeDeCortesias, ErrorDelInforme | ErrorDePersistencia>>;

/** El reporte como lo llama la aplicación: en su transacción de solo lectura. */
export function consultaDeCortesias(dependencias: DependenciasDeConsultasDeVentas) {
  return (contexto: ContextoOperativo, entrada: EntradaDeInformeDeCortesias): Respondido =>
    dependencias.transacciones.ejecutar(
      { contexto, soloLectura: true },
      (tx): Promise<Resultado<InformeDeCortesias, ErrorDelInforme>> =>
        informeDeCortesias(tx, contexto, dependencias, entrada),
    );
}
