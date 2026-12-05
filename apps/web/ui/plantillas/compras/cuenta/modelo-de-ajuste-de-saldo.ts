import {
  esPositivo,
  repartoCierraEnCien,
  repartoEnPartesIguales,
  type FilaDeReparto,
} from "./modelo-de-cuenta";

/**
 * El modelo de «Ajustar saldo» (Compras CP-5b; maqueta `cuenta-corriente-proveedores.html`). Puro: sin React ni servidor. El reparto por sucursal nace con UNA fila «Sin sucursal» al 100; «Agregar» suma la primera sucursal que falta y
 * «Quitar» saca una fila (si no queda ninguna, vuelve a «Sin sucursal»); cada vez que cambia la cantidad de filas, los porcentajes se precargan en partes iguales (el sobrante de centésimas a la primera) y la persona los corrige a mano.
 * El modelo NO decide nada del negocio: solo dice si el formulario está completo para habilitar el botón; el servidor vuelve a validar importe, motivo, reparto, permiso y alcance. Chequeo: `test/web/modelo-de-ajuste.test.ts`.
 */

/** «Sin sucursal» (administración central): el valor del campo de una fila que no imputa a ninguna. */
export const SIN_SUCURSAL = "";

export type DireccionDelAjusteParaElegir = "DEBEMOS_MAS" | "DEBEMOS_MENOS";
export const esUnaDireccion = (valor: string): valor is DireccionDelAjusteParaElegir =>
  valor === "DEBEMOS_MAS" || valor === "DEBEMOS_MENOS";

export type FilaDelAjuste = Readonly<{ id: number; sucursalId: string; porcentaje: string }>;

/** Lo mismo que se manda al servidor (sin el `id` de la fila, que es solo de la pantalla). */
export const filaDelReparto = (f: FilaDelAjuste): FilaDeReparto => ({
  sucursalId: f.sucursalId,
  porcentaje: f.porcentaje,
});

/** Las filas con los porcentajes en partes iguales (el sobrante a la primera). */
export function enPartesIguales(filas: readonly FilaDelAjuste[]): readonly FilaDelAjuste[] {
  const partes = repartoEnPartesIguales(filas.length);
  return filas.map((f, i) => ({ ...f, porcentaje: partes[i] ?? "" }));
}

/** El reparto inicial: una fila «Sin sucursal» al 100. */
export const repartoInicial = (): readonly FilaDelAjuste[] => [
  { id: 0, sucursalId: SIN_SUCURSAL, porcentaje: "100" },
];

/** Suma la primera opción que todavía no está en el reparto (en el orden de `opciones`) y reparte en partes iguales; sin opciones libres, queda como estaba. */
export function agregarUnaFila(
  filas: readonly FilaDelAjuste[],
  opciones: readonly string[],
  idNuevo: number,
): readonly FilaDelAjuste[] {
  const usadas = new Set(filas.map((f) => f.sucursalId));
  const libre = opciones.find((o) => !usadas.has(o));
  if (libre === undefined) return filas;
  return enPartesIguales([...filas, { id: idNuevo, sucursalId: libre, porcentaje: "" }]);
}

/** Saca una fila y reparte en partes iguales; si no queda ninguna, vuelve a «Sin sucursal» al 100. */
export function quitarUnaFila(
  filas: readonly FilaDelAjuste[],
  id: number,
  idNuevo: number,
): readonly FilaDelAjuste[] {
  const quedan = filas.filter((f) => f.id !== id);
  return quedan.length === 0
    ? [{ id: idNuevo, sucursalId: SIN_SUCURSAL, porcentaje: "100" }]
    : enPartesIguales(quedan);
}

export type AjusteEscrito = Readonly<{
  direccion: string;
  importe: string;
  motivo: string;
  filas: readonly FilaDelAjuste[];
}>;

/**
 * El ajuste se puede enviar: una dirección de la lista, un importe mayor que cero, un motivo con algo escrito y un reparto que cierra en 100 con cada sucursal una sola vez. Es solo para habilitar el botón: el servidor lo vuelve a
 * comprobar todo (el tope del importe, el largo y la forma del motivo, las sucursales y el alcance).
 */
export function ajusteListo(a: AjusteEscrito): boolean {
  if (!esUnaDireccion(a.direccion) || !esPositivo(a.importe) || a.motivo.trim() === "")
    return false;
  if (new Set(a.filas.map((f) => f.sucursalId)).size !== a.filas.length) return false;
  return repartoCierraEnCien(a.filas.map(filaDelReparto));
}
