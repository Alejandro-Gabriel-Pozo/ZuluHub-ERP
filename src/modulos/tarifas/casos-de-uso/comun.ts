import type { ClaveAccion } from "../../../capacidades/modulos/catalogo";
import { exigirSucursal } from "../../../capacidades/permisos/alcance";
import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { comprobarQueOpera, type EmpresaNoOpera } from "../../../contexto/estados";
import {
  sucursalId as aSucursalId,
  type PersonaId,
} from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { Dato } from "../../../puertos/sin-secretos";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { cargarEstadosDeLaEmpresa } from "../../empresas/publico";
import type { Tarifa } from "../persistencia/repositorio-de-tarifas";
import type { TxDeTarifas } from "./contrato";
import type { ErrorDeTarifas } from "./errores";

export type ErrorPrevio = MotivoDeRechazo | EmpresaNoOpera;
export type R<S> = Resultado<S, ErrorDeTarifas | ErrorDePersistencia>;

/** Un id del sistema (el que manda la pantalla por intento, o el de una fila). */
export const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const esId = (valor: unknown): valor is string =>
  typeof valor === "string" && ES_UUID.test(valor);

/**
 * Lo previo común a todo caso de uso: el guard (la acción que declara el caso), que la empresa opere y la persona del contexto (sin persona no hay quién deje constancia:
 * `SIN_PERMISO`). Lo que sigue (la validación, la idempotencia y las reglas) lo hace cada caso.
 */
export async function prepararCaso(
  tx: TxDeTarifas,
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

/** La sucursal tiene que estar en el alcance de quien actúa (la regla única del alcance: `exigirSucursal`). */
export async function exigirLaSucursal(
  tx: TxDeTarifas,
  contexto: ContextoOperativo,
  sucursalId: string,
): Promise<Resultado<null, "SUCURSAL_FUERA_DE_ALCANCE">> {
  const alcance = await tx.autorizacion.sucursalesDelActor(contexto);
  return exigirSucursal(alcance, aSucursalId(sucursalId));
}

/** La tarifa tomada `FOR UPDATE` (toda escritura sobre ella o sus partes se serializa acá) y con su sucursal en el alcance de quien actúa. */
export async function tarifaBloqueada(
  tx: TxDeTarifas,
  contexto: ContextoOperativo,
  tarifaId: string,
): Promise<R<Tarifa>> {
  const tarifa = await tx.tarifas.bloquearTarifa(contexto.empresaId, tarifaId);
  if (tarifa === null) return err("TARIFA_NO_ENCONTRADA");
  const alcance = await exigirLaSucursal(tx, contexto, tarifa.sucursalId);
  if (!alcance.ok) return alcance;
  // Vinculada: no se edita hasta que exista la propagación (B3); la base lo impide igual (0237).
  if (tarifa.compartidaId !== null) return err("TARIFA_COMPARTIDA");
  return ok(tarifa);
}

/**
 * Cierra una carga sobre la tarifa: sube su versión si es la esperada. Así dos ediciones de la misma tarifa a la vez no se pisan: la segunda, aunque haya esperado el bloqueo, encuentra
 * otra versión y recibe `VERSION_DESACTUALIZADA` sin dejar nada escrito (la transacción se revierte entera).
 */
export async function cerrarCarga(
  tx: TxDeTarifas,
  contexto: ContextoOperativo,
  tarifa: Tarifa,
  versionEsperada: number,
): Promise<R<Tarifa>> {
  if (tarifa.version !== versionEsperada) return err("VERSION_DESACTUALIZADA");
  const tocada = await tx.tarifas.tocarTarifa(contexto.empresaId, tarifa.id, tarifa.version);
  // Con la tarifa tomada FOR UPDATE nadie la cambió entre medio: si no escribió, es un estado imposible y no se confirma nada.
  if (tocada === null) throw new Error("la tarifa no se pudo marcar estando tomada");
  return ok(tocada);
}

type Constancia = Readonly<{
  accion: string;
  entidad:
    | "tarifa"
    | "concepto_de_tarifa"
    | "periodo_de_tarifa"
    | "valor_de_tarifa"
    | "regla_de_tarifa"
    | "feriado";
  entidadId: string;
  antes?: Readonly<Record<string, Dato>>;
  despues?: Readonly<Record<string, Dato>>;
}>;

/** La constancia del cambio (quién, cuándo —lo fija la base— y de qué valor a cuál), en la misma transacción. */
export async function dejarConstancia(
  tx: TxDeTarifas,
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

/** La versión que manda la pantalla: un entero positivo. */
export const esVersion = (valor: unknown): valor is number =>
  typeof valor === "number" && Number.isSafeInteger(valor) && valor >= 1;
