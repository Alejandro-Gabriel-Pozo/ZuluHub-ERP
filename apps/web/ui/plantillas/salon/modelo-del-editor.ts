import type { ClaveDeTexto } from "../../../../../src/capacidades/vocabulario/catalogo";
import type { MedidasDelSalon } from "./modelo-del-plano";

/**
 * El modelo del editor «Armar el salón» (etapa 2 del plano vivo; maqueta aprobada «Armar el salón», 11 y 12/12/2026): lo que el gerente arma sobre la cuadrícula y lo que se manda al guardar, y NADA más. Puro: sin React ni
 * servidor.
 *
 * Reglas (cada una con su prueba en `test/web/salon-editor-modelo.test.ts`):
 *  - **Las medidas no se copian acá.** La cuadrícula (14 × 9) y las casillas de cada forma y tamaño de mesa llegan del servidor (`medidasDelSalon`): una regla, un lugar. Una mesa cuya forma o tamaño no están en las medidas no se
 *    dibuja y no se toca.
 *  - **El editor propone, el servidor decide.** Marca lo que se pisa o se repite y apaga «Guardar», pero lo que vale lo decide el servidor al guardar (permisos, versión, cuenta abierta, no pisarse con nada).
 *  - **Las mesas conservan su tamaño** (decisión del padre, 11/12/2026): se mueven y se renumeran, no se redimensionan ni se giran; la mesa con cuenta abierta no se toca. «Girar» intercambia ancho y alto de las figuras que no son
 *    cuadradas; «Más largo» y «Más corto» solo de la barra y la pared.
 *  - **Lo nuevo lleva su id desde que se crea** (lo elige el editor una vez): guardar dos veces el mismo plano no duplica nada. Lo ya guardado lleva la versión que se vio.
 *  - **Los números de mesa son de 1 a 99** y el editor propone el menor libre; dos mesas con el mismo número marcan el error.
 */

export type ClaseDeElemento = "MESA" | "FIGURA";

export type Elemento = Readonly<{
  /** El id: el del servidor si ya estaba guardado, el que eligió el editor si es nuevo. */
  clave: string;
  clase: ClaseDeElemento;
  /** De una mesa, su forma (`REDONDA`, `CUADRADA`, `LARGA`); de una figura, su tipo (`BARRA`, `PARED`…). */
  tipo: string;
  /** Solo de las mesas. */
  tamano: string | null;
  columna: number;
  fila: number;
  ancho: number;
  alto: number;
  numero: number | null;
  /** La versión que se vio; `null` si es nuevo. */
  version: number | null;
  /** El estado de la mesa en la operación (para la vista del mozo); `null` en lo nuevo y en las figuras. */
  estado: string | null;
  /** La mesa tiene una cuenta abierta, unida o dividida: no se mueve, no se renumera y no se quita. */
  conCuenta: boolean;
}>;

export type Quitado = Readonly<{ clase: ClaseDeElemento; id: string; version: number }>;

export type EstadoDelEditor = Readonly<{
  elementos: readonly Elemento[];
  quitados: readonly Quitado[];
  /** Los números de las mesas que el editor no dibuja (forma o tamaño fuera de las medidas): siguen siendo de esas mesas y no se proponen ni se repiten. */
  reservados: readonly number[];
}>;

/** Lo que entrega el servidor de cada mesa y cada figura (la UI no importa los módulos). */
export type PlanoParaElEditor = Readonly<{
  mesas: readonly Readonly<{
    id: string;
    numero: number;
    forma: string;
    tamano: string;
    columna: number;
    fila: number;
    version: number;
    estado: string;
    conCuenta: boolean;
  }>[];
  figuras: readonly Readonly<{
    id: string;
    tipo: string;
    columna: number;
    fila: number;
    ancho: number;
    alto: number;
    version: number;
  }>[];
}>;

/** Una figura de la paleta: lo que se agrega (las mesas toman su tamaño de las medidas del servidor). */
export type Opcion = Readonly<{
  id: string;
  clase: ClaseDeElemento;
  tipo: string;
  tamano: string | null;
  /** Medidas de una figura; las mesas no las llevan. */
  ancho: number;
  alto: number;
  /** Largo mínimo y máximo (en casillas) si se puede alargar y acortar. */
  largo: Readonly<{ min: number; max: number }> | null;
  clave: ClaveDeTexto;
}>;

export const OPCIONES: readonly Opcion[] = [
  {
    id: "MESA_REDONDA",
    clase: "MESA",
    tipo: "REDONDA",
    tamano: "CHICA",
    ancho: 2,
    alto: 2,
    largo: null,
    clave: "salon.texto.plano_figura_mesa_redonda",
  },
  {
    id: "MESA_CUADRADA",
    clase: "MESA",
    tipo: "CUADRADA",
    tamano: "CHICA",
    ancho: 2,
    alto: 2,
    largo: null,
    clave: "salon.texto.plano_figura_mesa_cuadrada",
  },
  {
    id: "MESA_LARGA",
    clase: "MESA",
    tipo: "LARGA",
    tamano: "MEDIANA",
    ancho: 4,
    alto: 2,
    largo: null,
    clave: "salon.texto.plano_figura_mesa_larga",
  },
  {
    id: "BARRA",
    clase: "FIGURA",
    tipo: "BARRA",
    tamano: null,
    ancho: 5,
    alto: 2,
    largo: { min: 2, max: 12 },
    clave: "salon.texto.plano_figura_barra",
  },
  {
    id: "PARED",
    clase: "FIGURA",
    tipo: "PARED",
    tamano: null,
    ancho: 4,
    alto: 1,
    largo: { min: 1, max: 14 },
    clave: "salon.texto.plano_figura_pared",
  },
  {
    id: "PUERTA",
    clase: "FIGURA",
    tipo: "PUERTA",
    tamano: null,
    ancho: 2,
    alto: 2,
    largo: null,
    clave: "salon.texto.plano_figura_puerta",
  },
  {
    id: "COLUMNA",
    clase: "FIGURA",
    tipo: "COLUMNA",
    tamano: null,
    ancho: 1,
    alto: 1,
    largo: null,
    clave: "salon.texto.plano_figura_columna",
  },
  {
    id: "COCINA",
    clase: "FIGURA",
    tipo: "COCINA",
    tamano: null,
    ancho: 4,
    alto: 3,
    largo: null,
    clave: "salon.texto.plano_figura_cocina",
  },
];

const NUMERO_MAXIMO = 99;

/** La opción de la paleta de un elemento (las mesas por su forma; las figuras por su tipo). */
export const opcionDe = (e: Pick<Elemento, "clase" | "tipo">): Opcion | undefined =>
  OPCIONES.find((o) => o.clase === e.clase && o.tipo === e.tipo);

/** Las medidas de una mesa por su forma y su tamaño, tal como las entrega el servidor; `null` si no están. */
const huellaDe = (m: MedidasDelSalon, forma: string, tamano: string) =>
  m.huellas.find((h) => h.forma === forma && h.tamano === tamano) ?? null;

/** El estado inicial del editor: lo guardado, sin cambios. Una mesa que las medidas no conocen no se dibuja. */
export function armarElEditor(plano: PlanoParaElEditor, medidas: MedidasDelSalon): EstadoDelEditor {
  const reservados: number[] = [];
  const mesas = plano.mesas.flatMap((m): Elemento[] => {
    const huella = huellaDe(medidas, m.forma, m.tamano);
    if (huella === null) {
      reservados.push(m.numero);
      return [];
    }
    return [
      {
        clave: m.id,
        clase: "MESA",
        tipo: m.forma,
        tamano: m.tamano,
        columna: m.columna,
        fila: m.fila,
        ancho: huella.ancho,
        alto: huella.alto,
        numero: m.numero,
        version: m.version,
        estado: m.estado,
        conCuenta: m.conCuenta,
      },
    ];
  });
  const figuras = plano.figuras.map((f): Elemento => ({
    clave: f.id,
    clase: "FIGURA",
    tipo: f.tipo,
    tamano: null,
    columna: f.columna,
    fila: f.fila,
    ancho: f.ancho,
    alto: f.alto,
    numero: null,
    version: f.version,
    estado: null,
    conCuenta: false,
  }));
  return { elementos: [...figuras, ...mesas], quitados: [], reservados };
}

const cruzan = (a: Elemento, b: Elemento): boolean =>
  a.columna < b.columna + b.ancho &&
  b.columna < a.columna + a.ancho &&
  a.fila < b.fila + b.alto &&
  b.fila < a.fila + a.alto;

const entra = (
  e: Pick<Elemento, "columna" | "fila" | "ancho" | "alto">,
  m: MedidasDelSalon,
): boolean =>
  e.columna >= 1 &&
  e.fila >= 1 &&
  e.columna + e.ancho - 1 <= m.columnas &&
  e.fila + e.alto - 1 <= m.filas;

/** El menor número de mesa libre (de 1 a 99); `null` si no queda ninguno. */
export function numeroLibre(
  elementos: readonly Elemento[],
  reservados: readonly number[] = [],
): number | null {
  const usados = new Set([
    ...reservados,
    ...elementos.flatMap((e) => (e.numero === null ? [] : [e.numero])),
  ]);
  for (let n = 1; n <= NUMERO_MAXIMO; n++) if (!usados.has(n)) return n;
  return null;
}

/** El lugar libre más arriba y a la izquierda donde entra una figura de ese tamaño; `null` si no hay. */
function lugarLibre(
  elementos: readonly Elemento[],
  ancho: number,
  alto: number,
  medidas: MedidasDelSalon,
): Readonly<{ columna: number; fila: number }> | null {
  for (let fila = 1; fila + alto - 1 <= medidas.filas; fila++) {
    for (let columna = 1; columna + ancho - 1 <= medidas.columnas; columna++) {
      const prueba = { columna, fila, ancho, alto };
      if (!elementos.some((o) => cruzan({ ...o, ...prueba }, o))) return { columna, fila };
    }
  }
  return null;
}

/** Agrega una figura de la paleta en el primer lugar libre. Devuelve el estado y la clave del nuevo, o `null` si no hay lugar (o número libre). */
export function agregar(
  estado: EstadoDelEditor,
  opcion: Opcion,
  medidas: MedidasDelSalon,
  idNuevo: string,
): Readonly<{ estado: EstadoDelEditor; clave: string }> | null {
  const huella =
    opcion.clase === "MESA" ? huellaDe(medidas, opcion.tipo, opcion.tamano ?? "") : null;
  if (opcion.clase === "MESA" && huella === null) return null;
  const ancho = huella?.ancho ?? opcion.ancho;
  const alto = huella?.alto ?? opcion.alto;
  const lugar = lugarLibre(estado.elementos, ancho, alto, medidas);
  if (lugar === null) return null;
  const numero = opcion.clase === "MESA" ? numeroLibre(estado.elementos, estado.reservados) : null;
  if (opcion.clase === "MESA" && numero === null) return null;
  const nuevo: Elemento = {
    clave: idNuevo,
    clase: opcion.clase,
    tipo: opcion.tipo,
    tamano: opcion.tamano,
    ...lugar,
    ancho,
    alto,
    numero,
    version: null,
    estado: null,
    conCuenta: false,
  };
  return { estado: { ...estado, elementos: [...estado.elementos, nuevo] }, clave: idNuevo };
}

const cambiar = (
  estado: EstadoDelEditor,
  clave: string,
  hacer: (e: Elemento) => Elemento,
): EstadoDelEditor => ({
  ...estado,
  elementos: estado.elementos.map((e) => (e.clave === clave && !e.conCuenta ? hacer(e) : e)),
});

/** Mueve un elemento a una casilla, sin salirse de la cuadrícula. La mesa con cuenta abierta no se mueve. */
export function mover(
  estado: EstadoDelEditor,
  clave: string,
  columna: number,
  fila: number,
  medidas: MedidasDelSalon,
): EstadoDelEditor {
  return cambiar(estado, clave, (e) => ({
    ...e,
    columna: Math.max(1, Math.min(medidas.columnas - e.ancho + 1, Math.trunc(columna))),
    fila: Math.max(1, Math.min(medidas.filas - e.alto + 1, Math.trunc(fila))),
  }));
}

/** ¿Se puede girar? Solo las figuras que no son cuadradas (el giro intercambia ancho y alto). */
export const sePuedeGirar = (e: Elemento): boolean =>
  e.clase === "FIGURA" && e.ancho !== e.alto && !e.conCuenta;

export function girar(
  estado: EstadoDelEditor,
  clave: string,
  medidas: MedidasDelSalon,
): EstadoDelEditor {
  return cambiar(estado, clave, (e) => {
    if (!sePuedeGirar(e)) return e;
    const girada = { ...e, ancho: e.alto, alto: e.ancho };
    return {
      ...girada,
      columna: Math.max(1, Math.min(medidas.columnas - girada.ancho + 1, e.columna)),
      fila: Math.max(1, Math.min(medidas.filas - girada.alto + 1, e.fila)),
    };
  });
}

/** El largo de una figura alargable: su lado mayor (en horizontal, su ancho). */
export const largoDe = (e: Elemento): number => Math.max(e.ancho, e.alto);

/** Cambia el largo de la barra o la pared en `delta` casillas, dentro de su mínimo y su máximo y de la cuadrícula. */
export function alargar(
  estado: EstadoDelEditor,
  clave: string,
  delta: 1 | -1,
  medidas: MedidasDelSalon,
): EstadoDelEditor {
  return cambiar(estado, clave, (e) => {
    const largo = opcionDe(e)?.largo ?? null;
    if (largo === null) return e;
    const nuevo = largoDe(e) + delta;
    if (nuevo < largo.min || nuevo > largo.max) return e;
    const horizontal = e.ancho >= e.alto;
    const cambiada = horizontal ? { ...e, ancho: nuevo } : { ...e, alto: nuevo };
    return entra(cambiada, medidas) ? cambiada : e;
  });
}

/** Cambia el número de una mesa (entero de 1 a 99; otra cosa no cambia nada). */
export function renumerar(estado: EstadoDelEditor, clave: string, numero: number): EstadoDelEditor {
  if (!Number.isInteger(numero) || numero < 1 || numero > NUMERO_MAXIMO) return estado;
  return cambiar(estado, clave, (e) => (e.clase === "MESA" ? { ...e, numero } : e));
}

/** Quita un elemento: si ya estaba guardado queda anotado para desactivarlo al guardar. La mesa con cuenta abierta no se quita. */
export function quitar(estado: EstadoDelEditor, clave: string): EstadoDelEditor {
  const e = estado.elementos.find((x) => x.clave === clave);
  if (e === undefined || e.conCuenta) return estado;
  return {
    ...estado,
    elementos: estado.elementos.filter((x) => x.clave !== clave),
    quitados:
      e.version === null
        ? estado.quitados
        : [...estado.quitados, { clase: e.clase, id: e.clave, version: e.version }],
  };
}

export type Analisis = Readonly<{
  /** Las claves de lo que se pisa con otra cosa. */
  superpuestos: ReadonlySet<string>;
  /** Las claves de las mesas que repiten número. */
  repetidos: ReadonlySet<string>;
}>;

export function analizar(estado: EstadoDelEditor): Analisis {
  const superpuestos = new Set<string>();
  const repetidos = new Set<string>();
  const { elementos } = estado;
  for (const a of elementos) {
    for (const b of elementos) {
      if (a.clave !== b.clave && cruzan(a, b)) superpuestos.add(a.clave);
      if (a.clave !== b.clave && a.numero !== null && a.numero === b.numero) repetidos.add(a.clave);
    }
    if (a.numero !== null && estado.reservados.includes(a.numero)) repetidos.add(a.clave);
  }
  return { superpuestos, repetidos };
}

const igual = (a: Elemento, b: Elemento): boolean =>
  a.columna === b.columna &&
  a.fila === b.fila &&
  a.ancho === b.ancho &&
  a.alto === b.alto &&
  a.numero === b.numero;

/** Los cambios que hay que mandar al guardar: lo nuevo, lo que cambió de lo guardado y lo quitado. Vacío si no hay nada. */
export function cambiosParaGuardar(
  inicial: EstadoDelEditor,
  actual: EstadoDelEditor,
): readonly Readonly<Record<string, unknown>>[] {
  const antes = new Map(inicial.elementos.map((e) => [e.clave, e] as const));
  const cambios: Record<string, unknown>[] = [];
  for (const e of actual.elementos) {
    const previo = antes.get(e.clave);
    if (e.version === null) {
      cambios.push(
        e.clase === "MESA"
          ? {
              accion: "CREAR_MESA",
              mesaId: e.clave,
              numero: e.numero,
              forma: e.tipo,
              tamano: e.tamano,
              columna: e.columna,
              fila: e.fila,
            }
          : {
              accion: "CREAR",
              figuraId: e.clave,
              tipo: e.tipo,
              columna: e.columna,
              fila: e.fila,
              ancho: e.ancho,
              alto: e.alto,
            },
      );
    } else if (previo !== undefined && !igual(previo, e)) {
      cambios.push(
        e.clase === "MESA"
          ? {
              accion: "CAMBIAR_MESA",
              mesaId: e.clave,
              versionEsperada: e.version,
              numero: e.numero,
              columna: e.columna,
              fila: e.fila,
            }
          : {
              accion: "CAMBIAR",
              figuraId: e.clave,
              versionEsperada: e.version,
              columna: e.columna,
              fila: e.fila,
              ancho: e.ancho,
              alto: e.alto,
            },
      );
    }
  }
  for (const q of actual.quitados) {
    cambios.push(
      q.clase === "MESA"
        ? { accion: "QUITAR_MESA", mesaId: q.id, versionEsperada: q.version }
        : { accion: "QUITAR", figuraId: q.id, versionEsperada: q.version },
    );
  }
  return cambios;
}

export const hayCambios = (inicial: EstadoDelEditor, actual: EstadoDelEditor): boolean =>
  cambiosParaGuardar(inicial, actual).length > 0;

/** Una clave que cambia cuando cambia lo guardado (ids y versiones): con ella la pantalla se arma de nuevo con lo que dejó el servidor. */
export const firmaDelPlano = (plano: PlanoParaElEditor): string =>
  JSON.stringify([
    plano.mesas.map((m) => [m.id, m.version, m.estado]),
    plano.figuras.map((f) => [f.id, f.version]),
  ]);
