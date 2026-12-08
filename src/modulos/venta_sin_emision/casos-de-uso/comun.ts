import type { ClaveAccion } from "../../../capacidades/modulos/catalogo";
import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { comprobarQueOpera, type EmpresaNoOpera } from "../../../contexto/estados";
import { exigirSucursal } from "../../../capacidades/permisos/alcance";
import {
  sucursalId as aSucursalId,
  type PersonaId,
} from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { Dato } from "../../../puertos/sin-secretos";
import { cargarEstadosDeLaEmpresa } from "../../empresas/publico";
import type { TxDeVentaSinEmision } from "./contrato";

export type ErrorPrevio = MotivoDeRechazo | EmpresaNoOpera;

/**
 * Lo previo común a todo caso de uso: el guard (la acción que declara el caso), que la empresa opere y la persona del contexto (sin persona no hay quién deje constancia:
 * `SIN_PERMISO`). Lo que sigue (la validación, la idempotencia y las reglas) lo hace cada caso.
 */
export async function prepararCaso(
  tx: TxDeVentaSinEmision,
  contexto: ContextoOperativo,
  reglas: ReglasDeEmpresa,
  accion: ClaveAccion,
): Promise<Resultado<Readonly<{ persona: PersonaId }>, ErrorPrevio>> {
  const permiso = await exigirAccion(reglas, accion, () => tx.autorizacion.delActor(contexto));
  if (!permiso.ok) return permiso;
  const opera = comprobarQueOpera(
    contexto.empresaId,
    await cargarEstadosDeLaEmpresa(tx, contexto.empresaId),
  );
  if (!opera.ok) return opera;
  if (contexto.personaId === null) return err("SIN_PERMISO");
  return ok({ persona: contexto.personaId });
}

/** La sucursal tiene que estar en el alcance de quien actúa (la regla única del alcance: `exigirSucursal`); un id que no es de sucursal cierra igual. */
export async function exigirLaSucursal(
  tx: TxDeVentaSinEmision,
  contexto: ContextoOperativo,
  sucursalId: string,
): Promise<Resultado<null, "SUCURSAL_FUERA_DE_ALCANCE">> {
  const alcance = await tx.autorizacion.sucursalesDelActor(contexto);
  return exigirSucursal(alcance, aSucursalId(sucursalId));
}

/** Los conceptos son de TODA la empresa: quien administra con el alcance acotado a algunas sucursales no los crea ni los desactiva (cierra, no supone). */
export async function exigirAlcanceTotal(
  tx: TxDeVentaSinEmision,
  contexto: ContextoOperativo,
): Promise<Resultado<null, "SUCURSAL_FUERA_DE_ALCANCE">> {
  return (await tx.autorizacion.sucursalesDelActor(contexto)) === "TODAS"
    ? ok(null)
    : err("SUCURSAL_FUERA_DE_ALCANCE");
}

type Constancia = Readonly<{
  accion: string;
  entidad: string;
  entidadId: string;
  antes?: Readonly<Record<string, Dato>>;
  despues?: Readonly<Record<string, Dato>>;
}>;

/** La constancia del cambio (quién, cuándo —lo fija la base— y de qué valor a cuál), en la misma transacción. Nunca lleva la clave. */
export async function dejarConstancia(
  tx: TxDeVentaSinEmision,
  contexto: ContextoOperativo,
  persona: PersonaId,
  constancia: Constancia,
): Promise<void> {
  await tx.auditoria.registrar({
    empresaId: contexto.empresaId,
    actorPersonaId: persona,
    ...constancia,
  });
}

/** Una clave de idempotencia válida: la misma forma que la base (`clave_idempotencia ~ '^[A-Za-z0-9_-]{16,128}$'`). */
export const FORMA_DE_LA_CLAVE = /^[A-Za-z0-9_-]{16,128}$/;
