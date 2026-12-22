import { createHash } from "node:crypto";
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
import type { Contenido } from "../dominio/contenido";
import type { Presupuesto } from "../persistencia/repositorio-de-presupuestos";
import type { TxDePresupuestos } from "./contrato";
import type { ErrorDePresupuestos } from "./errores";

export type ErrorPrevio = MotivoDeRechazo | EmpresaNoOpera;
export type R<S> = Resultado<S, ErrorDePresupuestos | ErrorDePersistencia>;

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const esId = (valor: unknown): valor is string =>
  typeof valor === "string" && ES_UUID.test(valor);

/** La versión que manda la pantalla: un entero positivo. */
export const esVersion = (valor: unknown): valor is number =>
  typeof valor === "number" && Number.isSafeInteger(valor) && valor >= 1;

/** La huella de un pedido: el mismo pedido (ya en su forma canónica) da siempre la misma. */
export const huellaDe = (pedido: unknown): string =>
  createHash("sha256").update(JSON.stringify(pedido)).digest("hex");

/** La huella de lo que se pide que DIGA un presupuesto: el encabezado, las secciones y los renglones (el total y los importes se derivan de ellos). */
export const huellaDelContenido = (c: Contenido): string =>
  huellaDe([
    c.parteId.toLowerCase(),
    c.modoDePrecio,
    c.validezHasta,
    c.titulo,
    c.subtitulo,
    c.destinatario,
    c.servicioDesde,
    c.servicioHasta,
    c.secciones.map((s) => [s.titulo, s.descripcion]),
    c.renglones.map((r) => [
      r.seccion,
      r.fecha,
      r.descripcion,
      r.cantidad,
      r.precioUnitario,
      r.descuento,
      r.alicuota,
      r.unidad,
      r.codigo,
    ]),
  ]);

/** Lo previo común a todo caso de uso: el guard, que la empresa opere y la persona del contexto (sin persona no hay quién deje constancia). */
export async function prepararCaso(
  tx: TxDePresupuestos,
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

/**
 * Guardar el contenido de un presupuesto exige preparar y, además, ajustar precios: todo renglón es libre (precio escrito a mano, con o sin descuento; DEC-VEN-124). Cuando entren los de carta
 * y tarifa, el segundo pasa a pedirse solo si hay un renglón libre o un descuento.
 */
export async function prepararCasoDeCargar(
  tx: TxDePresupuestos,
  contexto: ContextoOperativo,
  reglas: ReglasDeEmpresa,
): Promise<Resultado<Readonly<{ persona: PersonaId }>, ErrorPrevio>> {
  const preparar = await prepararCaso(tx, contexto, reglas, "presupuestos.preparar");
  if (!preparar.ok) return preparar;
  return prepararCaso(tx, contexto, reglas, "presupuestos.ajustar_precio");
}

/** La sucursal tiene que estar en el alcance de quien actúa. */
export async function exigirLaSucursal(
  tx: TxDePresupuestos,
  contexto: ContextoOperativo,
  sucursalId: string,
): Promise<Resultado<null, "SUCURSAL_FUERA_DE_ALCANCE">> {
  const alcance = await tx.autorizacion.sucursalesDelActor(contexto);
  return exigirSucursal(alcance, aSucursalId(sucursalId));
}

/** El presupuesto tomado `FOR UPDATE` y con su sucursal en el alcance de quien actúa. */
export async function presupuestoBloqueado(
  tx: TxDePresupuestos,
  contexto: ContextoOperativo,
  id: string,
): Promise<R<Presupuesto>> {
  const presupuesto = await tx.presupuestos.bloquear(contexto.empresaId, id);
  if (presupuesto === null) return err("PRESUPUESTO_NO_ENCONTRADO");
  const alcance = await exigirLaSucursal(tx, contexto, presupuesto.sucursalId);
  if (!alcance.ok) return alcance;
  return ok(presupuesto);
}

/** La constancia del cambio (quién, cuándo —lo fija la base— y de qué a cuál), en la misma transacción. */
export async function dejarConstancia(
  tx: TxDePresupuestos,
  contexto: ContextoOperativo,
  persona: PersonaId,
  accion: string,
  presupuesto: Presupuesto,
  antes?: Readonly<Record<string, Dato>>,
): Promise<void> {
  await tx.auditoria.registrar({
    empresaId: contexto.empresaId,
    actorPersonaId: persona,
    accion,
    entidad: "presupuesto",
    entidadId: presupuesto.id,
    antes: antes ?? null,
    despues: {
      numero: presupuesto.numero,
      sucursalId: presupuesto.sucursalId,
      parteId: presupuesto.parteId,
      total: presupuesto.total,
      estado: presupuesto.estado,
      revision: presupuesto.revision,
    },
  });
}
