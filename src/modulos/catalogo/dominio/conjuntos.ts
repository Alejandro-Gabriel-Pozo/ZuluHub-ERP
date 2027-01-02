import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type {
  GrupoDeEleccionesId,
  OpcionId,
  ProductoId,
  SeccionDeCartaId,
} from "./identificadores";

/**
 * El contenido de un combo (E8 §3.1, §3.3 y §11): un producto de clase `CONJUNTO` con un solo precio que lleva otros productos, fijos o a elegir. Funciones PURAS, sin
 * base ni reloj: el tipo del contenido, su forma, la validación de cada lugar contra los datos del producto y quién es elegible en un lugar al vender (UNA sola vez: la
 * pantalla, el guardado y la venta usan estas). Lo que necesita la base (que el producto exista, esté activo, su precio vigente, si está oculto en el local) lo lee el
 * caso de uso y lo pasa con estos tipos. La base repite lo esencial en 0181 (DEC-CAT-053, DEC-CAT-054): esto decide antes de escribir y dice por qué.
 */

/** Un lugar entra con cantidad EXACTA (dueño, 16/11/2026: «exactamente N») de 1 a 9 (`componente_cantidad_ck`). */
export const CANTIDAD_MINIMA_DE_COMPONENTE = 1;
export const CANTIDAD_MAXIMA_DE_COMPONENTE = 9;
/**
 * Topes SUPUESTOS de DEC-CAT-054 (los copia la base en 0181: `version_de_conjunto_componentes_ck`, `componente_candidatos_ck`, `candidato_opciones_ck`; una prueba de
 * integración los compara). Previene: un combo que nadie puede mostrar ni cargar en la hoja de venta.
 */
export const MAXIMO_DE_LUGARES = 20;
export const MAXIMO_DE_PLATOS_POR_LISTA = 50;
/** Un lugar con platos de varias secciones (0190, `componente_forma_ck`) lista de 2 a 50 platos: con uno solo no hay nada que elegir y nunca rige «toda la sección». */
export const MINIMO_DE_PLATOS_EN_LISTA_MIXTA = 2;
export const MAXIMO_DE_OPCIONES_PREDEFINIDAS = 20;
/** Las medidas que un plato de lista puede ofrecer para elegir (0189, `candidato_medidas_ck`: 2 a 10; una sola va fija). */
export const MINIMO_DE_MEDIDAS_A_ELEGIR = 2;
export const MAXIMO_DE_MEDIDAS_A_ELEGIR = 10;

/**
 * Un plato de la lista de un lugar «a elegir» (§11): el producto, la medida fijada (si el plato tiene medidas) y las opciones que la promoción predefine. Con
 * `medidas` (0189, dueño 15/12/2026: «cuesta lo mismo con cualquier medida»), el plato ofrece dos o más medidas y el cliente elige una al vender; entonces no lleva
 * medida fijada.
 */
export type PlatoDeLista = Readonly<{
  productoId: ProductoId;
  varianteOpcionId: OpcionId | null;
  opcionIds: readonly OpcionId[];
  /** Las medidas para elegir, en el orden en que se ofrecen; vacía si el plato tiene una sola medida (fija) o ninguna. */
  medidas: readonly OpcionId[];
}>;

export type ComponenteDeConjunto =
  | Readonly<{
      tipo: "FIJO";
      cantidad: number;
      productoId: ProductoId;
      /** La medida fija, opcional: una opción del grupo `VARIANTE` de ESE producto. */
      varianteOpcionId: OpcionId | null;
    }>
  | Readonly<{
      tipo: "ELECCION_EN_SECCION";
      cantidad: number;
      seccionDeCartaId: SeccionDeCartaId;
      /** La lista de platos permitidos, en el orden en que se ofrecen. Vacía: rige toda la sección. */
      platos: readonly PlatoDeLista[];
    }>
  | Readonly<{
      tipo: "ELECCION_EN_LISTA";
      cantidad: number;
      /** 0190: los platos permitidos, de cualquier sección de la carta, en el orden en que se ofrecen: de 2 a 50. Sin sección y sin «toda la sección». */
      platos: readonly PlatoDeLista[];
    }>;

export type ErrorDeContenido =
  | Readonly<{ codigo: "CONJUNTO_SIN_COMPONENTES" }>
  | Readonly<{ codigo: "DEMASIADOS_LUGARES" }>
  | Readonly<{ codigo: "CANTIDAD_INVALIDA"; posicion: number }>
  | Readonly<{ codigo: "DEMASIADOS_PLATOS"; posicion: number }>
  /** 0190: un lugar con platos de varias secciones lista al menos dos platos. */
  | Readonly<{ codigo: "LISTA_CON_POCOS_PLATOS"; posicion: number }>
  | Readonly<{ codigo: "PLATO_REPETIDO"; posicion: number; productoId: ProductoId }>
  | Readonly<{ codigo: "DEMASIADAS_OPCIONES"; posicion: number; productoId: ProductoId }>
  | Readonly<{ codigo: "OPCION_REPETIDA"; posicion: number; productoId: ProductoId }>
  /** 0189: las medidas para elegir son de 2 a 10, sin repetir, y entonces el plato no lleva medida fijada. */
  | Readonly<{ codigo: "MEDIDAS_INVALIDAS"; posicion: number; productoId: ProductoId }>;

/**
 * La FORMA del contenido, sin mirar la base: al menos un lugar y como mucho `MAXIMO_DE_LUGARES`; cada cantidad un ENTERO de 1 a 9; en un lugar a elegir, hasta
 * `MAXIMO_DE_PLATOS_POR_LISTA` platos sin repetir (con platos de varias secciones, al menos `MINIMO_DE_PLATOS_EN_LISTA_MIXTA`) y, por plato, hasta `MAXIMO_DE_OPCIONES_PREDEFINIDAS` opciones sin repetir. La posición de un lugar es su lugar en
 * la lista (desde 1): no se manda. Previene: un combo vacío, con «2,5 gaseosas» o con un plato dos veces en la misma lista.
 */
export function validarContenidoDeConjunto(
  componentes: readonly ComponenteDeConjunto[],
): Resultado<readonly ComponenteDeConjunto[], ErrorDeContenido> {
  if (componentes.length === 0) return err({ codigo: "CONJUNTO_SIN_COMPONENTES" });
  if (componentes.length > MAXIMO_DE_LUGARES) return err({ codigo: "DEMASIADOS_LUGARES" });
  for (const [indice, componente] of componentes.entries()) {
    const posicion = indice + 1;
    const { cantidad } = componente;
    const valida =
      Number.isInteger(cantidad) &&
      cantidad >= CANTIDAD_MINIMA_DE_COMPONENTE &&
      cantidad <= CANTIDAD_MAXIMA_DE_COMPONENTE;
    if (!valida) return err({ codigo: "CANTIDAD_INVALIDA", posicion });
    if (componente.tipo === "FIJO") continue;
    if (componente.platos.length > MAXIMO_DE_PLATOS_POR_LISTA) {
      return err({ codigo: "DEMASIADOS_PLATOS", posicion });
    }
    if (
      componente.tipo === "ELECCION_EN_LISTA" &&
      componente.platos.length < MINIMO_DE_PLATOS_EN_LISTA_MIXTA
    ) {
      return err({ codigo: "LISTA_CON_POCOS_PLATOS", posicion });
    }
    const vistos = new Set<ProductoId>();
    for (const plato of componente.platos) {
      const { productoId } = plato;
      if (vistos.has(productoId)) return err({ codigo: "PLATO_REPETIDO", posicion, productoId });
      vistos.add(productoId);
      if (plato.opcionIds.length > MAXIMO_DE_OPCIONES_PREDEFINIDAS) {
        return err({ codigo: "DEMASIADAS_OPCIONES", posicion, productoId });
      }
      if (new Set(plato.opcionIds).size !== plato.opcionIds.length) {
        return err({ codigo: "OPCION_REPETIDA", posicion, productoId });
      }
      const { medidas } = plato;
      const medidasValidas =
        medidas.length === 0 ||
        (plato.varianteOpcionId === null &&
          medidas.length >= MINIMO_DE_MEDIDAS_A_ELEGIR &&
          medidas.length <= MAXIMO_DE_MEDIDAS_A_ELEGIR &&
          new Set(medidas).size === medidas.length);
      if (!medidasValidas) return err({ codigo: "MEDIDAS_INVALIDAS", posicion, productoId });
    }
  }
  return ok(componentes);
}

/** Lo que hace falta saber de un producto para validarlo como lugar fijo o como plato de lista (lo lee el caso de uso en su transacción). */
export type ProductoParaElCombo = Readonly<{
  productoId: ProductoId;
  /** `true` si es otro combo (clase CONJUNTO): un combo no lleva combos. */
  esConjunto: boolean;
  /** Un servicio (0426): no entra en un combo; ausente, es un bien. */
  esServicio?: boolean;
  activo: boolean;
  /** Clase que vende, con alícuota y sin «falta completar» (`se_vende`). */
  seVende: boolean;
  seccionDeCartaId: SeccionDeCartaId | null;
  /** Los grupos de opciones del producto con sus opciones; la clase llega como texto del grupo. */
  grupos: readonly Readonly<{
    id: GrupoDeEleccionesId;
    clase: string;
    activo: boolean;
    opciones: readonly Readonly<{ id: OpcionId; activa: boolean }>[];
  }>[];
}>;

export type CausaDeComponenteInvalido =
  | "NO_EXISTE"
  | "INACTIVO"
  | "NO_SE_VENDE"
  | "ES_CONJUNTO"
  | "ES_SERVICIO"
  | "TIENE_VARIANTE"
  | "OPCION_NO_ES_TAMANO"
  /** La sección del lugar a elegir no existe o está desactivada (la mira el caso de uso en la base). */
  | "SECCION_NO_EXISTE"
  | "SOLO_SERVICIOS";

export type CausaDeCandidatoInvalido =
  | "NO_EXISTE"
  | "ES_CONJUNTO"
  | "ES_SERVICIO"
  | "NO_SE_VENDE"
  | "NO_ES_DE_LA_SECCION"
  | "MEDIDA_NO_FIJADA"
  | "MEDIDA_INVALIDA";

export type CausaDeOpcionPredefinidaInvalida =
  "NO_ES_DEL_PRODUCTO" | "ES_ADICIONAL" | "GRUPO_REPETIDO";

export type ErrorDeLugar =
  | Readonly<{ codigo: "COMPONENTE_INVALIDO"; posicion: number; causa: CausaDeComponenteInvalido }>
  | Readonly<{
      codigo: "CANDIDATO_INVALIDO";
      posicion: number;
      productoId: ProductoId;
      causa: CausaDeCandidatoInvalido;
    }>
  | Readonly<{
      codigo: "OPCION_PREDEFINIDA_INVALIDA";
      posicion: number;
      productoId: ProductoId;
      causa: CausaDeOpcionPredefinidaInvalida;
    }>;

const varianteActiva = (producto: ProductoParaElCombo) =>
  producto.grupos.find((g) => g.clase === "VARIANTE" && g.activo);

/** ¿La opción es una medida activa del grupo `VARIANTE` activo del producto? */
const esMedidaActiva = (producto: ProductoParaElCombo, opcion: OpcionId): boolean =>
  varianteActiva(producto)?.opciones.some((o) => o.id === opcion && o.activa) === true;

/**
 * El lugar FIJO contra los datos de su producto (§3.3): existe, no es otro combo, está activo, se vende; si tiene medidas, la medida fija es una medida activa de él;
 * si no las tiene, no se fija ninguna. `producto` es `null` si no existe en la empresa (una de otra empresa no se ve).
 */
export function validarLugarFijo(
  posicion: number,
  varianteOpcionId: OpcionId | null,
  producto: ProductoParaElCombo | null,
): Resultado<null, ErrorDeLugar> {
  const falla = (causa: CausaDeComponenteInvalido) =>
    err({ codigo: "COMPONENTE_INVALIDO" as const, posicion, causa });
  if (producto === null) return falla("NO_EXISTE");
  if (producto.esConjunto) return falla("ES_CONJUNTO");
  if (producto.esServicio === true) return falla("ES_SERVICIO");
  if (!producto.activo) return falla("INACTIVO");
  if (!producto.seVende) return falla("NO_SE_VENDE");
  if (varianteOpcionId === null) {
    return varianteActiva(producto) === undefined ? ok(null) : falla("TIENE_VARIANTE");
  }
  return esMedidaActiva(producto, varianteOpcionId) ? ok(null) : falla("OPCION_NO_ES_TAMANO");
}

/**
 * Un plato de la lista de un lugar «a elegir» contra los datos de su producto (§11.2): existe, no es otro combo, se vende, es de la sección del lugar (`seccion` es
 * `null` en un lugar con platos de varias secciones, 0190: cualquier sección de la carta de la empresa); con medidas,
 * la medida fijada es una medida activa de él (sin medida fijada no entra: S-5); sin medidas, no se fija ninguna. Cada opción predefinida es de un grupo `INCLUIDA` de
 * ESE producto (nunca `ADICIONAL`: PP-3, sin recargos dentro del combo) y a lo sumo una por grupo. Un plato inactivo SÍ se puede guardar en la lista (se pausa y
 * se activa a mano: menú ejecutivo, §11.6): lo saca de lo elegible `elegiblesDeLugar`, al vender.
 */
export function validarPlatoDeLista(
  posicion: number,
  seccion: SeccionDeCartaId | null,
  plato: PlatoDeLista,
  producto: ProductoParaElCombo | null,
): Resultado<null, ErrorDeLugar> {
  const { productoId } = plato;
  const falla = (causa: CausaDeCandidatoInvalido) =>
    err({ codigo: "CANDIDATO_INVALIDO" as const, posicion, productoId, causa });
  if (producto === null) return falla("NO_EXISTE");
  if (producto.esConjunto) return falla("ES_CONJUNTO");
  if (producto.esServicio === true) return falla("ES_SERVICIO");
  if (!producto.seVende) return falla("NO_SE_VENDE");
  if (seccion !== null && producto.seccionDeCartaId !== seccion) {
    return falla("NO_ES_DE_LA_SECCION");
  }
  if (plato.medidas.length > 0) {
    // 0189: cada medida para elegir es una medida activa de él.
    if (!plato.medidas.every((m) => esMedidaActiva(producto, m))) return falla("MEDIDA_INVALIDA");
  } else if (plato.varianteOpcionId === null) {
    if (varianteActiva(producto) !== undefined) return falla("MEDIDA_NO_FIJADA");
  } else if (!esMedidaActiva(producto, plato.varianteOpcionId)) {
    return falla("MEDIDA_INVALIDA");
  }
  const grupos = new Set<GrupoDeEleccionesId>();
  for (const opcion of plato.opcionIds) {
    const opcionInvalida = (causa: CausaDeOpcionPredefinidaInvalida) =>
      err({ codigo: "OPCION_PREDEFINIDA_INVALIDA" as const, posicion, productoId, causa });
    const grupo = producto.grupos.find((g) => g.opciones.some((o) => o.id === opcion));
    if (grupo === undefined) return opcionInvalida("NO_ES_DEL_PRODUCTO");
    if (grupo.clase !== "INCLUIDA") return opcionInvalida("ES_ADICIONAL");
    if (grupos.has(grupo.id)) return opcionInvalida("GRUPO_REPETIDO");
    grupos.add(grupo.id);
  }
  return ok(null);
}

/** Lo que hace falta saber de un producto, en una sucursal y ahora, para decidir si se puede elegir en un lugar al vender. */
export type CandidatoDeLugar = Readonly<{
  productoId: ProductoId;
  esConjunto: boolean;
  /** Un servicio (0426): no se elige en una promoción, tampoco por su sección entera; ausente, es un bien. */
  esServicio?: boolean;
  activo: boolean;
  seVende: boolean;
  seccionDeCartaId: SeccionDeCartaId | null;
  /** Las medidas activas de su variante activa que tienen precio vigente en la sucursal (vacía si no tiene medidas). */
  medidasConPrecio: readonly OpcionId[];
  /** `true` si tiene una variante activa (entonces el precio lo da cada medida). */
  tieneMedidas: boolean;
  /** Sin medidas: si el producto tiene precio vigente en la sucursal (D175, punto 6: el que no tiene precio no entra). */
  conPrecioVigente: boolean;
  /** Oculto en esa sucursal, por la empresa o por el local (DDD:91 c, «Agotado» → «Ocultar»): no se ofrece. */
  oculto: boolean;
}>;

/** Un elegible: el producto y la medida con que entra (la fijada por la lista, o ninguna). */
export type Elegible = Readonly<{ productoId: ProductoId; varianteOpcionId: OpcionId | null }>;

/**
 * Quién es elegible en un lugar «a elegir» al vender (E8 §3.3 y §11.2): el producto no es otro combo, está activo, se vende, es de la sección del lugar (`seccion` es
 * `null` en un lugar con platos de varias secciones, 0190: ahí rige solo la lista, y sin lista no es elegible NADIE, nunca «toda la sección»), no está oculto en la sucursal y tiene precio (el suyo, o el de la medida fijada). Sin lista: rige la sección, en el orden de `candidatos`, y un producto con medidas NO
 * entra (S-5). Con lista: solo esos platos, en el orden de la lista; uno con medidas entra con la medida fijada si es una medida activa con precio, o una vez
 * por cada medida para elegir que tenga precio (0189); uno que hoy no tiene medidas entra solo si la lista no le fijó ninguna. Un candidato que la lista nombra
 * pero no llega (no existe, de otra empresa) no entra.
 * Previene: ofrecer al vender lo que la promoción no incluye, lo oculto o lo que no tiene precio para repartir.
 */
export function elegiblesDeLugar(
  seccion: SeccionDeCartaId | null,
  platos: readonly PlatoDeLista[],
  candidatos: readonly CandidatoDeLugar[],
): Elegible[] {
  const vendible = (c: CandidatoDeLugar) =>
    !c.esConjunto &&
    c.esServicio !== true &&
    c.activo &&
    c.seVende &&
    !c.oculto &&
    (seccion === null || c.seccionDeCartaId === seccion);
  if (platos.length === 0) {
    if (seccion === null) return [];
    return candidatos
      .filter((c) => vendible(c) && !c.tieneMedidas && c.conPrecioVigente)
      .map((c) => ({ productoId: c.productoId, varianteOpcionId: null }));
  }
  const porId = new Map(candidatos.map((c) => [c.productoId, c]));
  const salida: Elegible[] = [];
  for (const plato of platos) {
    const c = porId.get(plato.productoId);
    if (c === undefined || !vendible(c)) continue;
    // 0189: con medidas para elegir, un elegible por cada una que tenga precio; si no, la medida fijada (o ninguna).
    const ofrecidas = plato.medidas.length > 0 ? plato.medidas : [plato.varianteOpcionId];
    for (const medida of ofrecidas) {
      const conPrecio = c.tieneMedidas
        ? c.medidasConPrecio.some((m) => m === medida)
        : medida === null && c.conPrecioVigente;
      if (conPrecio) salida.push({ productoId: c.productoId, varianteOpcionId: medida });
    }
  }
  return salida;
}
