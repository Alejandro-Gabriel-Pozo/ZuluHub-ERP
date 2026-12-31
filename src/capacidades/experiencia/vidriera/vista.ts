import type { ImporteJson } from "../../../primitivas/dinero/importe";
import type {
  VidrieraPublicada,
  FotoDeProducto,
  ProductoPublicado,
} from "../../../puertos/vidriera-publica";
import { ANCHO_DE_LA_FOTO_DE_TARJETA } from "../../activos/proveedores-de-imagen";
import { CARA_POR_DEFECTO, type CaraDeVidriera } from "./caras";
import { COLOR_POR_DEFECTO_DE_LA_CARTA } from "./color-de-la-vidriera";
import { direccionesDeVidriera, slugDeNombre } from "./direccion";
import { modeloEfectivo, type ModeloDeVidriera } from "./modelos";
import { rutaDelLogoServido } from "./logo-publico";
import { rutaDeLaPortadaServida } from "./portada-publica";
import { rutaDeLaFotoDelProducto } from "./foto-publica";
import { enlaceDeLaRed } from "../../../primitivas/texto/redes-de-la-vidriera";
import { temaDeLaCarta, type TemaDeLaCarta } from "./tema-de-la-carta";
import { LARGO_MAXIMO_DEL_NOMBRE_DE_ELECCION } from "../../../primitivas/texto/nombre-de-eleccion";
import { guiaDeLaCarta, type VistaDeGuia } from "./guia";

import { unirConO } from "./unir-con-o";
import {
  familiasParaLaVista,
  type VistaDeFamilia as FamiliaDeLaVista,
} from "./familias-de-la-vista";
import { listaDePreciosDelProducto, type GrupoDePrecios, type ListaDePrecios } from "./precios";

export type { VistaDeGrupoDeGuia, VistaDeGuia, VistaDeOpcionDeGuia } from "./guia";

/**
 * Lo que la pantalla de la carta recibe, ya resuelto (C-2): precios en texto es-AR, direcciones sin ids
 * internos, la guarnición como una línea y la foto con su texto alternativo. Es JSON puro (viaja al navegador)
 * y no trae NINGÚN id de la base: ni de carta, ni de sección, ni de producto (C-12).
 */

export type VistaDeFoto = Readonly<{ direccion: string; alt: string; ancho: number; alto: number }>;

export type VistaDeOpcion = Readonly<{
  nombre: string;
  /** «+ $ 600»; `null` si no cobra (se muestra solo el nombre). */
  recargo: string | null;
  /** Una línea breve de la opción («Tomate y crema»); `null` si el comerciante no la cargó (la opción se lee solo por su nombre). Dueño, 02/12/2026. */
  descripcion: string | null;
}>;

export type VistaDeGrupo = Readonly<{ titulo: string; opciones: readonly VistaDeOpcion[] }>;

/**
 * La guía de opciones de la carta (dueño, 02/12/2026): UNA por empresa, de solo lectura. Llega ya armada: solo las opciones con descripción, sin repetir una opción compartida entre platos,
 * agrupadas por el título del grupo y en orden alfabético. La pantalla no ordena ni decide qué entra. Sin guía (`grupos` vacío) no hay enlace ni fila de índice.
 */
export type VistaDeTamano = Readonly<{ nombre: string; precio: string }>;

export type VistaDeProducto = Readonly<{
  /** `<slug>-<h8>`: la dirección del producto y también su identificador en la página. */
  segmento: string;
  /** Dónde está el producto (`…/<código>/<slug>-<h8>`). */
  href: string;
  /** Ancla de su sección dentro de la carta (para «Ver toda la carta»). */
  seccion: string;
  nombre: string;
  descripcion: string | null;
  agotado: boolean;
  /**
   * «$ 3.300», o «desde $ 3.300» cuando hay más de un precio posible, sin el nombre de la medida (`textoDelPrecioDeLista`; el dueño, 11/12/2026, DEC-CAT-036: antes «desde Chico $ 3.300», regla del 12/11).
   * Siempre está en la lista (D3).
   */
  precioEnLista: string;
  /**
   * El importe exacto que dice `precioEnLista` (texto decimal y moneda, nunca `number`): sale de la MISMA lista de precios en el mismo paso, así los datos estructurados para buscadores
   * (`datos-estructurados.ts`) dicen exactamente el precio visible. `desde` es el mismo «desde» del texto.
   */
  importeDeLista: Readonly<{ importe: ImporteJson; desde: boolean }>;
  /** «Con papas fritas, puré o ensalada», o «Con guarnición a elección» si no entra (§3.1). */
  guarnicion: string | null;
  tamanos: readonly VistaDeTamano[];
  /** Los otros grupos obligatorios (la guarnición incluida), para la tarjeta. */
  obligatorios: readonly VistaDeGrupo[];
  adicionales: readonly VistaDeGrupo[];
  foto: VistaDeFoto | null;
}>;

/** Una familia de la sección que la carta dibuja agrupada (FAM-2c/2d): su nombre, sus productos con el nombre dentro del grupo y su `forma` ya decidida (`formaDeLaFamilia`). */
export type VistaDeFamilia = FamiliaDeLaVista<VistaDeProducto>;

export type VistaDeSeccion = Readonly<{
  /** El ancla: `…/<código>#<slug>` lleva a la sección (§3.3). */
  id: string;
  nombre: string;
  /** TODOS los productos de la sección con su nombre completo (Lista y Cuadrícula los dibujan así). */
  productos: readonly VistaDeProducto[];
  /** Las familias de la sección con al menos dos productos que se ven (por nombre de la familia); ausente = ninguna. Solo el Libro las dibuja agrupadas. */
  familias?: readonly VistaDeFamilia[];
}>;

/**
 * Cómo se ve la carta (V1b): la cara que rige, los colores que salen de ella y del color elegido, y la inicial del nombre para la placa de la cabecera. `tema` es `null` si la carta no eligió
 * nada (ni cara, ni color propio ni de la empresa): se ve como siempre. `logo` es la dirección PROPIA de la carta desde donde se sirve su logo (`/<código>/logo/<versión>.webp`, §5.7.5:
 * la CSP solo deja imágenes propias), o `null` si la carta no cargó uno.
 */
export type VistaDeIdentidad = Readonly<{
  cara: CaraDeVidriera;
  tema: TemaDeLaCarta | null;
  inicial: string;
  logo: string | null;
}>;

/** Los links a las redes de la carta, ya validados y armados (`https://…`); `null` si la carta no cargó esa red. */
export type VistaDeRedes = Readonly<{
  instagram: string | null;
  whatsapp: string | null;
  ubicacion: string | null;
  facebook: string | null;
}>;

/** Los enlaces de las redes de la vista: cada una solo si la carta la cargó; WhatsApp guarda el número y su enlace (`https://wa.me/<número>`) se arma acá, una sola vez (`enlaceDeLaRed`). */
function redesParaLaVista(redes: VidrieraPublicada["redes"]): VistaDeRedes {
  const enlace = (red: Parameters<typeof enlaceDeLaRed>[0], valor: string | null) =>
    valor === null ? null : enlaceDeLaRed(red, valor);
  return {
    instagram: enlace("INSTAGRAM", redes.instagram),
    whatsapp: enlace("WHATSAPP", redes.whatsapp),
    ubicacion: enlace("UBICACION", redes.ubicacion),
    facebook: enlace("FACEBOOK", redes.facebook),
  };
}

export type VistaDeVidriera = Readonly<{
  /** El modelo con el que se dibuja HOY esta visita (`modeloEfectivo`): el elegido solo si su perilla está encendida y el pedido no pide ahorrar datos; si no, Lista. */
  modelo: ModeloDeVidriera;
  nombre: string;
  rubro: string | null;
  lugar: string | null;
  /** La tercera línea de la portada; `null` si no hay (la pantalla decide si la muestra). */
  mensajeDePortada: string | null;
  /**
   * La imagen de la portada del Libro: una dirección PROPIA de la carta (la CSP solo deja imágenes propias, igual que `identidad.logo`), o `null` si no cargó una (la portada
   * se ve sobre el fondo liso). Decisión del dueño, 01/12/2026 (maqueta v4 del Libro).
   */
  portada: string | null;
  /** Los íconos de la barra del Libro: cada uno solo si hay link. */
  redes: VistaDeRedes;
  /** La guía de opciones de la empresa; `{ grupos: [] }` si no hay. */
  guia: VistaDeGuia;
  identidad: VistaDeIdentidad;
  /** La dirección de la carta, para volver a ella desde un producto. */
  hrefDeLaVidriera: string;
  secciones: readonly VistaDeSeccion[];
  totalDeProductos: number;
}>;

/** Hasta dónde llega la línea de guarniciones antes de caer a «a elección» (§3.1). */
export const LARGO_MAXIMO_DE_LA_GUARNICION = 60;

const PUNTO = ".";

/** Agrupa de a tres cifras con punto, de derecha a izquierda: «1234567» → «1.234.567». */
function agruparMiles(entero: string): string {
  return entero.length <= 3
    ? entero
    : `${agruparMiles(entero.slice(0, -3))}${PUNTO}${entero.slice(-3)}`;
}

/**
 * El importe como se lee en una carta argentina (D3): «$ 2.500», con coma y centavos solo si no son cero
 * («$ 2.500,50»). Trabaja sobre el TEXTO decimal, sin pasar por `number`: ni un importe toca coma flotante.
 */
export function formatearImporte(importe: ImporteJson): string {
  const [entero, fraccion] = importe.monto.split(PUNTO) as [string, string?];
  const centavos = fraccion ?? "";
  const simbolo = importe.moneda === "ARS" ? "$" : importe.moneda;
  return `${simbolo} ${agruparMiles(entero)}${/^0*$/.test(centavos) ? "" : `,${centavos}`}`;
}

function minusculaInicial(texto: string): string {
  return texto.charAt(0).toLowerCase() + texto.slice(1);
}

/**
 * «Con papas fritas, puré o ensalada»; si no entra en 60 caracteres, la frase aprobada «Con {grupo} a elección» con el título del grupo en minúscula inicial (dueño, 02/12/2026): «Con guarnición a elección»,
 * «Con salsa a elección». La plantilla es un texto del catálogo (`vidriera.producto.con_a_eleccion`) y llega de afuera: acá no se escribe. Sin plantilla, o con un título vacío o más largo que el máximo del dato
 * (no debería llegar de la base), no hay línea: ante la duda no se inventa un texto.
 */
function lineaDeGuarnicion(
  grupo: GrupoDePrecios,
  plantillaDeAEleccion: string | null,
): string | null {
  const opciones = grupo.opciones.map((o) => minusculaInicial(o.nombre));
  const linea = `Con ${unirConO(opciones)}`;
  if (linea.length <= LARGO_MAXIMO_DE_LA_GUARNICION) return linea;
  const titulo = grupo.titulo.trim();
  if (plantillaDeAEleccion === null || titulo === "") return null;
  if (Array.from(titulo).length > LARGO_MAXIMO_DEL_NOMBRE_DE_ELECCION) return null;
  return plantillaDeAEleccion.replace("{grupo}", () => minusculaInicial(titulo));
}

function grupoParaLaVista(grupo: GrupoDePrecios): VistaDeGrupo {
  return {
    titulo: grupo.titulo,
    opciones: grupo.opciones.map((o) => ({
      nombre: o.nombre,
      recargo: o.recargo === null ? null : `+ ${formatearImporte(o.recargo)}`,
      descripcion: o.descripcion ?? null,
    })),
  };
}

/** La guarnición es el primer grupo obligatorio donde ninguna opción cobra de más (§3.1). */
function guarnicionDe(lista: ListaDePrecios, plantillaDeAEleccion: string | null): string | null {
  const grupo = lista.obligatorios.find((g) => g.opciones.every((o) => o.recargo === null));
  return grupo === undefined ? null : lineaDeGuarnicion(grupo, plantillaDeAEleccion);
}

/**
 * La foto de un producto, servida desde la propia carta (`rutaDeLaFotoDelProducto`, DEC-CAT-044): `armarVidrieraPublicada` ya anuló la foto de una cuenta que la empresa no declaró (o
 * retiró, misma regla que el logo), así que acá solo falta mirar si la empresa la tilda visible (`foto.visible`, aparte del «Ocultar» del producto) y armar la ruta con el segmento de ESTE
 * producto (§3.3, para que dos productos que chocan pidan la foto correcta).
 */
function fotoParaLaVista(
  foto: FotoDeProducto | null,
  nombre: string,
  rutaPublica: string,
  segmento: string,
): VistaDeFoto | null {
  if (foto === null || !foto.visible) return null;
  return {
    direccion: rutaDeLaFotoDelProducto(rutaPublica, segmento, foto.partes.version),
    alt: foto.alt ?? `Foto de ${nombre}`,
    ancho: ANCHO_DE_LA_FOTO_DE_TARJETA,
    alto: Math.round(ANCHO_DE_LA_FOTO_DE_TARJETA * (3 / 4)),
  };
}

/** Un slug por sección, sin repetirse: si dos secciones chocan, la segunda lleva `-2`, la tercera `-3`… */
function anclasDeSecciones(nombres: readonly string[]): readonly string[] {
  const usadas = new Set<string>();
  return nombres.map((nombre) => {
    const base = slugDeNombre(nombre);
    let ancla = base;
    for (let n = 2; usadas.has(ancla); n++) ancla = `${base}-${n}`;
    usadas.add(ancla);
    return ancla;
  });
}

/**
 * LA función que arma el precio que dice la carta de un producto: «$ 3.300», o «desde $ 3.300» cuando hay más de un precio posible (el mínimo exacto, sin `number`). SIN el nombre de la medida: el dueño lo
 * decidió el 11/12/2026 («pruebo de desde sin “chico”», DEC-CAT-036); volver a «desde Chico $ 3.300» es agregar `lista.medidaDeLista` acá, el único lugar (el dato sigue en `ListaDePrecios`).
 */
export function textoDelPrecioDeLista(
  lista: Pick<ListaDePrecios, "desde" | "precioDeLista">,
): string {
  return `${lista.desde ? "desde " : ""}${formatearImporte(lista.precioDeLista)}`;
}

function productoParaLaVista(
  producto: ProductoPublicado,
  lista: ListaDePrecios,
  segmento: string,
  rutaPublica: string,
  seccion: string,
  plantillaDeAEleccion: string | null,
): VistaDeProducto {
  return {
    segmento,
    href: `${rutaPublica}/${segmento}`,
    seccion,
    nombre: producto.nombre,
    descripcion: producto.descripcion,
    agotado: producto.agotado,
    precioEnLista: textoDelPrecioDeLista(lista),
    importeDeLista: { importe: lista.precioDeLista, desde: lista.desde },
    guarnicion: guarnicionDe(lista, plantillaDeAEleccion),
    tamanos: lista.tamanos.map((t) => ({ nombre: t.nombre, precio: formatearImporte(t.precio) })),
    obligatorios: lista.obligatorios.map(grupoParaLaVista),
    adicionales: lista.adicionales.map(grupoParaLaVista),
    foto: fotoParaLaVista(producto.foto, producto.nombre, rutaPublica, segmento),
  };
}

/**
 * Lo que la carta eligió para su aspecto. Elegir cara O color alcanza para que rija un tema; la cara sin elegir es `DIA` y el color sin elegir (propio y de la empresa) es el azul de la maqueta (la marca todavía no aporta su color a la vista). Un color que no sea `#rrggbb` (no debería llegar de la base) deja la carta sin tema: se ve como siempre.
 */
function identidadParaLaVista(vidriera: VidrieraPublicada, rutaPublica: string): VistaDeIdentidad {
  const { cara, colorPropio, colorDeLaEmpresa } = vidriera.identidad;
  const elegido = colorPropio ?? colorDeLaEmpresa;
  const rige = cara ?? CARA_POR_DEFECTO;
  const tema =
    cara === null && elegido === null
      ? null
      : temaDeLaCarta(rige, elegido ?? COLOR_POR_DEFECTO_DE_LA_CARTA);
  return {
    cara: rige,
    tema: tema !== null && tema.ok ? tema.valor : null,
    inicial: Array.from(vidriera.nombre.trim())[0]?.toUpperCase() ?? "",
    logo:
      vidriera.identidad.logo === null
        ? null
        : rutaDelLogoServido(rutaPublica, vidriera.identidad.logo.version),
  };
}

/**
 * Arma la vista de una carta. `rutaPublica` es el camino de la carta en la dirección pública: `/<código>` en
 * el host compartido y `""` en el host dedicado (§3.3); de ella salen todos los enlaces.
 *
 * Un producto cuyo precio no se puede calcular (un dato malo) no se muestra: sin precio, el ítem no es
 * visible ([CAT]); una sección que se queda sin productos tampoco. Las direcciones se arman sobre la carta
 * entera para que dos productos que chocan se alarguen a 12 (§3.3).
 */
export function armarVistaDeVidriera(
  vidriera: VidrieraPublicada,
  rutaPublica: string,
  /** El pedido trae `Save-Data: on`: la carta se dibuja como Lista (§4.4). */
  ahorroDeDatos = false,
  /** La frase «Con {grupo} a elección» del catálogo de textos (`textos.conAEleccion`); sin ella, un producto con demasiadas opciones no lleva línea corta. */
  plantillaDeAEleccion: string | null = null,
): VistaDeVidriera {
  const todos = vidriera.secciones.flatMap((s) => s.productos);
  const direcciones = direccionesDeVidriera(
    vidriera.id,
    todos.map((p) => ({ productoId: p.id, nombre: p.nombre })),
  );
  const anclas = anclasDeSecciones(vidriera.secciones.map((s) => s.nombre));
  let indice = 0;
  const secciones = vidriera.secciones.flatMap((seccion, i): VistaDeSeccion[] => {
    const ancla = anclas[i] as string;
    const porId = new Map<string, VistaDeProducto>();
    const productos = seccion.productos.flatMap((producto): VistaDeProducto[] => {
      const direccion = direcciones[indice++] as { segmento: string };
      const lista = listaDePreciosDelProducto(producto);
      if (!lista.ok) return [];
      const deLaVista = productoParaLaVista(
        producto,
        lista.valor,
        direccion.segmento,
        rutaPublica,
        ancla,
        plantillaDeAEleccion,
      );
      porId.set(producto.id, deLaVista);
      return [deLaVista];
    });
    if (productos.length === 0) return [];
    const familias = familiasParaLaVista(seccion.familias, porId);
    // Sin familias la sección sale exactamente como antes (sin la clave).
    return [
      {
        id: ancla,
        nombre: seccion.nombre,
        productos,
        ...(familias.length === 0 ? {} : { familias }),
      },
    ];
  });
  return {
    modelo: modeloEfectivo({
      elegido: vidriera.identidad.modelo,
      perillasEncendidas: vidriera.perillasDeModelo,
      fotosVisibles: todos.filter((p) => p.foto !== null && p.foto.visible).length,
      ahorroDeDatos,
    }),
    nombre: vidriera.nombre,
    rubro: vidriera.rubro,
    lugar: vidriera.lugar,
    mensajeDePortada: vidriera.mensajeDePortada,
    // La portada se sirve desde la dirección de la propia carta (`/<código>/portada/<versión>.webp`); el lector ya la anuló si su cuenta no está activa.
    portada:
      vidriera.identidad.portada === null
        ? null
        : rutaDeLaPortadaServida(rutaPublica, vidriera.identidad.portada.version),
    redes: redesParaLaVista(vidriera.redes),
    guia: guiaDeLaCarta(todos),
    identidad: identidadParaLaVista(vidriera, rutaPublica),
    hrefDeLaVidriera: rutaPublica === "" ? "/" : rutaPublica,
    secciones,
    totalDeProductos: secciones.reduce((n, s) => n + s.productos.length, 0),
  };
}
