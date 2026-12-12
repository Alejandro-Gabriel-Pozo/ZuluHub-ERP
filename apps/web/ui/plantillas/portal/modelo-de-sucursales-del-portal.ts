import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";

/**
 * Las sucursales del portal (tarjeta de la variante A, zona de la B y vista previa): de lo que entrega la composición, lo que se edita y lo que viaja al servidor. Puro: sin React ni servidor. Los textos de
 * cada fila salen del catálogo ya resueltos (a un componente de cliente no se le pasan funciones). Chequeo: `test/web/portal-modelo.test.ts`.
 */

/** Lo que de un portal hace falta para armar sus sucursales (la forma de `PortalDeLaPantalla`). */
export type DelPortal = Readonly<{
  sucursales: readonly SucursalDelPortal[];
  tarjetas: readonly TarjetaDelPortal[];
  zonas: readonly ZonaDelPortal[];
}>;

/** Una sucursal activa que quien mira puede ver, y si su carta está en línea. */
export type SucursalDelPortal = Readonly<{ id: string; nombre: string; cartaEnLinea: boolean }>;

/** Una tarjeta del portal tal como viaja al servidor (y como llega de él). */
export type TarjetaDelPortal = Readonly<{
  sucursalId: string;
  orden: number;
  visible: boolean;
  nombre: string | null;
  telefono: string | null;
  foto: string | null;
}>;

/** Una zona del portal: porcentajes como texto decimal con punto (`"12.50"`), nunca números de coma flotante. */
export type ZonaDelPortal = Readonly<{
  id: string;
  sucursalId: string;
  x: string;
  y: string;
  ancho: string;
  alto: string;
  visible: boolean;
}>;

/** Lo que se edita de UNA sucursal: su tarjeta (variante A) y su zona (variante B). Los porcentajes se escriben con coma decimal. */
export type FilaDeSucursal = Readonly<{
  sucursalId: string;
  nombre: string;
  /** Sin carta en línea no hay tarjeta ni zona: la fila solo avisa «Fuera de línea». */
  enLinea: boolean;
  tarjetaVisible: boolean;
  tarjetaNombre: string;
  tarjetaTelefono: string;
  tarjetaFoto: string;
  /** `null` si la sucursal todavía no tiene zona: el formulario le pone una clave nueva al abrirse. */
  zonaId: string | null;
  zonaVisible: boolean;
  zonaX: string;
  zonaY: string;
  zonaAncho: string;
  zonaAlto: string;
  /** Los nombres de «Subir» y «Bajar» con la sucursal (texto ya resuelto: a un componente de cliente no se le pasan funciones). */
  subir: string;
  bajar: string;
}>;

/** Lo guardado de sucursales que la pantalla no edita (sin carta en línea o fuera de tu alcance): se manda tal cual para no perderlo. */
export type ConservadasDelPortal = Readonly<{
  tarjetas: readonly TarjetaDelPortal[];
  zonas: readonly ZonaDelPortal[];
}>;

/** De texto con punto (`"12.50"`) a como se escribe en pantalla (`"12,50"`). */
const aComa = (t: string): string => t.replace(".", ",");
/** De lo escrito (`"12,5"`) al texto con punto que entiende el servidor; no valida: lo decide el servidor. */
const aPunto = (t: string): string => t.trim().replace(",", ".");

const filaDe = (
  d: DiccionarioResuelto,
  s: SucursalDelPortal,
  t: TarjetaDelPortal | undefined,
  z: ZonaDelPortal | undefined,
): FilaDeSucursal => ({
  sucursalId: s.id,
  nombre: s.nombre,
  enLinea: s.cartaEnLinea,
  tarjetaVisible: t?.visible ?? true,
  tarjetaNombre: t?.nombre ?? "",
  tarjetaTelefono: t?.telefono ?? "",
  tarjetaFoto: t?.foto ?? "",
  zonaId: z?.id ?? null,
  zonaVisible: z?.visible ?? true,
  zonaX: z === undefined ? "" : aComa(z.x),
  zonaY: z === undefined ? "" : aComa(z.y),
  zonaAncho: z === undefined ? "" : aComa(z.ancho),
  zonaAlto: z === undefined ? "" : aComa(z.alto),
  subir: texto(d, "catalogo.seccion.subir", { nombre: s.nombre }),
  bajar: texto(d, "catalogo.seccion.bajar", { nombre: s.nombre }),
});

/** Las filas en el orden de las tarjetas guardadas y, después, las sucursales que todavía no tienen tarjeta en el orden en que llegan. */
export function armarLasFilas(
  portal: DelPortal | null,
  d: DiccionarioResuelto = {},
): readonly FilaDeSucursal[] {
  if (portal === null) return [];
  const tarjetas = new Map(portal.tarjetas.map((t) => [t.sucursalId, t]));
  const zonas = new Map(portal.zonas.map((z) => [z.sucursalId, z]));
  const conTarjeta = portal.sucursales
    .filter((s) => tarjetas.has(s.id))
    .sort((a, b) => (tarjetas.get(a.id)?.orden ?? 0) - (tarjetas.get(b.id)?.orden ?? 0));
  const sinTarjeta = portal.sucursales.filter((s) => !tarjetas.has(s.id));
  return [...conTarjeta, ...sinTarjeta].map((s) =>
    filaDe(d, s, tarjetas.get(s.id), zonas.get(s.id)),
  );
}

/** Lo guardado de sucursales que la pantalla no edita: no entran en las filas con carta en línea. */
export function armarLasConservadas(portal: DelPortal | null): ConservadasDelPortal {
  if (portal === null) return { tarjetas: [], zonas: [] };
  const editables = new Set(portal.sucursales.filter((s) => s.cartaEnLinea).map((s) => s.id));
  return {
    tarjetas: portal.tarjetas.filter((t) => !editables.has(t.sucursalId)),
    zonas: portal.zonas.filter((z) => !editables.has(z.sucursalId)),
  };
}

/**
 * Lo que viaja de las sucursales: UNA tarjeta por sucursal con carta en línea (en el orden de la lista, que es el orden en el portal), una zona por sucursal con algún porcentaje escrito, y lo conservado tal
 * cual. Con la A y con la B se mandan las dos listas completas: cambiar de variante no pierde lo cargado en la otra. Los porcentajes salen con punto; lo que no es un porcentaje válido lo rechaza el servidor.
 */
export function armarElEnvioDeSucursales(
  filas: readonly FilaDeSucursal[],
  conservadas: ConservadasDelPortal,
  idNuevoDeZona: (sucursalId: string) => string,
): Readonly<{ tarjetas: readonly TarjetaDelPortal[]; zonas: readonly ZonaDelPortal[] }> {
  const enLinea = filas.filter((f) => f.enLinea);
  const mayor = Math.max(-1, ...conservadas.tarjetas.map((t) => t.orden));
  return {
    tarjetas: [
      ...enLinea.map((f, i) => ({
        sucursalId: f.sucursalId,
        orden: mayor + 1 + i,
        visible: f.tarjetaVisible,
        nombre: f.tarjetaNombre,
        telefono: f.tarjetaTelefono,
        foto: f.tarjetaFoto,
      })),
      ...conservadas.tarjetas,
    ],
    zonas: [
      ...enLinea
        .filter((f) => [f.zonaX, f.zonaY, f.zonaAncho, f.zonaAlto].some((v) => v.trim() !== ""))
        .map((f) => ({
          id: f.zonaId ?? idNuevoDeZona(f.sucursalId),
          sucursalId: f.sucursalId,
          x: aPunto(f.zonaX),
          y: aPunto(f.zonaY),
          ancho: aPunto(f.zonaAncho),
          alto: aPunto(f.zonaAlto),
          visible: f.zonaVisible,
        })),
      ...conservadas.zonas,
    ],
  };
}

const PORCENTAJE_ESCRITO = /^(\d{1,3})(?:[.,](\d{1,2}))?$/;

/** Un porcentaje escrito, para dibujarlo en la vista previa (el CSS lo toma como texto): `null` si no se puede dibujar. NO decide qué se guarda: eso lo decide el servidor. */
export const porcentajeParaDibujar = (t: string): string | null => {
  const m = PORCENTAJE_ESCRITO.exec(t.trim());
  if (m === null) return null;
  return Number(m[1]) > 100 ? null : `${m[1] ?? ""}${m[2] === undefined ? "" : `.${m[2]}`}`;
};

export type VistaPreviaArmada = Readonly<{
  tarjetas: readonly Readonly<{
    sucursalId: string;
    nombre: string;
    telefono: string;
    foto: string;
  }>[];
  /** Las tarjetas visibles de las sucursales que NO tienen zona dibujada: en la B se ven debajo de la imagen (dueño, 03/12/2026), como en el portal público. */
  tarjetasSinZona: readonly Readonly<{
    sucursalId: string;
    nombre: string;
    telefono: string;
    foto: string;
  }>[];
  zonas: readonly Readonly<{
    sucursalId: string;
    nombre: string;
    izquierda: string;
    arriba: string;
    ancho: string;
    alto: string;
    /** Se pisa con otra zona visible (decisión del dueño, 02/12/2026: solo se marca, no se empuja ni se bloquea el guardado). */
    pisada: boolean;
  }>[];
}>;

/** Un porcentaje ya validado para dibujar (`"12.5"`) en centésimas enteras (`1250`): se compara sin números de coma flotante. */
const aCentesimas = (t: string): number => {
  const [entero = "0", fraccion = ""] = t.split(".");
  return Number(entero) * 100 + Number(fraccion.padEnd(2, "0"));
};

type RectanguloEnCentesimas = Readonly<{ x0: number; y0: number; x1: number; y1: number }>;

/** Dos rectángulos se pisan si comparten un área mayor que cero (tocarse por el borde no cuenta). */
const sePisan = (a: RectanguloEnCentesimas, b: RectanguloEnCentesimas): boolean =>
  a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/** La vista previa: lo visible de las sucursales con carta en línea. Una zona con un porcentaje que no se puede dibujar no sale. */
export function armarLaVistaPrevia(filas: readonly FilaDeSucursal[]): VistaPreviaArmada {
  const enLinea = filas.filter((f) => f.enLinea);
  const zonas = enLinea.flatMap((f) => {
    const izquierda = porcentajeParaDibujar(f.zonaX);
    const arriba = porcentajeParaDibujar(f.zonaY);
    const ancho = porcentajeParaDibujar(f.zonaAncho);
    const alto = porcentajeParaDibujar(f.zonaAlto);
    if (!f.zonaVisible || izquierda === null || arriba === null || ancho === null || alto === null)
      return [];
    const x0 = aCentesimas(izquierda);
    const y0 = aCentesimas(arriba);
    return [
      {
        sucursalId: f.sucursalId,
        nombre: f.nombre,
        izquierda,
        arriba,
        ancho,
        alto,
        caja: { x0, y0, x1: x0 + aCentesimas(ancho), y1: y0 + aCentesimas(alto) },
      },
    ];
  });
  const tarjetas = enLinea
    .filter((f) => f.tarjetaVisible)
    .map((f) => ({
      sucursalId: f.sucursalId,
      nombre: f.tarjetaNombre.trim() === "" ? f.nombre : f.tarjetaNombre.trim(),
      telefono: f.tarjetaTelefono.trim(),
      foto: f.tarjetaFoto.trim(),
    }));
  const conZona = new Set(zonas.map((z) => z.sucursalId));
  return {
    zonas: zonas.map(({ caja, ...z }) => ({
      ...z,
      pisada: zonas.some((o) => o.sucursalId !== z.sucursalId && sePisan(caja, o.caja)),
    })),
    tarjetas,
    tarjetasSinZona: tarjetas.filter((t) => !conZona.has(t.sucursalId)),
  };
}
