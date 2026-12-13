import { diasEntre } from "../../../../../src/primitivas/tiempo/dias";
import {
  fechaCivilDesdeTexto,
  sumarDiasCiviles,
} from "../../../../../src/primitivas/tiempo/fecha-civil";

/**
 * Las tarjetas de «Cargar reserva» (maqueta v1, DEC-RES-043): una por habitación. Puro: sin React ni servidor; lo usan el formulario (en el navegador) y la prueba (`test/web/tarjetas-de-cargar-reserva.test.ts`).
 *
 * Reglas:
 *  - **Lo que se ofrece sale del servidor**: la habitación, el producto (el armado que ESA habitación admite) y la cama (las que ese armado ofrece). Lo que ya no cabe tras un cambio (otro armado, otra
 *    habitación) vuelve al primero que admite y la cama queda sin elegir; si el armado ofrece UNA cama, esa queda elegida.
 *  - **Guardar se ofrece cuando está todo**: el titular, cada tarjeta con salida posterior a la entrada, armado, cama (o la única) y al menos un adulto. Es solo una ayuda: el servidor vuelve a validar todo.
 *  - **El aviso de ocupantes no impide guardar**: solo dice cuántos son y cuántas plazas tiene el armado (decisión del dueño: el tope puede cambiar con la cama adicional o la cuna).
 *  - **Los números viajan como texto** (adultos, menores e importe): nunca como número de JavaScript.
 */

/** El formato del número de documento solo conoce tres tipos; sin tipo elegido (u otro), el del DNI. Lo usan «Cargar reserva» y «Editar» de la ficha de la reserva. */
export const tipoParaElFormato = (tipo: string): "DNI" | "CUIT" | "PASAPORTE" =>
  tipo === "CUIT" || tipo === "PASAPORTE" ? tipo : "DNI";

export type CamaOfrecida = Readonly<{ id: string; etiqueta: string }>;

export type ProductoOfrecido = Readonly<{
  /** El id del armado. */
  id: string;
  /** «Habitación Estándar Single». */
  etiqueta: string;
  plazas: number;
  camas: readonly CamaOfrecida[];
}>;

export type HabitacionOfrecida = Readonly<{
  id: string;
  /** «101 · Estándar». */
  etiqueta: string;
  productos: readonly ProductoOfrecido[];
}>;

export type Tarjeta = Readonly<{
  /** Identifica la tarjeta mientras se arma el formulario (no viaja). */
  clave: number;
  habitacionId: string;
  entrada: string;
  salida: string;
  armadoId: string;
  camaId: string;
  adultos: string;
  menores: string;
  /** Texto decimal canónico («1234.50») o vacío. */
  importe: string;
}>;

export type CampoDeLaTarjeta = Exclude<keyof Tarjeta, "clave">;

/** Los campos de cada tarjeta, con el nombre con el que viajan en el formulario (`h<posición>.<campo>`). */
export const CAMPOS_DE_LA_TARJETA = [
  "habitacionId",
  "entrada",
  "salida",
  "armadoId",
  "camaId",
  "adultos",
  "menores",
  "importePactado",
] as const;
/** Los que pueden faltar: la cama (el servidor completa la única) y el importe (si no se pacta). */
export const OPCIONALES_DE_LA_TARJETA: readonly string[] = ["camaId", "importePactado"];

export const nombreDeCampo = (
  posicion: number,
  campo: (typeof CAMPOS_DE_LA_TARJETA)[number],
): string => `h${posicion}.${campo}`;

const NOMBRE_DE_CAMPO = /^h([0-9]{1,2})\.[A-Za-z]+$/;

/** La posición de la tarjeta a la que pertenece un campo del formulario; `null` si no es de una tarjeta. */
export function posicionDelCampo(nombre: string): number | null {
  const dado = NOMBRE_DE_CAMPO.exec(nombre);
  return dado?.[1] === undefined ? null : Number(dado[1]);
}

const dia = (fecha: string) => fechaCivilDesdeTexto(fecha);

/** El día siguiente a `fecha` (`aaaa-mm-dd`); la misma fecha si no es una fecha civil (nunca se muestra: el campo la rechaza). */
export function diaDespues(fecha: string, cuantos = 1): string {
  const civil = dia(fecha);
  const siguiente = civil.ok ? sumarDiasCiviles(civil.valor, cuantos) : civil;
  return siguiente.ok ? siguiente.valor : fecha;
}

/** Cuántas noches hay de `entrada` a `salida`; 0 si falta una fecha, no es una fecha civil o la salida no es posterior. */
export function nochesEntre(entrada: string, salida: string): number {
  const e = dia(entrada);
  const s = dia(salida);
  if (!e.ok || !s.ok) return 0;
  return Math.max(0, diasEntre(e.valor, s.valor));
}

const productoDe = (
  habitacion: HabitacionOfrecida,
  armadoId: string,
): ProductoOfrecido | undefined => habitacion.productos.find((p) => p.id === armadoId);

/** La tarjeta con lo que ya no cabe corregido: el armado vuelve al primero que admite la habitación y la cama a la única que ofrece (o a «sin elegir»). */
export function normalizar(tarjeta: Tarjeta, habitaciones: readonly HabitacionOfrecida[]): Tarjeta {
  const habitacion = habitaciones.find((h) => h.id === tarjeta.habitacionId) ?? habitaciones[0];
  if (habitacion === undefined) return tarjeta;
  const producto = productoDe(habitacion, tarjeta.armadoId) ?? habitacion.productos[0];
  if (producto === undefined) return { ...tarjeta, habitacionId: habitacion.id, camaId: "" };
  const unica = producto.camas.length === 1 ? producto.camas[0] : undefined;
  const camaId =
    unica !== undefined
      ? unica.id
      : producto.camas.some((c) => c.id === tarjeta.camaId)
        ? tarjeta.camaId
        : "";
  return { ...tarjeta, habitacionId: habitacion.id, armadoId: producto.id, camaId };
}

/** Una tarjeta nueva: la primera habitación, de hoy a dos noches más, dos adultos. */
export function tarjetaNueva(
  clave: number,
  hoy: string,
  habitaciones: readonly HabitacionOfrecida[],
): Tarjeta {
  return normalizar(
    {
      clave,
      habitacionId: habitaciones[0]?.id ?? "",
      entrada: hoy,
      salida: diaDespues(hoy, 2),
      armadoId: "",
      camaId: "",
      adultos: "2",
      menores: "0",
      importe: "",
    },
    habitaciones,
  );
}

/** Cambia un campo y arregla lo que depende de él: la entrada empuja la salida si ya no es posterior; otra habitación o otro armado dejan la cama sin elegir. */
export function cambiarCampo(
  tarjeta: Tarjeta,
  campo: CampoDeLaTarjeta,
  valor: string,
  habitaciones: readonly HabitacionOfrecida[],
): Tarjeta {
  let cambiada: Tarjeta = { ...tarjeta, [campo]: valor };
  if (campo === "entrada" && cambiada.salida <= valor) {
    cambiada = { ...cambiada, salida: diaDespues(valor) };
  }
  if (campo === "habitacionId" || campo === "armadoId") cambiada = { ...cambiada, camaId: "" };
  return normalizar(cambiada, habitaciones);
}

const entero = (texto: string): number => (/^[0-9]{1,3}$/.test(texto) ? Number(texto) : 0);

/** Adultos más menores (lo que no es un número cuenta cero). */
export const ocupantesDe = (tarjeta: Tarjeta): number =>
  entero(tarjeta.adultos) + entero(tarjeta.menores);

/** Los ocupantes y las plazas si los ocupantes SUPERAN las plazas del armado elegido; `null` si caben. Es solo un aviso. */
export function excesoDeOcupantes(
  tarjeta: Tarjeta,
  habitaciones: readonly HabitacionOfrecida[],
): Readonly<{ ocupantes: number; plazas: number }> | null {
  const habitacion = habitaciones.find((h) => h.id === tarjeta.habitacionId);
  const producto = habitacion === undefined ? undefined : productoDe(habitacion, tarjeta.armadoId);
  if (producto === undefined) return null;
  const ocupantes = ocupantesDe(tarjeta);
  return ocupantes > producto.plazas ? { ocupantes, plazas: producto.plazas } : null;
}

function tarjetaCompleta(tarjeta: Tarjeta, habitaciones: readonly HabitacionOfrecida[]): boolean {
  const habitacion = habitaciones.find((h) => h.id === tarjeta.habitacionId);
  const producto = habitacion === undefined ? undefined : productoDe(habitacion, tarjeta.armadoId);
  if (producto === undefined) return false;
  const conCama =
    producto.camas.length === 1 || producto.camas.some((c) => c.id === tarjeta.camaId);
  return (
    nochesEntre(tarjeta.entrada, tarjeta.salida) >= 1 && conCama && entero(tarjeta.adultos) >= 1
  );
}

/** ¿Están el titular y cada tarjeta lo bastante completos para ofrecer «Guardar»? Solo una ayuda: el servidor decide. */
export function sePuedeGuardar(
  titular: string,
  tarjetas: readonly Tarjeta[],
  habitaciones: readonly HabitacionOfrecida[],
  maximo: number,
): boolean {
  return (
    titular.trim() !== "" &&
    tarjetas.length >= 1 &&
    tarjetas.length <= maximo &&
    tarjetas.every((t) => tarjetaCompleta(t, habitaciones))
  );
}
