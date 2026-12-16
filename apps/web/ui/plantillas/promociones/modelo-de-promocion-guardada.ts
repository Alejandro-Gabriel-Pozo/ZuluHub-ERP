import { lugaresDeLaPromocion, type LugarDelPedido } from "./armado-de-la-promocion";
import {
  estadoInicial,
  type CartaParaArmar,
  type EstadoDeLaPromocion,
  type ListaArmada,
  type PlatoMarcado,
  type ProductoParaArmar,
  type SeccionArmada,
} from "./modelo-de-promocion";

/**
 * De una promoción GUARDADA a lo que la persona marcó para editarla (E8-T10, PR-C2; DEC-CAT-066): la inversa de `lugaresDeLaPromocion`. PURO: sin React ni servidor.
 *
 * La regla que no se rompe: **nunca se pierde contenido en silencio**. Se arma el estado más probable y se comprueba dándolo vuelta: los lugares que saldrían de ese estado tienen que ser EXACTAMENTE
 * los guardados (sin mirar el orden de los lugares, de los platos ni de las medidas, que la pantalla vuelve a poner en el de la carta). Si no coinciden, o si algo no se puede nombrar (un plato que ya no
 * está en la carta de la sucursal, una opción que no es de un grupo de incluidas, un plato fijo sin sección, dos lugares «Elige uno» de la misma sección), devuelve `null`: esa promoción no se
 * abre en «Editar» (sale el mensaje genérico) y su contenido queda como está. Nombre y precio se cargan en el estado y se editan igual que al crear (DEC-CAT-067).
 * Chequeo: `test/web/promocion-guardada.test.ts`.
 */

/** Una promoción como la entrega el servidor para editar (`src/composicion/promociones-web.ts`, que la interfaz no importa): su versión vigente con su número. */
type PlatoGuardado = Readonly<{
  productoId: string;
  varianteOpcionId: string | null;
  medidas: readonly string[];
  opcionIds: readonly string[];
}>;

export type LugarGuardado =
  | Readonly<{
      tipo: "FIJO";
      cantidad: number;
      productoId: string;
      varianteOpcionId: string | null;
    }>
  | Readonly<{
      tipo: "ELECCION_EN_SECCION";
      cantidad: number;
      seccionDeCartaId: string;
      platos: readonly PlatoGuardado[];
    }>
  | Readonly<{
      tipo: "ELECCION_EN_LISTA";
      cantidad: number;
      platos: readonly PlatoGuardado[];
    }>;

export type PromocionGuardada = Readonly<{
  id: string;
  nombre: string;
  /** Texto decimal exacto (nunca `number`); `null` si no tiene precio vigente. */
  precio: string | null;
  /** La fila de precio que se vio (control de versión del precio al guardar); `null` si no tiene. */
  precioId: string | null;
  versionId: string;
  version: number;
  lugares: readonly LugarGuardado[];
}>;

/** El precio guardado («5000.000000») como se escribe en la pantalla («5000.00»); lo que no tiene esa forma queda tal cual. */
export function precioParaMostrar(precio: string | null): string {
  return (precio ?? "").replace(
    /^(\d+)(?:\.(\d*))?$/,
    (_todo, entero: string, decimales: string | undefined) =>
      `${entero}.${(decimales ?? "").replace(/0+$/, "").padEnd(2, "0")}`,
  );
}

const platoMarcado = (
  producto: ProductoParaArmar,
  guardado: PlatoGuardado,
  cantidad: number,
): PlatoMarcado => {
  const medidas =
    guardado.medidas.length > 0
      ? [...guardado.medidas]
      : guardado.varianteOpcionId === null
        ? []
        : [guardado.varianteOpcionId];
  const opciones: Record<string, string> = {};
  for (const opcionId of guardado.opcionIds) {
    const grupo = producto.grupos.find(
      (g) => g.clase === "INCLUIDA" && g.opciones.some((o) => o.id === opcionId),
    );
    // Una opción que no es de un grupo de incluidas queda afuera y la comprobación final lo nota (lo que se guardaría ya no es lo guardado).
    if (grupo !== undefined) opciones[grupo.id] = opcionId;
  }
  return { medidas, opciones, cantidad };
};

const SECCION_NUEVA: SeccionArmada = { entera: false, modo: "uno", cantidad: 1, platos: {} };

/** Los platos de un lugar guardado como se marcan: `null` si alguno no está en la carta. Un plato repetido o una opción que no entra se descubren en la comprobación final. */
function platosMarcados(
  carta: CartaParaArmar,
  platos: readonly PlatoGuardado[],
  cantidad: number,
): Record<string, PlatoMarcado> | null {
  const salida: Record<string, PlatoMarcado> = {};
  for (const guardado of platos) {
    const producto = carta.productos.find((p) => p.id === guardado.productoId);
    if (producto === undefined) return null;
    salida[producto.id] = platoMarcado(producto, guardado, cantidad);
  }
  return salida;
}

type LugarDeSeccion = Exclude<LugarGuardado, Readonly<{ tipo: "ELECCION_EN_LISTA" }>>;

/** El lugar de una sección como un solo plato (fijo, o el primero de su lista): quien lo usa comprueba al final que no había más. */
const comoUnPlato = (lugar: LugarDeSeccion): PlatoGuardado | undefined =>
  lugar.tipo === "FIJO"
    ? {
        productoId: lugar.productoId,
        varianteOpcionId: lugar.varianteOpcionId,
        medidas: [],
        opcionIds: [],
      }
    : lugar.platos[0];

/** La forma que se compara: sin importar el orden de los lugares, de los platos ni de las medidas y opciones. */
function canonico(lugar: LugarDelPedido | LugarGuardado): string {
  const plato = (p: PlatoGuardado) => ({
    productoId: p.productoId,
    varianteOpcionId: p.varianteOpcionId,
    medidas: [...p.medidas].sort(),
    opcionIds: [...p.opcionIds].sort(),
  });
  const ordenados = (platos: readonly PlatoGuardado[]) =>
    platos.map(plato).sort((a, b) => a.productoId.localeCompare(b.productoId));
  // Las claves van en un orden fijo: el mismo contenido tiene que dar el mismo texto venga de donde venga.
  if (lugar.tipo === "FIJO") {
    return JSON.stringify([lugar.tipo, lugar.cantidad, lugar.productoId, lugar.varianteOpcionId]);
  }
  return JSON.stringify([
    lugar.tipo,
    lugar.cantidad,
    lugar.tipo === "ELECCION_EN_SECCION" ? lugar.seccionDeCartaId : null,
    ordenados(lugar.platos).map((p) => [p.productoId, p.varianteOpcionId, p.medidas, p.opcionIds]),
  ]);
}

const mismosLugares = (
  a: readonly (LugarDelPedido | LugarGuardado)[],
  b: readonly (LugarDelPedido | LugarGuardado)[],
): boolean => {
  const x = a.map(canonico).sort();
  const y = b.map(canonico).sort();
  return x.length === y.length && x.every((v, i) => v === y[i]);
};

/** El estado de la pantalla que reproduce la promoción guardada, o `null` si la pantalla no puede representarla sin perder algo. */
export function estadoDeLaPromocionGuardada(
  promocion: PromocionGuardada,
  carta: CartaParaArmar,
): EstadoDeLaPromocion | null {
  const porSeccion = new Map<string, LugarDeSeccion[]>();
  const listas: ListaArmada[] = [];
  for (const lugar of promocion.lugares) {
    if (lugar.tipo === "ELECCION_EN_LISTA") {
      const platos = platosMarcados(carta, lugar.platos, 1);
      if (platos === null) return null;
      listas.push({ cantidad: lugar.cantidad, platos: Object.keys(platos) });
      continue;
    }
    const seccionId =
      lugar.tipo === "FIJO"
        ? carta.productos.find((p) => p.id === lugar.productoId)?.seccionId
        : lugar.seccionDeCartaId;
    // Sin sección (o de una sección que ya no está en la carta) no hay dónde marcarlo: la comprobación final lo rechaza.
    if (typeof seccionId !== "string") return null;
    porSeccion.set(seccionId, [...(porSeccion.get(seccionId) ?? []), lugar]);
  }
  const secciones: Record<string, SeccionArmada> = {};
  for (const [seccionId, lugares] of porSeccion) {
    const unico = lugares.length === 1 ? lugares[0] : undefined;
    if (unico !== undefined && unico.tipo === "ELECCION_EN_SECCION" && unico.platos.length === 0) {
      secciones[seccionId] = { ...SECCION_NUEVA, entera: true, cantidad: unico.cantidad };
    } else if (unico !== undefined) {
      const guardados = unico.tipo === "FIJO" ? [comoUnPlato(unico)] : unico.platos;
      const platos = platosMarcados(
        carta,
        guardados.filter((p) => p !== undefined),
        1,
      );
      if (platos === null) return null;
      secciones[seccionId] = { ...SECCION_NUEVA, cantidad: unico.cantidad, platos };
    } else {
      // Varios lugares de la misma sección: solo «Van todos» (un lugar por plato, cada uno con su cantidad).
      const platos: Record<string, PlatoMarcado> = {};
      for (const lugar of lugares) {
        const uno = comoUnPlato(lugar);
        if (uno === undefined) return null;
        const marcado = platosMarcados(carta, [uno], lugar.cantidad);
        if (marcado === null) return null;
        Object.assign(platos, marcado);
      }
      secciones[seccionId] = { ...SECCION_NUEVA, modo: "todos", platos };
    }
  }
  const estado: EstadoDeLaPromocion = {
    ...estadoInicial(),
    nombre: promocion.nombre,
    precio: precioParaMostrar(promocion.precio),
    secciones,
    listas,
  };
  // La prueba de que no se pierde nada: lo que la pantalla guardaría con este estado es lo que ya estaba guardado.
  return mismosLugares(lugaresDeLaPromocion(estado, carta), promocion.lugares) ? estado : null;
}
