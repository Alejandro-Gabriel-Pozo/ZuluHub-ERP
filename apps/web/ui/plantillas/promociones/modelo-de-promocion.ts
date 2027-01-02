/**
 * El modelo de «Nueva promoción» (E8-T10; maqueta «Armar promoción por secciones», aprobada por el dueño el 15/12/2026): lo que la persona marca (secciones enteras o platos sueltos, con
 * su medida, sus opciones ya decididas y su cantidad) y cómo eso se convierte en los lugares que el servidor guarda. PURO: sin React ni servidor. Qué es válido (que el plato exista, se
 * venda, la medida sea suya, el tope de 20 lugares) lo decide el servidor al guardar: acá solo se arma el pedido y se dice si falta tocar una medida.
 *
 * Cómo se arma cada sección (decisión técnica del grupo «Promociones»; el modelo del servidor ya existía, sin migración):
 *  - «Toda la sección» → un lugar «a elegir» sin lista de platos (los platos con medidas no entran: el servidor lo exige, la maqueta los deja apagados).
 *  - Un plato marcado, sin opciones ya decididas y con a lo sumo una medida → lugar FIJO (con su medida si tiene una).
 *  - Un plato marcado con opciones ya decididas o con dos o más medidas → lugar «a elegir» con una lista de ESE plato («fijo con opción = lista de un plato»): el lugar FIJO no guarda
 *    opciones predefinidas, y con dos o más medidas elige quien vende.
 *  - Dos o más platos «Elige uno» → un lugar «a elegir» con la lista, con la cantidad de la sección.
 *  - Dos o más platos «Van todos» → un lugar por plato, cada uno con su cantidad y una sola medida.
 */

/** La ruta de «Nueva promoción»: se llega por la fila «Promociones» del menú de Catálogo. */
export const RUTA_DE_NUEVA_PROMOCION = "/catalogo/promociones/nueva";

/**
 * Un plato como lo entrega la lectura de la venta rápida (`cargarVentaRapida`; la misma forma, sin importar de dónde venga: la pantalla no importa módulos). Solo lo que esta pantalla usa:
 * su sección, su precio, sus medidas con precio y sus grupos de opciones.
 */
export type ProductoParaArmar = Readonly<{
  id: string;
  nombre: string;
  seccionId: string | null;
  precio: Readonly<
    { tipo: "BASE"; importe: string } | { tipo: "SEGUN_MEDIDA" } | { tipo: "SIN_PRECIO" }
  >;
  variante: Readonly<{
    opciones: readonly Readonly<{ id: string; nombre: string; precio: string }>[];
  }> | null;
  grupos: readonly Readonly<{
    id: string;
    clase: "INCLUIDA" | "ADICIONAL";
    nombre: string;
    opciones: readonly Readonly<{ id: string; nombre: string }>[];
  }>[];
}>;

/** La cantidad de un lugar: de 1 a 9 (`componente_cantidad_ck`; el servidor la vuelve a validar). */
export const CANTIDAD_MINIMA = 1;
export const CANTIDAD_MAXIMA = 9;

export type ModoDeLaSeccion = "uno" | "todos";

/** Un plato marcado dentro de una sección. */
export type PlatoMarcado = Readonly<{
  /** Las medidas tocadas, en el orden de la ficha del producto. */
  medidas: readonly string[];
  /** La opción ya decidida de cada grupo de incluidas (`grupoId` → `opcionId`); un grupo sin clave o con `""` queda sin elegir. */
  opciones: Readonly<Record<string, string>>;
  /** Solo se usa en «Van todos». */
  cantidad: number;
}>;

export type SeccionArmada = Readonly<{
  entera: boolean;
  modo: ModoDeLaSeccion;
  cantidad: number;
  platos: Readonly<Record<string, PlatoMarcado>>;
}>;

/**
 * Un lugar «a elegir» con platos de VARIAS secciones (T10b, DEC-CAT-060): la cantidad y los platos que entran (ids, en el orden en que se marcaron). De 2 a 50 platos; con menos de 2 se manda igual
 * y el servidor dice que el lugar no está completo. Los platos con medidas no entran (el servidor pide saber la medida y esta lista no la pregunta: DEC-CAT-065).
 */
export type ListaArmada = Readonly<{ cantidad: number; platos: readonly string[] }>;

/** Tope de platos de una lista (`componente_candidatos_ck`; el servidor lo vuelve a validar). */
export const MAXIMO_DE_PLATOS_DE_LA_LISTA = 50;

export type EstadoDeLaPromocion = Readonly<{
  nombre: string;
  /** Lo escrito, tal cual: el servidor lo lee como importe. */
  precio: string;
  secciones: Readonly<Record<string, SeccionArmada>>;
  /** Los lugares «a elegir» con platos de varias secciones, en el orden en que se agregaron. */
  listas: readonly ListaArmada[];
}>;

/** Lo que la pantalla sabe de la carta: las secciones y los platos que se ofrecen (los de la venta rápida: el mismo origen, una regla). */
export type CartaParaArmar = Readonly<{
  secciones: readonly Readonly<{ id: string; nombre: string }>[];
  productos: readonly ProductoParaArmar[];
  /** Secciones que además tienen servicios (0426): no se ofrecen, y al marcar la sección entera se avisa. */
  seccionesConServicios?: readonly string[];
}>;

export const estadoInicial = (): EstadoDeLaPromocion => ({
  nombre: "",
  precio: "",
  secciones: {},
  listas: [],
});

const SECCION_VACIA: SeccionArmada = { entera: false, modo: "uno", cantidad: 1, platos: {} };
const PLATO_NUEVO: PlatoMarcado = { medidas: [], opciones: {}, cantidad: 1 };

const acotar = (n: number) => Math.min(CANTIDAD_MAXIMA, Math.max(CANTIDAD_MINIMA, n));

export const platosDeLaSeccion = (carta: CartaParaArmar, seccionId: string) =>
  carta.productos.filter((p) => p.seccionId === seccionId);

const conSeccion = (
  e: EstadoDeLaPromocion,
  seccionId: string,
  cambio: (s: SeccionArmada) => SeccionArmada,
): EstadoDeLaPromocion => ({
  ...e,
  secciones: { ...e.secciones, [seccionId]: cambio(e.secciones[seccionId] ?? SECCION_VACIA) },
});

export const seccionDe = (e: EstadoDeLaPromocion, seccionId: string): SeccionArmada =>
  e.secciones[seccionId] ?? SECCION_VACIA;

/** Un plato marcado de una sección, con lo que se marcó de él. */
export type PlatoConDatos = Readonly<{ producto: ProductoParaArmar; marcado: PlatoMarcado }>;

/** Los platos marcados de una sección, en el orden de la carta. */
export const marcadosDe = (
  e: EstadoDeLaPromocion,
  carta: CartaParaArmar,
  seccionId: string,
): PlatoConDatos[] => {
  const s = seccionDe(e, seccionId);
  return platosDeLaSeccion(carta, seccionId).flatMap((producto) => {
    const marcado = s.platos[producto.id];
    return marcado === undefined ? [] : [{ producto, marcado }];
  });
};

export type EstadoDeLaSeccion = "total" | "parcial" | "nada";

export const estadoDeLaSeccion = (
  e: EstadoDeLaPromocion,
  carta: CartaParaArmar,
  seccionId: string,
): EstadoDeLaSeccion =>
  seccionDe(e, seccionId).entera
    ? "total"
    : marcadosDe(e, carta, seccionId).length > 0
      ? "parcial"
      : "nada";

/** Marca la sección entera, o la suelta (sin platos marcados). */
export const alternarSeccionEntera = (
  e: EstadoDeLaPromocion,
  carta: CartaParaArmar,
  seccionId: string,
): EstadoDeLaPromocion =>
  conSeccion(e, seccionId, (s) =>
    estadoDeLaSeccion(e, carta, seccionId) === "total"
      ? { ...s, entera: false, platos: {} }
      : { ...s, entera: true, platos: {} },
  );

/** Marca o desmarca un plato. Con la sección entera, tocar un plato la deshace: quedan marcados todos los demás que entraban y se saca el tocado. */
export const alternarPlato = (
  e: EstadoDeLaPromocion,
  carta: CartaParaArmar,
  seccionId: string,
  productoId: string,
): EstadoDeLaPromocion =>
  conSeccion(e, seccionId, (s) => {
    if (s.entera) {
      const platos: Record<string, PlatoMarcado> = {};
      for (const p of platosDeLaSeccion(carta, seccionId)) {
        if (p.variante === null && p.id !== productoId) platos[p.id] = PLATO_NUEVO;
      }
      return { ...s, entera: false, platos };
    }
    const { [productoId]: marcado, ...resto } = s.platos;
    return {
      ...s,
      platos: marcado === undefined ? { ...s.platos, [productoId]: PLATO_NUEVO } : resto,
    };
  });

export const fijarModo = (
  e: EstadoDeLaPromocion,
  seccionId: string,
  modo: ModoDeLaSeccion,
): EstadoDeLaPromocion =>
  conSeccion(e, seccionId, (s) => {
    if (modo === "uno") return { ...s, modo };
    // «Van todos»: no hay nada que elegir, cada plato va con una sola medida (la primera que tocó).
    const platos: Record<string, PlatoMarcado> = {};
    for (const [id, p] of Object.entries(s.platos))
      platos[id] = { ...p, medidas: p.medidas.slice(0, 1) };
    return { ...s, modo, platos };
  });

export const cambiarCantidadDeLaSeccion = (
  e: EstadoDeLaPromocion,
  seccionId: string,
  delta: number,
): EstadoDeLaPromocion =>
  conSeccion(e, seccionId, (s) => ({ ...s, cantidad: acotar(s.cantidad + delta) }));

const conPlato = (
  e: EstadoDeLaPromocion,
  seccionId: string,
  productoId: string,
  cambio: (p: PlatoMarcado) => PlatoMarcado,
): EstadoDeLaPromocion => {
  const p = seccionDe(e, seccionId).platos[productoId];
  if (p === undefined) return e;
  return conSeccion(e, seccionId, (s) => ({
    ...s,
    platos: { ...s.platos, [productoId]: cambio(p) },
  }));
};

export const cambiarCantidadDelPlato = (
  e: EstadoDeLaPromocion,
  seccionId: string,
  productoId: string,
  delta: number,
): EstadoDeLaPromocion =>
  conPlato(e, seccionId, productoId, (p) => ({ ...p, cantidad: acotar(p.cantidad + delta) }));

/** Toca una medida: en «Van todos» reemplaza (una sola); si no, suma o saca, siempre en el orden de la ficha del producto. */
export const alternarMedida = (
  e: EstadoDeLaPromocion,
  carta: CartaParaArmar,
  seccionId: string,
  productoId: string,
  medidaId: string,
): EstadoDeLaPromocion => {
  const producto = carta.productos.find((p) => p.id === productoId);
  if (producto === undefined || producto.variante === null) return e;
  const orden = producto.variante.opciones.map((m) => m.id);
  const enTodos =
    seccionDe(e, seccionId).modo === "todos" && marcadosDe(e, carta, seccionId).length >= 2;
  return conPlato(e, seccionId, productoId, (p) => {
    if (enTodos) return { ...p, medidas: [medidaId] };
    const dejan = p.medidas.includes(medidaId)
      ? p.medidas.filter((m) => m !== medidaId)
      : [...p.medidas, medidaId];
    return { ...p, medidas: orden.filter((m) => dejan.includes(m)) };
  });
};

export const fijarOpcion = (
  e: EstadoDeLaPromocion,
  seccionId: string,
  productoId: string,
  grupoId: string,
  opcionId: string,
): EstadoDeLaPromocion =>
  conPlato(e, seccionId, productoId, (p) => ({
    ...p,
    opciones: { ...p.opciones, [grupoId]: opcionId },
  }));

/** Un plato marcado con medidas y ninguna tocada: no se puede guardar. Con la sección entera los platos con medidas no entran, así que no cuentan. */
export const faltaLaMedida = (
  e: EstadoDeLaPromocion,
  seccionId: string,
  producto: ProductoParaArmar,
): boolean => {
  const s = seccionDe(e, seccionId);
  const marcado = s.platos[producto.id];
  return (
    !s.entera && marcado !== undefined && producto.variante !== null && marcado.medidas.length === 0
  );
};

/** Un plato entra en un lugar «a elegir» de varias secciones si no tiene medidas: el lugar no las pregunta. */
export const entraEnLaLista = (producto: ProductoParaArmar): boolean => producto.variante === null;

const conLista = (
  e: EstadoDeLaPromocion,
  indice: number,
  cambio: (l: ListaArmada) => ListaArmada,
): EstadoDeLaPromocion => {
  const lista = e.listas[indice];
  if (lista === undefined) return e;
  return { ...e, listas: e.listas.map((l, i) => (i === indice ? cambio(l) : l)) };
};

/** Suma un lugar «a elegir» vacío al final. */
export const agregarLista = (e: EstadoDeLaPromocion): EstadoDeLaPromocion => ({
  ...e,
  listas: [...e.listas, { cantidad: CANTIDAD_MINIMA, platos: [] }],
});

/** Saca el lugar «a elegir» de esa posición; una posición que no existe no cambia nada. */
export const quitarLista = (e: EstadoDeLaPromocion, indice: number): EstadoDeLaPromocion =>
  e.listas[indice] === undefined ? e : { ...e, listas: e.listas.filter((_, i) => i !== indice) };

/** Marca o desmarca un plato en ese lugar. Un plato que no está en la carta, o que tiene medidas, no entra; con el tope de platos, no se suma otro. */
export const alternarPlatoDeLista = (
  e: EstadoDeLaPromocion,
  carta: CartaParaArmar,
  indice: number,
  productoId: string,
): EstadoDeLaPromocion => {
  const producto = carta.productos.find((p) => p.id === productoId);
  if (producto === undefined || !entraEnLaLista(producto)) return e;
  return conLista(e, indice, (l) => {
    if (l.platos.includes(productoId)) {
      return { ...l, platos: l.platos.filter((id) => id !== productoId) };
    }
    return l.platos.length >= MAXIMO_DE_PLATOS_DE_LA_LISTA
      ? l
      : { ...l, platos: [...l.platos, productoId] };
  });
};

export const cambiarCantidadDeLista = (
  e: EstadoDeLaPromocion,
  indice: number,
  delta: number,
): EstadoDeLaPromocion =>
  conLista(e, indice, (l) => ({ ...l, cantidad: acotar(l.cantidad + delta) }));
