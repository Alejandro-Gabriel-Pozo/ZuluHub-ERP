import { exigirSucursal } from "../../../capacidades/permisos/alcance";
import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import { exigirAcciones } from "../../../capacidades/permisos/exigir";
import { accionesDeCaso, type DeclaracionDeCaso } from "../../../capacidades/permisos/declaracion";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { comprobarQueOpera } from "../../../contexto/estados";
import {
  sucursalId as aSucursalId,
  type PersonaId,
} from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { Dato } from "../../../puertos/sin-secretos";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { cargarEstadosDeLaEmpresa } from "../../empresas/publico";
import type { Abono } from "../persistencia/repositorio-de-abonos";
import type { TxDeAbonos } from "./contrato";
import type { ErrorDeAbonos } from "./errores";

export type R<S> = Resultado<S, ErrorDeAbonos | ErrorDePersistencia>;

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const esId = (valor: unknown): valor is string =>
  typeof valor === "string" && ES_UUID.test(valor);

/** Lo previo común: el guard, que la empresa opere y la persona del contexto (sin persona no hay quién deje constancia). */
export async function prepararCaso(
  tx: TxDeAbonos,
  contexto: ContextoOperativo,
  reglas: ReglasDeEmpresa,
  declaracion: Extract<DeclaracionDeCaso, { accion: unknown }>,
): Promise<R<Readonly<{ persona: PersonaId }>>> {
  const permiso = await exigirAcciones(reglas, accionesDeCaso(declaracion), () =>
    tx.autorizacion.delActor(contexto),
  );
  if (!permiso.ok) return permiso;
  const opera = comprobarQueOpera(
    contexto.empresaId,
    await cargarEstadosDeLaEmpresa(tx, contexto.empresaId),
  );
  if (!opera.ok) return opera;
  if (contexto.personaId === null) return err("SIN_PERMISO");
  return ok({ persona: contexto.personaId });
}

/** La sucursal tiene que estar en el alcance de quien actúa. */
export async function exigirLaSucursal(
  tx: TxDeAbonos,
  contexto: ContextoOperativo,
  sucursalId: string,
): Promise<Resultado<null, "SUCURSAL_FUERA_DE_ALCANCE">> {
  const alcance = await tx.autorizacion.sucursalesDelActor(contexto);
  return exigirSucursal(alcance, aSucursalId(sucursalId));
}

/** La constancia del cambio, en la misma transacción. */
export async function dejarConstancia(
  tx: TxDeAbonos,
  contexto: ContextoOperativo,
  persona: PersonaId,
  accion: string,
  abono: Abono,
  antes: Readonly<Record<string, Dato>> | null,
): Promise<void> {
  await tx.auditoria.registrar({
    empresaId: contexto.empresaId,
    actorPersonaId: persona,
    accion,
    entidad: "abono",
    entidadId: abono.id,
    antes,
    despues: {
      sucursalId: abono.sucursalId,
      parteId: abono.parteId,
      productoId: abono.productoId,
      desdeMes: abono.desdeMes,
      hastaMes: abono.hastaMes,
    },
  });
}
