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
type PlatoMarcado = Readonly<{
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

export type EstadoDeLaPromocion = Readonly<{
  nombre: string;
  /** Lo escrito, tal cual: el servidor lo lee como importe. */
  precio: string;
  secciones: Readonly<Record<string, SeccionArmada>>;
}>;

/** Lo que la pantalla sabe de la carta: las secciones y los platos que se ofrecen (los de la venta rápida: el mismo origen, una regla). */
export type CartaParaArmar = Readonly<{
  secciones: readonly Readonly<{ id: string; nombre: string }>[];
  productos: readonly ProductoParaArmar[];
}>;

export const estadoInicial = (): EstadoDeLaPromocion => ({ nombre: "", precio: "", secciones: {} });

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

export const marcadosDe = (e: EstadoDeLaPromocion, carta: CartaParaArmar, seccionId: string) => {
  const s = seccionDe(e, seccionId);
  return platosDeLaSeccion(carta, seccionId).filter((p) => s.platos[p.id] !== undefined);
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
  const orden = producto?.variante?.opciones.map((m) => m.id) ?? [];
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

const gruposIncluidos = (p: ProductoParaArmar) => p.grupos.filter((g) => g.clase === "INCLUIDA");

/** Las opciones ya decididas de un plato (las de grupos de incluidas que existen, sin las «sin elegir»), en el orden de los grupos. */
const opcionesDecididas = (p: ProductoParaArmar, marcado: PlatoMarcado): string[] =>
  gruposIncluidos(p).flatMap((g) => {
    const o = marcado.opciones[g.id];
    return o !== undefined && g.opciones.some((x) => x.id === o) ? [o] : [];
  });

/** El plato tal como lo guarda la promoción. Una sola medida va fija; dos o más las elige quien vende. */
const platoDelPedido = (p: ProductoParaArmar, m: PlatoMarcado) => ({
  productoId: p.id,
  varianteOpcionId: m.medidas.length === 1 ? (m.medidas[0] ?? null) : null,
  opcionIds: opcionesDecididas(p, m),
  medidas: m.medidas.length >= 2 ? [...m.medidas] : [],
});

type PlatoDelPedido = ReturnType<typeof platoDelPedido>;

export type LugarDelPedido =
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
      platos: readonly PlatoDelPedido[];
    }>;

/** Un solo plato con cantidad: fijo si no lleva opciones ni dos o más medidas; si no, una lista de ese plato. */
function lugarDeUnPlato(
  seccionId: string,
  producto: ProductoParaArmar,
  marcado: PlatoMarcado,
  cantidad: number,
): LugarDelPedido {
  const plato = platoDelPedido(producto, marcado);
  if (plato.opcionIds.length === 0 && plato.medidas.length === 0) {
    return {
      tipo: "FIJO",
      cantidad,
      productoId: producto.id,
      varianteOpcionId: plato.varianteOpcionId,
    };
  }
  return { tipo: "ELECCION_EN_SECCION", cantidad, seccionDeCartaId: seccionId, platos: [plato] };
}

/** Los lugares de la promoción, en el orden de las secciones de la carta. Con alguna medida sin tocar devuelve igual lo armado: `sePuedeGuardar` es el que lo frena. */
export function lugaresDeLaPromocion(
  e: EstadoDeLaPromocion,
  carta: CartaParaArmar,
): LugarDelPedido[] {
  const lugares: LugarDelPedido[] = [];
  for (const seccion of carta.secciones) {
    const s = seccionDe(e, seccion.id);
    const marcados = marcadosDe(e, carta, seccion.id);
    if (s.entera) {
      lugares.push({
        tipo: "ELECCION_EN_SECCION",
        cantidad: s.cantidad,
        seccionDeCartaId: seccion.id,
        platos: [],
      });
    } else if (marcados.length === 1 && marcados[0] !== undefined) {
      const [p] = marcados;
      lugares.push(lugarDeUnPlato(seccion.id, p, s.platos[p.id] ?? PLATO_NUEVO, s.cantidad));
    } else if (marcados.length >= 2 && s.modo === "todos") {
      for (const p of marcados) {
        const m = s.platos[p.id] ?? PLATO_NUEVO;
        lugares.push(lugarDeUnPlato(seccion.id, p, m, m.cantidad));
      }
    } else if (marcados.length >= 2) {
      lugares.push({
        tipo: "ELECCION_EN_SECCION",
        cantidad: s.cantidad,
        seccionDeCartaId: seccion.id,
        platos: marcados.map((p) => platoDelPedido(p, s.platos[p.id] ?? PLATO_NUEVO)),
      });
    }
  }
  return lugares;
}

/** Una parte de lo que lleva un renglón de «Así queda»: un plato con sus medidas (nombres) y opciones decididas (nombres). */
export type ParteDelResumen = Readonly<{
  nombre: string;
  medidas: readonly string[];
  opciones: readonly string[];
  faltaLaMedida: boolean;
}>;

export type RenglonDelResumen = Readonly<{
  cantidad: number;
  /** El nombre de la sección o del plato. */
  titulo: string;
  /** «Toda la sección» o «Elige uno»; sin marca, el renglón es un plato que va siempre. */
  marca: "TODA_LA_SECCION" | "ELIGE_UNO" | null;
  partes: readonly ParteDelResumen[];
}>;

const parteDe = (
  e: EstadoDeLaPromocion,
  seccionId: string,
  p: ProductoParaArmar,
): ParteDelResumen => {
  const m = seccionDe(e, seccionId).platos[p.id] ?? PLATO_NUEVO;
  const nombresDeMedidas = (p.variante?.opciones ?? [])
    .filter((o) => m.medidas.includes(o.id))
    .map((o) => o.nombre);
  const nombresDeOpciones = gruposIncluidos(p).flatMap((g) =>
    g.opciones.filter((o) => m.opciones[g.id] === o.id).map((o) => o.nombre),
  );
  return {
    nombre: p.nombre,
    medidas: nombresDeMedidas,
    opciones: nombresDeOpciones,
    faltaLaMedida: faltaLaMedida(e, seccionId, p),
  };
};

/** «Así queda»: lo que lleva la promoción, un renglón por lugar, en el orden de las secciones. */
export function resumenDeLaPromocion(
  e: EstadoDeLaPromocion,
  carta: CartaParaArmar,
): RenglonDelResumen[] {
  const renglones: RenglonDelResumen[] = [];
  for (const seccion of carta.secciones) {
    const s = seccionDe(e, seccion.id);
    const marcados = marcadosDe(e, carta, seccion.id);
    if (s.entera) {
      renglones.push({
        cantidad: s.cantidad,
        titulo: seccion.nombre,
        marca: "TODA_LA_SECCION",
        partes: [],
      });
    } else if (marcados.length === 1 && marcados[0] !== undefined) {
      const parte = parteDe(e, seccion.id, marcados[0]);
      renglones.push({ cantidad: s.cantidad, titulo: parte.nombre, marca: null, partes: [parte] });
    } else if (marcados.length >= 2 && s.modo === "todos") {
      for (const p of marcados) {
        const parte = parteDe(e, seccion.id, p);
        renglones.push({
          cantidad: s.platos[p.id]?.cantidad ?? 1,
          titulo: parte.nombre,
          marca: null,
          partes: [parte],
        });
      }
    } else if (marcados.length >= 2) {
      renglones.push({
        cantidad: s.cantidad,
        titulo: seccion.nombre,
        marca: "ELIGE_UNO",
        partes: marcados.map((p) => parteDe(e, seccion.id, p)),
      });
    }
  }
  return renglones;
}

/** El precio escrito tiene la forma de un importe (el servidor lo vuelve a leer): dígitos con a lo sumo dos decimales, con coma o punto. */
const FORMA_DE_PRECIO = /^\d{1,10}([.,]\d{1,2})?$/;

/** El importe como texto decimal con punto para el servidor (ADR-006); en la pantalla se escribe con coma o punto. */
export const precioParaEnviar = (precio: string): string => precio.trim().replace(",", ".");

export function sePuedeGuardar(e: EstadoDeLaPromocion, carta: CartaParaArmar): boolean {
  if (e.nombre.trim() === "" || !FORMA_DE_PRECIO.test(e.precio.trim())) return false;
  if (lugaresDeLaPromocion(e, carta).length === 0) return false;
  return !carta.secciones.some((s) =>
    platosDeLaSeccion(carta, s.id).some((p) => faltaLaMedida(e, s.id, p)),
  );
}

/** El pedido que va al servidor. Los tres identificadores los genera la pantalla una vez por intento: repetir el envío (clic doble, reintento) no duplica nada. */
export type PedidoDePromocion = Readonly<{
  id: string;
  precioId: string;
  versionId: string;
  nombre: string;
  precio: string;
  componentes: readonly LugarDelPedido[];
}>;

export const pedidoDeLaPromocion = (
  e: EstadoDeLaPromocion,
  carta: CartaParaArmar,
  claves: Readonly<{ id: string; precioId: string; versionId: string }>,
): PedidoDePromocion => ({
  ...claves,
  nombre: e.nombre.trim(),
  precio: precioParaEnviar(e.precio),
  componentes: lugaresDeLaPromocion(e, carta),
});
