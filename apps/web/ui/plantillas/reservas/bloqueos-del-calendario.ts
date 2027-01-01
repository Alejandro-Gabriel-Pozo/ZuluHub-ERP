import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { diasEntre } from "../../../../../src/primitivas/tiempo/dias";
import { fechaParaMostrar } from "../../../../../src/primitivas/tiempo/fecha-para-mostrar";
import { civil, esMini, posicionDeLaBarra, type PosicionDeLaBarra } from "./fechas-del-calendario";
import { RUTA_DE_BLOQUEOS } from "./rutas-de-reservas";
import type { BloqueoDelCalendarioArmado } from "./vista-del-calendario";

/**
 * Los bloqueos de una habitación en el «Calendario» (DEC-RES-041; con hora o sin fin, DEC-RES-175), puro: qué dice cada barra, dónde cae y en qué franja va.
 *  - **Por noches:** como una estadía, con su motivo.
 *  - **Con hora:** la barra dice «hasta {hora}» solo si su final se ve; la ventana, comienzo y fin.
 *  - **Con hora y sin noches** (empieza y termina el mismo día): ocupa la celda de ese día y dice sus dos horas.
 *  - **Sin fin:** «Sin fecha de fin», sin contar noches.
 * Lo levantado llega sin horas ni «sin fin» (lo quita la composición): nunca se anuncia un fin que ya no rige.
 */
export type BloqueoLeido = Readonly<{
  id: string;
  habitacionId: string;
  desde: string;
  hasta: string;
  horaDesde: string | null;
  horaHasta: string | null;
  sinFin: boolean;
  motivo: string;
}>;

const esDelDia = (b: BloqueoLeido): boolean => b.horaDesde !== null && b.desde === b.hasta;

function posicionDelBloqueo(
  b: BloqueoLeido,
  comienzo: string,
  noches: number,
): PosicionDeLaBarra | null {
  if (!esDelDia(b)) return posicionDeLaBarra(comienzo, b.desde, b.hasta, noches);
  const dia = diasEntre(civil(comienzo), civil(b.desde));
  return dia < 0 || dia >= noches
    ? null
    : { inicio: dia, largo: 1, cortadaALaIzquierda: false, cortadaALaDerecha: false };
}

const momento = (fecha: string, hora: string | null): string =>
  hora === null ? fechaParaMostrar(civil(fecha)) : `${fechaParaMostrar(civil(fecha))} ${hora}`;

/** «31/12/2026 10:00 – 31/12/2026 16:00», o «31/12/2026 · Sin fecha de fin»; `null` en uno por noches. */
function cuandoBloquea(b: BloqueoLeido, d: DiccionarioResuelto): string | null {
  if (b.sinFin) {
    return `${momento(b.desde, b.horaDesde)} · ${texto(d, "reservas.calendario.sin_fin")}`;
  }
  return b.horaHasta === null
    ? null
    : `${momento(b.desde, b.horaDesde)} – ${momento(b.hasta, b.horaHasta)}`;
}

function barraDeBloqueo(
  b: BloqueoLeido,
  nombreDeLaHabitacion: string,
  posicion: PosicionDeLaBarra,
  franja: number,
  d: DiccionarioResuelto,
): BloqueoDelCalendarioArmado {
  const nombre = texto(d, "reservas.calendario.bloqueo");
  const delDia = esDelDia(b);
  const cuando = cuandoBloquea(b, d);
  const marca = b.sinFin
    ? texto(d, "reservas.calendario.sin_fin")
    : b.horaHasta === null || posicion.cortadaALaDerecha
      ? null
      : texto(d, "reservas.calendario.hasta_hora", { hora: b.horaHasta });
  return {
    id: b.id,
    // En la del mismo día lo visible son las horas: «Bloqueo» va en lo que se lee.
    descripcion: [
      ...(delDia ? [nombre] : []),
      nombreDeLaHabitacion,
      ...(cuando === null ? [] : [cuando]),
    ].join(", "),
    ...posicion,
    mini: !delDia && esMini(posicion.largo),
    delDia,
    primeraLinea: delDia ? `${b.horaDesde ?? ""} –` : nombre,
    segundaLinea: delDia ? (b.horaHasta ?? "") : (marca ?? b.motivo),
    conMarca: delDia || marca !== null,
    franja,
    motivo: b.motivo,
    cuando,
    titulo: `${nombre} · ${nombreDeLaHabitacion}`,
    enlace: { href: RUTA_DE_BLOQUEOS, texto: texto(d, "reservas.bloqueos.titulo") },
  };
}

type Tramo = Readonly<{ inicio: number; largo: number }>;
const sePisan = (a: Tramo, b: Tramo): boolean =>
  a.inicio < b.inicio + b.largo && b.inicio < a.inicio + a.largo;

/** El momento en que empieza, para ordenar (por noches, al comienzo de su día). */
const comienzoDe = (b: BloqueoLeido): string => `${b.desde} ${b.horaDesde ?? "00:00"}`;

/**
 * Los bloqueos de UNA habitación, por hora de comienzo. Si alguno pisa a una reserva o a otro bloqueo, van en franjas debajo de las reservas, cada uno en la primera donde no pisa a ninguno (`franjas`: cuántas);
 * así todos se ven y se tocan. Sin superposiciones, `franjas` es 0 y la fila no cambia.
 */
export function bloqueosDeLaHabitacion(
  bloqueos: readonly BloqueoLeido[],
  habitacion: Readonly<{ nombre: string; barras: readonly Tramo[] }>,
  vista: Readonly<{ desde: string; noches: number }>,
  d: DiccionarioResuelto,
): Readonly<{ bloqueos: readonly BloqueoDelCalendarioArmado[]; franjas: number }> {
  const visibles = [...bloqueos]
    .sort((a, b) => comienzoDe(a).localeCompare(comienzoDe(b)))
    .flatMap((b) => {
      const posicion = posicionDelBloqueo(b, vista.desde, vista.noches);
      return posicion === null ? [] : [{ b, posicion }];
    });
  const ocupadas: Tramo[][] = [];
  const armados = visibles.map(({ b, posicion }) => {
    const libre = ocupadas.findIndex((f) => !f.some((t) => sePisan(t, posicion)));
    const franja = libre === -1 ? ocupadas.length : libre;
    (ocupadas[franja] ??= []).push(posicion);
    return barraDeBloqueo(b, habitacion.nombre, posicion, franja, d);
  });
  const hayPisadas =
    ocupadas.length > 1 ||
    visibles.some((v) => habitacion.barras.some((r) => sePisan(r, v.posicion)));
  return { bloqueos: armados, franjas: hayPisadas ? ocupadas.length : 0 };
}
