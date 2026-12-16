import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";
import {
  faltaLaMedida,
  type ListaArmada,
  marcadosDe,
  platosDeLaSeccion,
  seccionDe,
  type CartaParaArmar,
  type EstadoDeLaPromocion,
  type PlatoConDatos,
  type PlatoMarcado,
  type ProductoParaArmar,
} from "./modelo-de-promocion";

/**
 * El ARMADO de «Nueva promoción» (E8-T10): de lo que la persona marcó (`modelo-de-promocion.ts`) a los lugares que el servidor guarda, al resumen de «Así queda» y al pedido. PURO: sin React
 * ni servidor. La regla de cómo se arma cada sección está en el encabezado de `modelo-de-promocion.ts` (decisión técnica DEC-CAT-062). Qué es válido lo decide el servidor al guardar.
 */

const gruposIncluidos = (p: ProductoParaArmar) => p.grupos.filter((g) => g.clase === "INCLUIDA");

/** Las opciones ya decididas de un plato (las de grupos de incluidas que existen, sin las «sin elegir»), en el orden de los grupos. */
const opcionesDecididas = (p: ProductoParaArmar, marcado: PlatoMarcado): string[] =>
  gruposIncluidos(p).flatMap((g) => {
    const elegida = g.opciones.find((o) => o.id === marcado.opciones[g.id]);
    return elegida === undefined ? [] : [elegida.id];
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
    }>
  | Readonly<{
      /** T10b (DEC-CAT-060): un lugar «a elegir» con platos de varias secciones, sin sección. */
      tipo: "ELECCION_EN_LISTA";
      cantidad: number;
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

/** Los platos de la lista en el orden de la carta (no en el que se marcaron: el pedido no depende de qué se tocó primero); un id que ya no está en la carta no entra. */
const platosDeLaLista = (lista: ListaArmada, carta: CartaParaArmar): ProductoParaArmar[] =>
  carta.productos.filter((p) => lista.platos.includes(p.id));

/** Un plato de un lugar «a elegir» de varias secciones: sin medidas ni opciones decididas (la pantalla no las pregunta ahí). */
const PLATO_DE_LISTA: PlatoMarcado = { medidas: [], opciones: {}, cantidad: 1 };

/** Los lugares de la promoción, en el orden de las secciones de la carta, y al final los «a elegir» con platos de varias secciones. Con alguna medida sin tocar devuelve igual lo armado: `sePuedeGuardar` es el que lo frena. */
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
    } else if (marcados.length === 1) {
      for (const { producto, marcado } of marcados) {
        lugares.push(lugarDeUnPlato(seccion.id, producto, marcado, s.cantidad));
      }
    } else if (marcados.length >= 2) {
      if (s.modo === "todos") {
        for (const { producto, marcado } of marcados) {
          lugares.push(lugarDeUnPlato(seccion.id, producto, marcado, marcado.cantidad));
        }
      } else {
        lugares.push({
          tipo: "ELECCION_EN_SECCION",
          cantidad: s.cantidad,
          seccionDeCartaId: seccion.id,
          platos: marcados.map(({ producto, marcado }) => platoDelPedido(producto, marcado)),
        });
      }
    }
  }
  for (const lista of e.listas) {
    lugares.push({
      tipo: "ELECCION_EN_LISTA",
      cantidad: lista.cantidad,
      platos: platosDeLaLista(lista, carta).map((producto) =>
        platoDelPedido(producto, PLATO_DE_LISTA),
      ),
    });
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
  /** El nombre de la sección o del plato (vacío en el lugar «a elegir»: su nombre es un texto, lo pone la pantalla). */
  titulo: string;
  /** «Toda la sección» o «Elige uno»; sin marca, el renglón es un plato que va siempre. */
  marca: "TODA_LA_SECCION" | "ELIGE_UNO" | "LUGAR_A_ELEGIR" | null;
  partes: readonly ParteDelResumen[];
}>;

const parteDe = (
  e: EstadoDeLaPromocion,
  seccionId: string,
  { producto, marcado }: PlatoConDatos,
): ParteDelResumen => ({
  nombre: producto.nombre,
  medidas:
    producto.variante === null
      ? []
      : producto.variante.opciones
          .filter((o) => marcado.medidas.includes(o.id))
          .map((o) => o.nombre),
  opciones: gruposIncluidos(producto).flatMap((g) =>
    g.opciones.filter((o) => marcado.opciones[g.id] === o.id).map((o) => o.nombre),
  ),
  faltaLaMedida: faltaLaMedida(e, seccionId, producto),
});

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
    } else if (marcados.length === 1) {
      for (const m of marcados) {
        const parte = parteDe(e, seccion.id, m);
        renglones.push({
          cantidad: s.cantidad,
          titulo: parte.nombre,
          marca: null,
          partes: [parte],
        });
      }
    } else if (marcados.length >= 2) {
      if (s.modo === "todos") {
        for (const m of marcados) {
          const parte = parteDe(e, seccion.id, m);
          renglones.push({
            cantidad: m.marcado.cantidad,
            titulo: parte.nombre,
            marca: null,
            partes: [parte],
          });
        }
      } else {
        renglones.push({
          cantidad: s.cantidad,
          titulo: seccion.nombre,
          marca: "ELIGE_UNO",
          partes: marcados.map((m) => parteDe(e, seccion.id, m)),
        });
      }
    }
  }
  for (const lista of e.listas) {
    renglones.push({
      cantidad: lista.cantidad,
      titulo: "",
      marca: "LUGAR_A_ELEGIR",
      partes: platosDeLaLista(lista, carta).map((producto) => ({
        nombre: producto.nombre,
        medidas: [],
        opciones: [],
        faltaLaMedida: false,
      })),
    });
  }
  return renglones;
}

/** El precio escrito tiene la forma de un importe (el servidor lo vuelve a leer): dígitos con a lo sumo dos decimales, con coma o punto. */
const FORMA_DE_PRECIO = /^\d{1,10}([.,]\d{1,2})?$/;

/** El importe como texto decimal con punto para el servidor (ADR-006); en la pantalla se escribe con coma o punto. */
export const precioParaEnviar = (precio: string): string => precio.trim().replace(",", ".");

/** `conNombreYPrecio` es `false` al editar: nombre y precio solo se muestran (guardar cambia únicamente «Qué lleva»). */
export function sePuedeGuardar(
  e: EstadoDeLaPromocion,
  carta: CartaParaArmar,
  conNombreYPrecio = true,
): boolean {
  if (conNombreYPrecio && (e.nombre.trim() === "" || !FORMA_DE_PRECIO.test(e.precio.trim()))) {
    return false;
  }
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

/** El pedido de «Editar»: una versión nueva del contenido de una promoción que ya existe. Nombre y precio no viajan. `versionId` lo genera la pantalla por intento. */
export type PedidoDeEdicion = Readonly<{
  promocionId: string;
  versionId: string;
  versionEsperada: number;
  componentes: readonly LugarDelPedido[];
}>;

export const pedidoDeEdicion = (
  e: EstadoDeLaPromocion,
  carta: CartaParaArmar,
  edicion: Readonly<{ promocionId: string; versionEsperada: number }>,
  versionId: string,
): PedidoDeEdicion => ({
  // Campo por campo: lo que viaja al servidor es solo esto (nunca el estado entero de la pantalla).
  promocionId: edicion.promocionId,
  versionId,
  versionEsperada: edicion.versionEsperada,
  componentes: lugaresDeLaPromocion(e, carta),
});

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

/** Lo único que se mira de un pedido para nombrar un rechazo: sus lugares (sirve el del alta y el de editar). */
type ConLugares = Readonly<{ componentes: readonly LugarDelPedido[] }>;

/** El código público de un rechazo de contenido que dice cuál lugar o plato falla (el servidor manda solo posiciones: DEC-CAT-064). */
const CODIGOS_CON_POSICION: readonly string[] = [
  "CATALOGO_PROMOCION_PLATO_INVALIDO",
  "CATALOGO_PROMOCION_LUGAR_INVALIDO",
];

/** Una posición del rechazo (de 1 a 999, sin ceros a la izquierda): la misma forma que acepta el servidor; cualquier otra cosa es `null`. */
const posicionDelRechazo = (error: ErrorPublico, nombre: string): number | null => {
  const valor = error.parametros?.[nombre];
  return valor !== undefined && /^[1-9][0-9]{0,2}$/.test(valor) ? Number(valor) : null;
};

/** El lugar del pedido al que apunta un rechazo, con su posición entre los lugares «a elegir» de varias secciones (desde 0) y cuántos hay; `null` si no es de esta clase o no existe. */
function lugarDelRechazo(error: ErrorPublico, pedido: ConLugares) {
  if (!CODIGOS_CON_POSICION.includes(error.codigo)) return null;
  const posicion = posicionDelRechazo(error, "lugar");
  const lugar = posicion === null ? undefined : pedido.componentes[posicion - 1];
  if (posicion === null || lugar === undefined) return null;
  const esLista = (c: LugarDelPedido) => c.tipo === "ELECCION_EN_LISTA";
  const dePlatos = lugar.tipo === "FIJO" ? undefined : lugar.platos;
  const platoN = posicionDelRechazo(error, "plato");
  return {
    lugar,
    dePlato: error.codigo === "CATALOGO_PROMOCION_PLATO_INVALIDO",
    plato: platoN === null || dePlatos === undefined ? undefined : dePlatos[platoN - 1],
    cualDeLasListas: pedido.componentes.slice(0, posicion).filter(esLista).length - 1,
    cuantasListas: pedido.componentes.filter(esLista).length,
  };
}

/**
 * El rechazo con los NOMBRES de lo que falla en vez de las posiciones: el ÚNICO lugar donde una posición del pedido (lugar desde 1, plato dentro del lugar desde 1) pasa a nombre, con el mismo
 * pedido que se mandó. Un lugar es el de la sección (su nombre), el plato fijo (el suyo) o el «Lugar a elegir» (con su número si hay más de uno). Si la posición no existe en el pedido o el
 * nombre no está en la carta, devuelve `generico`: nunca un nombre inventado ni un marcador sin llenar. Un error que no es de esta clase pasa tal cual. Chequeo: `test/web/promocion-modelo.test.ts`.
 */
export function rechazoConNombres(
  error: ErrorPublico,
  pedido: ConLugares,
  carta: CartaParaArmar,
  generico: ErrorPublico,
  nombreDelLugarAElegir = "",
): ErrorPublico {
  if (!CODIGOS_CON_POSICION.includes(error.codigo)) return error;
  const donde = lugarDelRechazo(error, pedido);
  if (donde === null) return generico;
  const { lugar } = donde;
  const nombreDelLugar =
    lugar.tipo === "FIJO"
      ? carta.productos.find((p) => p.id === lugar.productoId)?.nombre
      : lugar.tipo === "ELECCION_EN_SECCION"
        ? carta.secciones.find((s) => s.id === lugar.seccionDeCartaId)?.nombre
        : nombreDelLugarAElegir === ""
          ? undefined
          : donde.cuantasListas > 1
            ? `${nombreDelLugarAElegir} ${String(donde.cualDeLasListas + 1)}`
            : nombreDelLugarAElegir;
  if (nombreDelLugar === undefined) return generico;
  if (!donde.dePlato) return { ...error, parametros: { lugar: nombreDelLugar } };
  const nombreDelPlato =
    donde.plato === undefined
      ? undefined
      : carta.productos.find((p) => p.id === donde.plato?.productoId)?.nombre;
  if (nombreDelPlato === undefined) return generico;
  return { ...error, parametros: { lugar: nombreDelLugar, plato: nombreDelPlato } };
}

/** Dónde se marca en rojo lo que falla: la sección (o el «Lugar a elegir» número tal, desde 0) y el plato, si lo hay. */
export type DondeFalla = Readonly<{
  seccionId: string | null;
  lista: number | null;
  productoId: string | null;
}>;

/** Dónde pintar el rechazo: la sección del lugar o el lugar «a elegir», y el plato que falla si el servidor lo dijo. `null` si el rechazo no es de un lugar de este pedido. */
export function dondeFalla(
  error: ErrorPublico,
  pedido: ConLugares,
  carta: CartaParaArmar,
): DondeFalla | null {
  const donde = lugarDelRechazo(error, pedido);
  if (donde === null) return null;
  const { lugar } = donde;
  const productoId = donde.dePlato ? (donde.plato?.productoId ?? null) : null;
  if (lugar.tipo === "ELECCION_EN_LISTA") {
    return { seccionId: null, lista: donde.cualDeLasListas, productoId };
  }
  const seccionId =
    lugar.tipo === "FIJO"
      ? (carta.productos.find((p) => p.id === lugar.productoId)?.seccionId ?? null)
      : lugar.seccionDeCartaId;
  return {
    seccionId,
    lista: null,
    productoId: lugar.tipo === "FIJO" ? lugar.productoId : productoId,
  };
}
