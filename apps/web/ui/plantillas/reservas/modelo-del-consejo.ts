import type { HabitacionOfrecida, Tarjeta } from "./tarjetas-de-cargar-reserva";

/**
 * Qué se le dice a quien carga o edita cuando el grupo no entra en la habitación elegida, y qué tipo se le ofrece. Puro: lo usan los formularios en el navegador; el servidor decide qué excede y
 * qué alcanza, acá solo se arma el mensaje con lo que la pantalla puede elegir. Nunca bloquea.
 */

/** Lo que entrega el servidor (la composición). */
export type ConsejoDelGrupo = Readonly<{
  exceso: Readonly<{
    nombre: string;
    maximoAdultos: number;
    maximoMenores: number;
    plazas: number;
  }> | null;
  tipos:
    | readonly Readonly<{
        tipoId: string;
        nombre: string;
        maximoAdultos: number;
        maximoMenores: number;
        plazas: number;
        habitacionesLibres: readonly string[];
        habitacionesNecesarias: number | null;
      }>[]
    | null;
}>;

export type PedidoDelConsejo = Readonly<{
  habitacionId: string;
  entrada: string;
  salida: string;
  adultos: string;
  menores: string;
}>;

export type ConsultarElConsejo = (pedido: PedidoDelConsejo) => Promise<ConsejoDelGrupo | null>;

/** Los textos, ya resueltos una vez (con sus marcadores). */
export type TextosDelConsejo = Readonly<{
  admite: string;
  salidaAlCargar: string;
  salidaAlEditar: string;
  varias: string;
  noAlcanzan: string;
  repartir: string;
  recomendado: string;
  otros: string;
  elegir: string;
  adulto: string;
  adultos: string;
  menor: string;
  menores: string;
  plaza: string;
  plazas: string;
}>;

const parte = (n: number, uno: string, varios: string): string =>
  n === 1 ? uno : varios.replace("{n}", String(n));

export function capacidadParaMostrar(
  c: Readonly<{ maximoAdultos: number; maximoMenores: number; plazas: number }>,
  t: TextosDelConsejo,
): string {
  return [
    parte(c.maximoAdultos, t.adulto, t.adultos),
    parte(c.maximoMenores, t.menor, t.menores),
    parte(c.plazas, t.plaza, t.plazas),
  ].join(" · ");
}

export type OpcionAconsejada = Readonly<{
  tipoId: string;
  nombre: string;
  capacidad: string;
  /** Qué queda elegido al tocarla. */
  habitacionId: string;
  armadoId: string;
}>;

export type VistaDelConsejo = Readonly<{
  mensaje: string;
  recomendado: OpcionAconsejada | null;
  otros: readonly OpcionAconsejada[];
}>;

const seSuperponen = (a: Tarjeta, b: Tarjeta): boolean =>
  a.entrada < b.salida && b.entrada < a.salida;

/** La primera habitación libre (que no esté en otra tarjeta) con un producto cuyas plazas alcancen para el grupo de esta. */
function loElegible(
  libres: readonly string[],
  ocupantes: number,
  habitaciones: readonly HabitacionOfrecida[],
): Readonly<{ habitacionId: string; armadoId: string }> | null {
  for (const id of libres) {
    const producto = habitaciones
      .find((h) => h.id === id)
      ?.productos.find((p) => p.plazas >= ocupantes);
    if (producto !== undefined) return { habitacionId: id, armadoId: producto.id };
  }
  return null;
}

/**
 * ¿Las habitaciones libres, mezclando tipos, alcanzan para el grupo? Cada habitación lleva al menos un adulto, así que no se cuentan más que adultos. Se suman los topes más grandes: es un consejo,
 * no arma la combinación.
 */
function mezclandoAlcanza(
  tipos: NonNullable<ConsejoDelGrupo["tipos"]>,
  adultos: number,
  menores: number,
  libresDe: (ids: readonly string[]) => readonly string[],
): boolean {
  const libres = tipos.flatMap((t) => libresDe(t.habitacionesLibres).map(() => t));
  const suma = (tope: (t: (typeof libres)[number]) => number) =>
    libres
      .map(tope)
      .sort((a, b) => b - a)
      .slice(0, adultos)
      .reduce((total, n) => total + n, 0);
  return (
    suma((t) => Math.min(t.maximoAdultos, t.plazas)) >= adultos &&
    suma((t) => t.maximoMenores) >= menores &&
    suma((t) => t.plazas) >= adultos + menores
  );
}

/**
 * El consejo de una tarjeta: solo si la habitación elegida excede (si alcanza, no se dice nada), y un solo mensaje a la vez: recomendación (con lo elegible), «necesitás N» o «no alcanzan».
 */
export function armarElConsejo(
  consejo: ConsejoDelGrupo | null,
  tarjeta: Tarjeta,
  otras: readonly Tarjeta[],
  habitaciones: readonly HabitacionOfrecida[],
  textos: TextosDelConsejo,
): VistaDelConsejo | null {
  if (consejo === null || consejo.exceso === null) return null;
  const { exceso } = consejo;
  const admite = `${textos.admite
    .replace("{tipo}", exceso.nombre)
    .replace("{capacidad}", capacidadParaMostrar(exceso, textos))} ${textos.salidaAlCargar}`;
  const soloAviso: VistaDelConsejo = { mensaje: admite, recomendado: null, otros: [] };
  if (consejo.tipos === null || consejo.tipos.length === 0) return soloAviso;
  const tomadas = new Set(otras.filter((o) => seSuperponen(o, tarjeta)).map((o) => o.habitacionId));
  const ofrecidas = new Set(habitaciones.map((h) => h.id));
  const libresDe = (ids: readonly string[]) =>
    ids.filter((id) => ofrecidas.has(id) && !tomadas.has(id));
  const ocupantes = Number(tarjeta.adultos) + Number(tarjeta.menores);
  const solas = consejo.tipos.flatMap((t): readonly OpcionAconsejada[] => {
    if (t.habitacionesNecesarias !== 1) return [];
    const elegible = loElegible(libresDe(t.habitacionesLibres), ocupantes, habitaciones);
    return elegible === null
      ? []
      : [
          {
            tipoId: t.tipoId,
            nombre: t.nombre,
            capacidad: capacidadParaMostrar(t, textos),
            ...elegible,
          },
        ];
  });
  const [recomendado, ...otros] = solas;
  if (recomendado !== undefined) return { mensaje: admite, recomendado, otros };
  // Un tipo que entra en una sola pero sin producto que alcance no es «varias»: queda el aviso.
  if (consejo.tipos.some((t) => t.habitacionesNecesarias === 1)) return soloAviso;
  const varias = consejo.tipos.find(
    (t) =>
      t.habitacionesNecesarias !== null &&
      libresDe(t.habitacionesLibres).length >= t.habitacionesNecesarias,
  );
  const sinUnTipo = mezclandoAlcanza(
    consejo.tipos,
    Number(tarjeta.adultos),
    Number(tarjeta.menores),
    libresDe,
  )
    ? textos.repartir
    : textos.noAlcanzan;
  return {
    mensaje:
      varias === undefined
        ? sinUnTipo
        : textos.varias
            .replace("{n}", String(varias.habitacionesNecesarias))
            .replace("{tipo}", varias.nombre),
    recomendado: null,
    otros: [],
  };
}
