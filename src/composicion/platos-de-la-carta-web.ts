import { z } from "zod";
import { armarDestino, direccionCanonica } from "../capacidades/activos/direccion-externa";
import { ANCHO_DE_LA_FOTO_DE_TARJETA } from "../capacidades/activos/proveedores-de-imagen";
import type { MemoriaDeLogos } from "../capacidades/activos/memoria-de-logos";
import { errorDeCodigo, type Respuesta } from "../capacidades/experiencia/respuesta";
import {
  EXTENSION_DE_LOGO_SERVIDO,
  versionDeLaRuta,
} from "../capacidades/experiencia/vidriera/logo-publico";
import { textoDelPrecioDeLista } from "../capacidades/experiencia/vidriera/vista";
import type { ContextoOperativo } from "../contexto/contexto";
import {
  listaDePreciosParaLaCarta,
  ocultoPor,
  renglonesDeSeccion,
  renglonesEnSuOrden,
  type ConsultasDeCatalogo,
  type PlatosDeLaCartaLeidos,
  type Renglon,
} from "../modulos/catalogo/publico";
import type { CasosDeUsoDeCarta } from "../modulos/vidriera/publico";
import { sucursalId } from "../primitivas/identificadores/marca";
import { err, ok } from "../primitivas/resultado/resultado";
import type { ImagenesExternas } from "../puertos/imagenes-externas";
import { aRespuestaDeExcepcion, errorAPublico, type DependenciasDeRespuesta } from "./a-respuesta";
import {
  entradaDeEditarFotoDeProducto,
  leerElPedidoDeLaFoto,
} from "./entradas-de-ficha-de-producto";
import { entero, identificador, leer } from "./entradas-de-facturacion-lectura";
import { traducirErrorDeCatalogo } from "./errores-de-catalogo";

/**
 * Los platos de «Carta en línea» por secciones (DEC-CAT-048; maqueta «Carta en línea con secciones» v2): los chips de las secciones con su cantidad, la lista de una sección en su orden con la
 * foto, el precio y si está oculto, moverlos con ↑/↓, guardar su foto y la miniatura. Vive acá, y no en `apps/web`, para probarse con la base real sin levantar Next. Ninguna regla de negocio nueva:
 * lo que hay en cada sección, el orden que se ve, el precio y lo oculto salen de las reglas ÚNICAS del catálogo (`renglonesDeSeccion`, `renglonesEnSuOrden`, `listaDePreciosParaLaCarta` y su texto
 * `textoDelPrecioDeLista`, `ocultoPor`); mover es `ordenarRenglonesDeSeccion` y la foto es `editarFotoDeProducto`, los dos de carta.
 *
 * Reglas que cumple (cada una con su prueba en `platos-de-la-carta-web.test.ts` y `test/integracion/platos-de-la-carta-web.test.ts`):
 *  - **El permiso es de la consulta y del caso de uso.** Ver exige `productos.ver`; mover y la foto, `productos.editar` con alcance sobre todas las sucursales, dentro de su transacción. Acá no se
 *    decide ningún permiso (y la pantalla no lo replica: el servidor rechaza con el genérico).
 *  - **La empresa y la persona las pone el servidor.** El pedido no las trae. Una sección o un producto de otra empresa es indistinguible de uno que no existe: el genérico.
 *  - **Mover pide un ESTADO, no un paso.** Lleva la lista como la vio la persona y la versión de su orden; el servidor recibe la lista entera ya movida. El doble toque manda dos veces la MISMA lista
 *    con la misma versión: la segunda es «ya estaba» (sin escribir ni auditar). Dos personas a la vez: la segunda trae una versión vieja y el caso de uso la rechaza entera (el genérico), sin dejar
 *    un orden roto. Una lista que ya no coincide con la sección (alguien agregó o quitó un plato) también se rechaza.
 *  - **Los sin sección no se ordenan** (decisión del 16/11/2026: sin sección, nada se ordena): se listan sin versión del orden.
 *  - **Nada de más sale.** De una sección, su id, nombre y cantidad; de un renglón, lo que la fila y la hoja muestran. Una foto de una cuenta que no está activa no se muestra.
 */

export type DependenciasDePlatosDeLaCartaWeb = Readonly<{
  casosDeUso: () => Pick<CasosDeUsoDeCarta, "ordenarRenglonesDeSeccion" | "editarFotoDeProducto">;
  consultas: () => Pick<ConsultasDeCatalogo, "verPlatosDeLaCarta" | "verProducto">;
  respuesta: DependenciasDeRespuesta;
  traedorDeImagen: () => Pick<ImagenesExternas, "traerImagenDelPortal">;
  memoriaDeImagenes: () => MemoriaDeLogos;
}>;

/** La foto de un plato: la dirección guardada (la que muestra el campo) y la miniatura servida desde la app (`null` si su cuenta no está activa: no se puede traer). */
export type FotoDeLaPantalla = Readonly<{ direccion: string; miniatura: string | null }>;

export type RenglonDeLaPantalla =
  | Readonly<{ tipo: "FAMILIA"; id: string; nombre: string }>
  | Readonly<{
      tipo: "PRODUCTO";
      id: string;
      nombre: string;
      /** La versión del producto: la que lleva guardar la foto. */
      version: number;
      /** «$ 3.300» / «desde $ 3.300» (DEC-CAT-036); `null` = sin precio para la carta de esta sucursal. */
      precio: string | null;
      /** Oculto en la sucursal de la carta o en toda la empresa. */
      oculto: boolean;
      foto: FotoDeLaPantalla | null;
      fotoVisible: boolean;
    }>;

export type PlatosParaLaPantalla = Readonly<{
  /** Las secciones ACTIVAS en el orden de la carta, cada una con cuántos renglones tiene. */
  secciones: readonly Readonly<{ id: string; nombre: string; cantidad: number }>[];
  /** Cuántos platos no tienen sección. */
  sinSeccion: number;
  /** La parte elegida: una sección (con la versión de su orden) o los sin sección (`seccionId` y `versionDelOrden` en `null`); `null` si no se eligió ninguna o la elegida no existe. */
  elegida: Readonly<{
    seccionId: string | null;
    versionDelOrden: number | null;
    renglones: readonly RenglonDeLaPantalla[];
  }> | null;
}>;

const GENERICO = errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA");

const conError = (error: unknown, d: DependenciasDePlatosDeLaCartaWeb): Respuesta<never> => ({
  ok: false,
  error: errorAPublico(traducirErrorDeCatalogo(error), d.respuesta),
});

/** La miniatura de un plato servida desde la app (la CSP no deja imágenes de otro sitio): `/catalogo/carta-en-linea/foto/<producto>/<versión>.webp`. */
export const rutaDeLaFotoDelPlato = (productoId: string, version: string): string =>
  `/catalogo/carta-en-linea/foto/${encodeURIComponent(productoId)}/${encodeURIComponent(version)}${EXTENSION_DE_LOGO_SERVIDO}`;

/** Los renglones de una sección en el orden en que se ven (la misma lista que reordena `ordenarRenglonesDeSeccion`). */
function renglonesDe(leidos: PlatosDeLaCartaLeidos, seccionId: string): readonly Renglon[] {
  const orden = leidos.secciones.find((s) => s.id === seccionId)?.orden ?? null;
  const alfabeticos = renglonesDeSeccion(seccionId, leidos.platos, leidos.familias);
  const lugares = new Map<string, number | null>([
    ...leidos.platos.map((p) => [`PRODUCTO:${p.id}`, p.orden] as const),
    ...leidos.familias.map((f) => [`FAMILIA:${f.id}`, f.orden] as const),
  ]);
  return renglonesEnSuOrden(
    orden?.modo ?? "ALFABETICO",
    alfabeticos,
    (r) => lugares.get(`${r.tipo}:${r.id}`) ?? null,
  );
}

function productoDeLaPantalla(
  leidos: PlatosDeLaCartaLeidos,
  carta: string,
  productoId: string,
): RenglonDeLaPantalla | null {
  const plato = leidos.platos.find((p) => p.id === productoId);
  const paraLaCarta = leidos.paraLaCarta.find((p) => p.id === productoId);
  if (plato === undefined || paraLaCarta === undefined) return null;
  const lista = listaDePreciosParaLaCarta(paraLaCarta);
  const foto = paraLaCarta.foto;
  return {
    tipo: "PRODUCTO",
    id: plato.id,
    nombre: plato.nombre,
    version: plato.version,
    precio: lista === null ? null : textoDelPrecioDeLista(lista),
    oculto:
      ocultoPor(
        leidos.ocultos
          .filter((o) => o.productoId === plato.id)
          .map((o) => ({
            oculto: true,
            sucursalId: o.sucursalId === null ? null : sucursalId(o.sucursalId),
          })),
        sucursalId(carta),
      ) !== null,
    foto:
      foto === null
        ? null
        : {
            direccion: direccionCanonica(foto),
            miniatura: armarDestino(foto, ANCHO_DE_LA_FOTO_DE_TARJETA, leidos.cuentasDeImagen).ok
              ? rutaDeLaFotoDelPlato(plato.id, foto.version)
              : null,
          },
    fotoVisible: paraLaCarta.fotoVisible,
  };
}

/**
 * Los chips y, si se pidió una, la lista de una parte de la carta de la sucursal: `seccionId` una sección, `null` los sin sección, ausente ninguna. Una sección que no es una activa de la empresa
 * no trae lista (`elegida` en `null`). Es una LECTURA: no escribe ni audita.
 */
export async function verLosPlatos(
  d: DependenciasDePlatosDeLaCartaWeb,
  contexto: ContextoOperativo,
  entrada: Readonly<{ sucursalId: string; seccionId?: string | null }>,
): Promise<Respuesta<PlatosParaLaPantalla>> {
  try {
    const leido = await d.consultas().verPlatosDeLaCarta(contexto, entrada);
    if (!leido.ok) return conError(leido.error, d);
    const leidos = leido.valor;
    const activas = leidos.secciones.filter((s) => s.activa);
    const pedida = entrada.seccionId;
    const seccion = activas.find((s) => s.id === pedida);
    let elegida: PlatosParaLaPantalla["elegida"] = null;
    if (pedida === null) {
      elegida = {
        seccionId: null,
        versionDelOrden: null,
        renglones: leidos.platos
          .filter((p) => p.seccionId === null)
          .flatMap((p) => productoDeLaPantalla(leidos, entrada.sucursalId, p.id) ?? []),
      };
    } else if (seccion !== undefined) {
      elegida = {
        seccionId: seccion.id,
        versionDelOrden: seccion.orden?.version ?? null,
        renglones: renglonesDe(leidos, seccion.id).flatMap((r) =>
          r.tipo === "FAMILIA"
            ? [{ tipo: "FAMILIA" as const, id: r.id, nombre: r.nombre }]
            : (productoDeLaPantalla(leidos, entrada.sucursalId, r.id) ?? []),
        ),
      };
    }
    return {
      ok: true,
      dato: {
        secciones: activas.map((s) => ({
          id: s.id,
          nombre: s.nombre,
          cantidad: renglonesDe(leidos, s.id).length,
        })),
        sinSeccion: leidos.platos.filter((p) => p.seccionId === null).length,
        elegida,
      },
    };
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

const RENGLON = z.object({ tipo: z.enum(["PRODUCTO", "FAMILIA"]), id: identificador });
const FORMA_DEL_MOVIMIENTO = z.object({
  seccionId: identificador,
  versionDelOrden: entero,
  /** La lista como la vio la persona (la liga la página), de 1 a 1000 renglones (el tope del caso de uso). */
  renglones: z.array(RENGLON).min(1).max(1000),
  posicion: entero,
  hacia: z.enum(["SUBIR", "BAJAR"]),
});

/**
 * Mueve un renglón un lugar (↑/↓) dentro de su sección: arma la lista entera con ese cambio y la manda a `ordenarRenglonesDeSeccion` en «A mano», con la versión del orden que la persona vio.
 * Un movimiento imposible (el primero hacia arriba, el último hacia abajo, una posición fuera de la lista) es el genérico sin tocar nada. Ver las reglas arriba.
 */
export async function moverElRenglon(
  d: DependenciasDePlatosDeLaCartaWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ yaEstaba: boolean }>>> {
  const pedido = leer(FORMA_DEL_MOVIMIENTO, crudo);
  if (!pedido.ok) return { ok: false, error: GENERICO };
  const { seccionId, versionDelOrden, renglones, posicion, hacia } = pedido.valor;
  const destino = hacia === "SUBIR" ? posicion - 1 : posicion + 1;
  const movido = renglones[posicion];
  const otro = renglones[destino];
  if (movido === undefined || otro === undefined) return { ok: false, error: GENERICO };
  const nuevos = renglones.map((r, i) => (i === posicion ? otro : i === destino ? movido : r));
  try {
    const hecho = await d.casosDeUso().ordenarRenglonesDeSeccion(contexto, {
      seccionId,
      versionDelOrdenEsperada: versionDelOrden,
      modo: "A_MANO",
      renglones: nuevos,
    });
    return hecho.ok
      ? { ok: true, dato: { yaEstaba: hecho.valor.yaEstaba } }
      : conError(hecho.error, d);
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

/**
 * Guarda la foto de un plato desde su hoja (DEC-CAT-044): los mismos campos y la misma lectura que la ficha del producto (`leerElPedidoDeLaFoto`: ausente conserva, vacía la quita, una dirección que
 * no es de Cloudinary es el genérico) y el mismo caso de uso (`editarFotoDeProducto`), con la versión del producto que la persona vio. Repetir lo ya guardado no escribe ni audita.
 */
export async function guardarLaFotoDelPlato(
  d: DependenciasDePlatosDeLaCartaWeb,
  contexto: ContextoOperativo,
  ligado: Readonly<{ productoId: string; versionEsperada: number }>,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ version: number }>>> {
  const producto = leer(z.object({ productoId: identificador, versionEsperada: entero }), ligado);
  const pedido = leerElPedidoDeLaFoto(crudo);
  if (!producto.ok || !pedido.ok) return { ok: false, error: GENERICO };
  try {
    const hecho = await d
      .casosDeUso()
      .editarFotoDeProducto(
        contexto,
        entradaDeEditarFotoDeProducto(
          pedido.valor,
          producto.valor.productoId,
          producto.valor.versionEsperada,
        ),
      );
    return hecho.ok
      ? { ok: true, dato: { version: hecho.valor.version } }
      : conError(hecho.error, d);
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

/**
 * Los bytes de la miniatura de un plato para quien administra la carta, o `null` (la ruta responde un 404 neutro: no hay oráculo). Mismo recorrido que la imagen del portal para administrar
 * (`imagenDelPortalParaAdministrar`): la versión pedida tiene que ser la guardada ANTES de salir a ningún lado, el producto se lee con `productos.ver` (dentro de la consulta) y de la empresa de la
 * sesión, la cuenta tiene que estar activa (se leen con la lista de platos de la sucursal) y la imagen sale de lo guardado, nunca de lo que traiga el pedido. Cualquier fallo es `null`.
 */
export async function fotoDelPlatoParaAdministrar(
  d: DependenciasDePlatosDeLaCartaWeb,
  contexto: ContextoOperativo,
  pedido: Readonly<{ sucursalId: string; productoId: string; tramoDeVersion: string }>,
): Promise<Uint8Array | null> {
  const version = versionDeLaRuta(pedido.tramoDeVersion);
  if (version === null || !identificador.safeParse(pedido.productoId).success) return null;
  const ficha = await d.consultas().verProducto(contexto, { productoId: pedido.productoId });
  if (!ficha.ok || ficha.valor === null) return null;
  const partes = ficha.valor.producto.foto;
  if (partes === null || partes.version !== version) return null;
  const leido = await d.consultas().verPlatosDeLaCarta(contexto, { sucursalId: pedido.sucursalId });
  if (!leido.ok) return null;
  const destino = armarDestino(partes, ANCHO_DE_LA_FOTO_DE_TARJETA, leido.valor.cuentasDeImagen);
  if (!destino.ok) return null;
  // El producto y la dirección exacta: una foto cambiada nunca hereda los bytes ni el fallo de la anterior.
  const clave = `plato-admin|${pedido.productoId}|${direccionCanonica(partes)}`;
  return d.memoriaDeImagenes().obtener(clave, async () => {
    const traido = await d.traedorDeImagen().traerImagenDelPortal(destino.valor);
    return traido.ok ? ok(traido.valor) : err({ transitorio: traido.error === "OCUPADO" });
  });
}
