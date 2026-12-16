import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";
import {
  faltaLaMedida,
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

/** El código público de un rechazo de contenido que dice cuál lugar o plato falla (el servidor manda solo posiciones: DEC-CAT-064). */
const CODIGOS_CON_POSICION: readonly string[] = [
  "CATALOGO_PROMOCION_PLATO_INVALIDO",
  "CATALOGO_PROMOCION_LUGAR_INVALIDO",
];

/**
 * El rechazo con los NOMBRES de lo que falla en vez de las posiciones: el ÚNICO lugar donde una posición del pedido (lugar desde 1, plato dentro del lugar desde 1) pasa a nombre, con el mismo
 * pedido que se mandó. Un lugar es el de la sección (su nombre) o el plato fijo (el suyo). Si la posición no existe en el pedido o el nombre no está en la carta, devuelve `generico`: nunca un
 * nombre inventado ni un marcador sin llenar. Un error que no es de esta clase pasa tal cual. Chequeo: `test/web/promocion-modelo.test.ts`.
 */
export function rechazoConNombres(
  error: ErrorPublico,
  pedido: PedidoDePromocion,
  carta: CartaParaArmar,
  generico: ErrorPublico,
): ErrorPublico {
  if (!CODIGOS_CON_POSICION.includes(error.codigo)) return error;
  const posicion = (nombre: string): number | null => {
    const valor = error.parametros?.[nombre];
    return valor !== undefined && /^[1-9][0-9]{0,2}$/.test(valor) ? Number(valor) : null;
  };
  const lugarN = posicion("lugar");
  const lugar = lugarN === null ? undefined : pedido.componentes[lugarN - 1];
  if (lugar === undefined) return generico;
  const nombreDelLugar =
    lugar.tipo === "FIJO"
      ? carta.productos.find((p) => p.id === lugar.productoId)?.nombre
      : carta.secciones.find((s) => s.id === lugar.seccionDeCartaId)?.nombre;
  if (nombreDelLugar === undefined) return generico;
  if (error.codigo === "CATALOGO_PROMOCION_LUGAR_INVALIDO") {
    return { ...error, parametros: { lugar: nombreDelLugar } };
  }
  const platoN = posicion("plato");
  const plato = platoN === null || lugar.tipo === "FIJO" ? undefined : lugar.platos[platoN - 1];
  const nombreDelPlato =
    plato === undefined
      ? undefined
      : carta.productos.find((p) => p.id === plato.productoId)?.nombre;
  if (nombreDelPlato === undefined) return generico;
  return { ...error, parametros: { lugar: nombreDelLugar, plato: nombreDelPlato } };
}
