import { z } from "zod";
import type { Capacidad } from "../modulos/reservas/publico";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import { entero, identificador, leer, texto } from "./entradas-de-facturacion";

/**
 * La entrada de las pantallas «Habitaciones», «Tipos de habitación», «Bloqueos», «Armados» y «Camas» (Reservas): de lo que mandan los formularios a lo que aceptan los casos de uso de Reservas. Pura: sin base ni servidor.
 *
 * Lista de permitidos: de cada pedido solo se leen las claves que declara su esquema (`z.object` descarta el resto: no se puede mandar la empresa, la persona ni la sucursal; la sucursal la
 * fija el servidor). Esta capa dice si el dato tiene la FORMA pedida: los números de la capacidad son uno o dos dígitos, las horas `HH:MM`, las fechas `aaaa-mm-dd`, el cómo se vende una
 * palabra en mayúsculas. Si el nombre, la hora, la fecha, el cómo se vende o la capacidad son válidos para el negocio lo decide el dominio dentro de la transacción (los límites viven una
 * vez, en `dominio/habitaciones.ts`).
 *
 *  - **La clave de creación es el `id` de lo que se crea** (el tipo, la habitación, la capacidad nueva o el cambio de tipo): el mismo `id` y el mismo contenido devuelven lo ya creado. La fija
 *    la página, no el navegador.
 *  - **Editar, desactivar, reactivar y dar de baja llevan la versión que la persona vio**: con una vieja el caso de uso rechaza sin escribir.
 *  - **Una capacidad sin forma de número** (vacía, letras, tres dígitos) es `CAPACIDAD_INVALIDA`, la misma que da el dominio para un número fuera de rango: sale con su texto propio.
 * Chequeo: `entradas-de-reservas.test.ts`.
 */

export const DIGITOS = z.string().regex(/^[0-9]{1,2}$/);
const PALABRA = z.string().regex(/^[A-Z]{1,20}$/);
const HORA = z.string().regex(/^[0-9]{2}:[0-9]{2}$/);
export const FECHA = z.string().regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/);

const CAMPOS_DE_CAPACIDAD = [
  "maximoAdultos",
  "maximoMenores",
  "plazas",
  "plazasEnCamaCompartida",
  "maximoCamasExtra",
  "maximoCunas",
] as const satisfies readonly (keyof Capacidad)[];

const CAPACIDAD = z.object({
  maximoAdultos: DIGITOS,
  maximoMenores: DIGITOS,
  plazas: DIGITOS,
  plazasEnCamaCompartida: DIGITOS,
  maximoCamasExtra: DIGITOS,
  maximoCunas: DIGITOS,
});

const FORMA_DE_CREAR_TIPO = z.object({
  claveDeCreacion: identificador,
  nombre: texto,
  encuadre: PALABRA,
});
const FORMA_DE_EDITAR_TIPO = z.object({
  tipoId: identificador,
  versionEsperada: entero,
  nombre: texto,
  encuadre: PALABRA,
  // "" es «sin asignar»; sin el campo, la asignación no se toca.
  tipoDeEmpresaId: z.union([identificador, z.literal("")]).optional(),
});
const FORMA_DE_CREAR_TIPO_DE_EMPRESA = z.object({ claveDeCreacion: identificador, nombre: texto });
const FORMA_DE_EDITAR_TIPO_DE_EMPRESA = z.object({
  tipoDeEmpresaId: identificador,
  versionEsperada: entero,
  nombre: texto,
});
const FORMA_DE_UN_TIPO_DE_EMPRESA = z.object({
  tipoDeEmpresaId: identificador,
  versionEsperada: entero,
});
const FORMA_DE_CAMBIAR_CAPACIDAD = z.object({
  claveDeCreacion: identificador,
  tipoId: identificador,
  vigenteDesde: FECHA,
});
const FORMA_DE_UN_TIPO = z.object({ tipoId: identificador, versionEsperada: entero });
const FORMA_DE_CREAR_HABITACION = z.object({
  claveDeCreacion: identificador,
  nombre: texto,
  tipoId: identificador,
  horaEntrada: HORA,
  horaSalida: HORA,
});
const FORMA_DE_EDITAR_HABITACION = z.object({
  habitacionId: identificador,
  versionEsperada: entero,
  nombre: texto,
  horaEntrada: HORA,
  horaSalida: HORA,
});
const FORMA_DE_MOVER_HABITACION = z.object({
  claveDeCreacion: identificador,
  habitacionId: identificador,
  tipoId: identificador,
  vigenteDesde: FECHA,
});
const FORMA_DE_DAR_DE_BAJA = z.object({
  habitacionId: identificador,
  versionEsperada: entero,
  desde: FECHA,
});
const FORMA_DE_UNA_HABITACION = z.object({ habitacionId: identificador, versionEsperada: entero });
const FORMA_DE_CREAR_BLOQUEO = z.object({
  claveDeCreacion: identificador,
  habitacionId: identificador,
  desde: FECHA,
  hasta: FECHA,
  motivo: texto,
  /** Los ids de las reservas que se mostraron, separados por coma. */
  reservasAceptadas: texto.optional(),
});
const FORMA_DE_UN_BLOQUEO = z.object({ bloqueoId: identificador });
const FORMA_DE_CAMBIAR_DE_HABITACION = z.object({
  estadiaId: identificador,
  versionEsperada: z.number().int().positive(),
  habitacionId: identificador,
});
const FORMA_DE_CREAR_ARMADO = z.object({
  claveDeCreacion: identificador,
  nombre: texto,
  plazas: DIGITOS,
  camaIds: z.array(identificador),
});
const FORMA_DE_EDITAR_ARMADO = z.object({
  armadoId: identificador,
  versionEsperada: entero,
  nombre: texto,
  camaIds: z.array(identificador),
});
const FORMA_DE_UN_ARMADO = z.object({ armadoId: identificador, versionEsperada: entero });
const FORMA_DE_CREAR_CAMA = z.object({
  claveDeCreacion: identificador,
  nombre: texto,
  descripcion: texto,
});
const FORMA_DE_EDITAR_CAMA = z.object({
  camaId: identificador,
  versionEsperada: entero,
  nombre: texto,
  descripcion: texto,
});
const FORMA_DE_UNA_CAMA = z.object({ camaId: identificador, versionEsperada: entero });
const FORMA_DE_LOS_ARMADOS_DE_LA_HABITACION = z.object({
  habitacionId: identificador,
  armadoIds: z.array(identificador),
});

export type ErrorDeEntradaDeReservas = "PEDIDO_INVALIDO" | "CAPACIDAD_INVALIDA";
type Pedido<T> = Resultado<T, ErrorDeEntradaDeReservas>;

/** Los seis números de la capacidad; cualquiera sin forma de número es `CAPACIDAD_INVALIDA`. */
function leerLaCapacidad(crudo: unknown): Pedido<Capacidad> {
  const forma = leer(CAPACIDAD, crudo);
  if (!forma.ok) return err("CAPACIDAD_INVALIDA");
  const valor = forma.valor;
  return ok(Object.fromEntries(CAMPOS_DE_CAPACIDAD.map((c) => [c, Number(valor[c])])) as Capacidad);
}

/** La forma del pedido sin la capacidad: lo que falta o está mal es el pedido inválido (genérico). */
function conForma<S extends z.ZodType>(forma: S, crudo: unknown): Pedido<z.output<S>> {
  const leido = leer(forma, crudo);
  return leido.ok ? ok(leido.valor) : err("PEDIDO_INVALIDO");
}

export type PedidoDeCrearTipo = Readonly<{
  claveDeCreacion: string;
  nombre: string;
  encuadre: string;
  capacidad: Capacidad;
}>;
export type PedidoDeEditarTipo = Readonly<{
  tipoId: string;
  versionEsperada: number;
  nombre: string;
  encuadre: string;
  tipoDeEmpresaId?: string | null;
}>;
export type PedidoDeCambiarCapacidad = Readonly<{
  claveDeCreacion: string;
  tipoId: string;
  vigenteDesde: string;
  capacidad: Capacidad;
}>;
export type PedidoDeUnTipo = Readonly<{ tipoId: string; versionEsperada: number }>;
export type PedidoDeCrearHabitacion = Readonly<{
  claveDeCreacion: string;
  nombre: string;
  tipoId: string;
  horaEntrada: string;
  horaSalida: string;
}>;
export type PedidoDeEditarHabitacion = Readonly<{
  habitacionId: string;
  versionEsperada: number;
  nombre: string;
  horaEntrada: string;
  horaSalida: string;
}>;
export type PedidoDeMoverHabitacion = Readonly<{
  claveDeCreacion: string;
  habitacionId: string;
  tipoId: string;
  vigenteDesde: string;
}>;
export type PedidoDeDarDeBaja = Readonly<{
  habitacionId: string;
  versionEsperada: number;
  desde: string;
}>;
export type PedidoDeUnaHabitacion = Readonly<{ habitacionId: string; versionEsperada: number }>;

export type PedidoDeCrearBloqueo = Readonly<{
  claveDeCreacion: string;
  habitacionId: string;
  desde: string;
  hasta: string;
  motivo: string;
  reservasAceptadas: readonly string[];
}>;
export type PedidoDeUnBloqueo = Readonly<{ bloqueoId: string }>;

export function leerElPedidoDeCrearTipo(crudo: unknown): Pedido<PedidoDeCrearTipo> {
  const forma = conForma(FORMA_DE_CREAR_TIPO, crudo);
  if (!forma.ok) return forma;
  const capacidad = leerLaCapacidad(crudo);
  if (!capacidad.ok) return capacidad;
  const { claveDeCreacion, nombre, encuadre } = forma.valor;
  return ok({ claveDeCreacion, nombre, encuadre, capacidad: capacidad.valor });
}

export function leerElPedidoDeEditarTipo(crudo: unknown): Pedido<PedidoDeEditarTipo> {
  const forma = conForma(FORMA_DE_EDITAR_TIPO, crudo);
  if (!forma.ok) return forma;
  const { tipoId, versionEsperada, nombre, encuadre, tipoDeEmpresaId } = forma.valor;
  return ok({
    tipoId,
    versionEsperada,
    nombre,
    encuadre,
    ...(tipoDeEmpresaId === undefined
      ? {}
      : { tipoDeEmpresaId: tipoDeEmpresaId === "" ? null : tipoDeEmpresaId }),
  });
}

export function leerElPedidoDeCrearTipoDeEmpresa(
  crudo: unknown,
): Pedido<Readonly<{ claveDeCreacion: string; nombre: string }>> {
  return conForma(FORMA_DE_CREAR_TIPO_DE_EMPRESA, crudo);
}

export function leerElPedidoDeEditarTipoDeEmpresa(
  crudo: unknown,
): Pedido<Readonly<{ tipoDeEmpresaId: string; versionEsperada: number; nombre: string }>> {
  return conForma(FORMA_DE_EDITAR_TIPO_DE_EMPRESA, crudo);
}

export function leerElPedidoDeUnTipoDeEmpresa(
  crudo: unknown,
): Pedido<Readonly<{ tipoDeEmpresaId: string; versionEsperada: number }>> {
  return conForma(FORMA_DE_UN_TIPO_DE_EMPRESA, crudo);
}

export function leerElPedidoDeCambiarCapacidad(crudo: unknown): Pedido<PedidoDeCambiarCapacidad> {
  const forma = conForma(FORMA_DE_CAMBIAR_CAPACIDAD, crudo);
  if (!forma.ok) return forma;
  const capacidad = leerLaCapacidad(crudo);
  if (!capacidad.ok) return capacidad;
  const { claveDeCreacion, tipoId, vigenteDesde } = forma.valor;
  return ok({ claveDeCreacion, tipoId, vigenteDesde, capacidad: capacidad.valor });
}

export function leerElPedidoDeUnTipo(crudo: unknown): Pedido<PedidoDeUnTipo> {
  const forma = conForma(FORMA_DE_UN_TIPO, crudo);
  if (!forma.ok) return forma;
  return ok({ tipoId: forma.valor.tipoId, versionEsperada: forma.valor.versionEsperada });
}

export function leerElPedidoDeCrearHabitacion(crudo: unknown): Pedido<PedidoDeCrearHabitacion> {
  const forma = conForma(FORMA_DE_CREAR_HABITACION, crudo);
  if (!forma.ok) return forma;
  const { claveDeCreacion, nombre, tipoId, horaEntrada, horaSalida } = forma.valor;
  return ok({ claveDeCreacion, nombre, tipoId, horaEntrada, horaSalida });
}

export function leerElPedidoDeEditarHabitacion(crudo: unknown): Pedido<PedidoDeEditarHabitacion> {
  const forma = conForma(FORMA_DE_EDITAR_HABITACION, crudo);
  if (!forma.ok) return forma;
  const { habitacionId, versionEsperada, nombre, horaEntrada, horaSalida } = forma.valor;
  return ok({ habitacionId, versionEsperada, nombre, horaEntrada, horaSalida });
}

export function leerElPedidoDeMoverHabitacion(crudo: unknown): Pedido<PedidoDeMoverHabitacion> {
  const forma = conForma(FORMA_DE_MOVER_HABITACION, crudo);
  if (!forma.ok) return forma;
  const { claveDeCreacion, habitacionId, tipoId, vigenteDesde } = forma.valor;
  return ok({ claveDeCreacion, habitacionId, tipoId, vigenteDesde });
}

export function leerElPedidoDeDarDeBaja(crudo: unknown): Pedido<PedidoDeDarDeBaja> {
  const forma = conForma(FORMA_DE_DAR_DE_BAJA, crudo);
  if (!forma.ok) return forma;
  const { habitacionId, versionEsperada, desde } = forma.valor;
  return ok({ habitacionId, versionEsperada, desde });
}

export function leerElPedidoDeUnaHabitacion(crudo: unknown): Pedido<PedidoDeUnaHabitacion> {
  const forma = conForma(FORMA_DE_UNA_HABITACION, crudo);
  if (!forma.ok) return forma;
  return ok({
    habitacionId: forma.valor.habitacionId,
    versionEsperada: forma.valor.versionEsperada,
  });
}

export function leerElPedidoDeCrearBloqueo(crudo: unknown): Pedido<PedidoDeCrearBloqueo> {
  const forma = conForma(FORMA_DE_CREAR_BLOQUEO, crudo);
  if (!forma.ok) return forma;
  const { reservasAceptadas, ...pedido } = forma.valor;
  const ids = (reservasAceptadas ?? "").split(",").filter((v) => v !== "");
  if (ids.length > 200 || !ids.every((v) => identificador.safeParse(v).success))
    return err("PEDIDO_INVALIDO");
  return ok({ ...pedido, reservasAceptadas: ids });
}

export type PedidoDeCambiarDeHabitacion = Readonly<{
  estadiaId: string;
  versionEsperada: number;
  habitacionId: string;
}>;

export function leerElPedidoDeCambiarDeHabitacion(
  crudo: unknown,
): Pedido<PedidoDeCambiarDeHabitacion> {
  const forma = conForma(FORMA_DE_CAMBIAR_DE_HABITACION, crudo);
  return forma.ok ? ok(forma.valor) : forma;
}

export function leerElPedidoDeUnBloqueo(crudo: unknown): Pedido<PedidoDeUnBloqueo> {
  const forma = conForma(FORMA_DE_UN_BLOQUEO, crudo);
  if (!forma.ok) return forma;
  return ok({ bloqueoId: forma.valor.bloqueoId });
}

export type PedidoDeCrearArmado = Readonly<{
  claveDeCreacion: string;
  nombre: string;
  plazas: number;
  /** Las camas que ofrece; vacío si no se pidió ninguna (entonces no se define nada). */
  camaIds: readonly string[];
}>;
export type PedidoDeEditarArmado = Readonly<{
  armadoId: string;
  versionEsperada: number;
  nombre: string;
  /** El conjunto final de camas que ofrece (vacío: ninguna). */
  camaIds: readonly string[];
}>;
export type PedidoDeUnArmado = Readonly<{ armadoId: string; versionEsperada: number }>;
export type PedidoDeCrearCama = Readonly<{
  claveDeCreacion: string;
  nombre: string;
  descripcion: string;
}>;
export type PedidoDeEditarCama = Readonly<{
  camaId: string;
  versionEsperada: number;
  nombre: string;
  descripcion: string;
}>;
export type PedidoDeUnaCama = Readonly<{ camaId: string; versionEsperada: number }>;
export type PedidoDeLosArmadosDeLaHabitacion = Readonly<{
  habitacionId: string;
  armadoIds: readonly string[];
}>;

export function leerElPedidoDeCrearArmado(crudo: unknown): Pedido<PedidoDeCrearArmado> {
  const forma = conForma(FORMA_DE_CREAR_ARMADO, crudo);
  if (!forma.ok) return forma;
  const { claveDeCreacion, nombre, plazas, camaIds } = forma.valor;
  return ok({ claveDeCreacion, nombre, plazas: Number(plazas), camaIds });
}

export function leerElPedidoDeEditarArmado(crudo: unknown): Pedido<PedidoDeEditarArmado> {
  const forma = conForma(FORMA_DE_EDITAR_ARMADO, crudo);
  if (!forma.ok) return forma;
  const { armadoId, versionEsperada, nombre, camaIds } = forma.valor;
  return ok({ armadoId, versionEsperada, nombre, camaIds });
}

export function leerElPedidoDeUnArmado(crudo: unknown): Pedido<PedidoDeUnArmado> {
  const forma = conForma(FORMA_DE_UN_ARMADO, crudo);
  if (!forma.ok) return forma;
  return ok({ armadoId: forma.valor.armadoId, versionEsperada: forma.valor.versionEsperada });
}

export function leerElPedidoDeCrearCama(crudo: unknown): Pedido<PedidoDeCrearCama> {
  const forma = conForma(FORMA_DE_CREAR_CAMA, crudo);
  if (!forma.ok) return forma;
  const { claveDeCreacion, nombre, descripcion } = forma.valor;
  return ok({ claveDeCreacion, nombre, descripcion });
}

export function leerElPedidoDeEditarCama(crudo: unknown): Pedido<PedidoDeEditarCama> {
  const forma = conForma(FORMA_DE_EDITAR_CAMA, crudo);
  if (!forma.ok) return forma;
  const { camaId, versionEsperada, nombre, descripcion } = forma.valor;
  return ok({ camaId, versionEsperada, nombre, descripcion });
}

export function leerElPedidoDeUnaCama(crudo: unknown): Pedido<PedidoDeUnaCama> {
  const forma = conForma(FORMA_DE_UNA_CAMA, crudo);
  if (!forma.ok) return forma;
  return ok({ camaId: forma.valor.camaId, versionEsperada: forma.valor.versionEsperada });
}

export function leerElPedidoDeLosArmadosDeLaHabitacion(
  crudo: unknown,
): Pedido<PedidoDeLosArmadosDeLaHabitacion> {
  const forma = conForma(FORMA_DE_LOS_ARMADOS_DE_LA_HABITACION, crudo);
  if (!forma.ok) return forma;
  return ok({ habitacionId: forma.valor.habitacionId, armadoIds: forma.valor.armadoIds });
}
