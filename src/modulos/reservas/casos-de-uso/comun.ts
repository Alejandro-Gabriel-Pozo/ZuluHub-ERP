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
import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import { hoyEnArgentina } from "../../../primitivas/tiempo/fecha-civil-hasta-hoy";
import type { Dato } from "../../../puertos/sin-secretos";
import { cargarEstadosDeLaEmpresa } from "../../empresas/publico";
import type { TxDeReservas } from "./contrato";

export type ErrorPrevio = MotivoDeRechazo | EmpresaNoOpera;

/** Un id del sistema (el que manda la pantalla por intento, o el de una fila). */
export const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Lo previo común a todo caso de uso: el guard (la acción que declara el caso), que la empresa opere y la persona del contexto (sin persona no hay quién deje constancia:
 * `SIN_PERMISO`). Lo que sigue (la validación, la idempotencia y las reglas) lo hace cada caso.
 */
export async function prepararCaso(
  tx: TxDeReservas,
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
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  sucursalId: string,
): Promise<Resultado<null, "SUCURSAL_FUERA_DE_ALCANCE">> {
  const alcance = await tx.autorizacion.sucursalesDelActor(contexto);
  return exigirSucursal(alcance, aSucursalId(sucursalId));
}

/** El día civil de Argentina del pedido (el `ahora` del contexto: el trabajo de la transacción no lee el reloj y un reintento ve el mismo día). */
export function hoyDelPedido(contexto: ContextoOperativo): Resultado<FechaCivil, "FECHA_INVALIDA"> {
  const hoy = hoyEnArgentina(contexto.ahora);
  return hoy.ok ? ok(hoy.valor) : err("FECHA_INVALIDA");
}

type Constancia = Readonly<{
  accion: string;
  entidad:
    | "tipo_de_habitacion"
    | "tipo_de_habitacion_de_empresa"
    | "habitacion"
    | "bloqueo"
    | "estadia"
    | "politica_de_cancelacion"
    | "armado"
    | "cama"
    | "reserva"
    | "pacto_de_precio"
    | "folio"
    | "turno"
    | "consulta"
    | "servicio_de_turno"
    | "profesional_de_servicio"
    | "recurso_de_agenda"
    | "mesa"
    | "reserva_de_mesa"
    | "configuracion_de_reserva_de_mesa";
  entidadId: string;
  antes?: Readonly<Record<string, Dato>>;
  despues?: Readonly<Record<string, Dato>>;
}>;

/** La constancia del cambio (quién, cuándo —lo fija la base— y de qué valor a cuál), en la misma transacción. */
export async function dejarConstancia(
  tx: TxDeReservas,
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
