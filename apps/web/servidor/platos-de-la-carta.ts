import "server-only";
import { revalidatePath } from "next/cache";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import { errorDeCodigo } from "../../../src/capacidades/experiencia/respuesta";
import {
  fotoDelPlatoParaAdministrar,
  guardarLaFotoDelPlato,
  moverElRenglon,
  verLosPlatos,
  type DependenciasDePlatosDeLaCartaWeb,
  type PlatosParaLaPantalla,
} from "../../../src/composicion/platos-de-la-carta-web";
import {
  respuestaDeFalloDelLogo,
  respuestaDelLogo,
} from "../../../src/composicion/respuesta-de-logo";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { RUTA_DE_LA_CARTA_EN_LINEA } from "../ui/plantillas/carta/modelo-de-carta-en-linea";
import { CAMPO_DE_BAJAR, CAMPO_DE_SUBIR } from "../ui/plantillas/catalogo/modelo-de-secciones";
import type { ResultadoDeAccion } from "./acciones";
import { sucursalDeLaCarta } from "./carta-en-linea";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { ocultarOMostrar, volverAMostrar } from "./ocultar";
import { dependenciasDeSesion } from "./sesion";

/**
 * Los platos de «Carta en línea» por secciones (DEC-CAT-048): la lectura, mover un plato con ↑/↓, guardar su foto, ocultarlo o volver a mostrarlo, y su miniatura. Finas a propósito (ADR-015,
 * punto 2): resuelven QUIÉN actúa (`conLaEmpresa`: sesión, origen propio y empresa elegida) y llaman a `src/composicion/platos-de-la-carta-web.ts`, donde se prueba el resto; ocultar y volver a
 * mostrar son los de siempre (`servidor/ocultar.ts`: «en este local», el que fija el servidor). El permiso y la validez los decide el servidor dentro de la transacción. Tras CUALQUIER resultado se
 * vuelve a pedir la página: lo que sigue lleva la versión vigente y, si hubo un conflicto, se ve lo que cambió. Chequeo: `test/web/platos-de-la-carta-servidor.test.ts`.
 */

const dependencias: DependenciasDePlatosDeLaCartaWeb = {
  casosDeUso: web.casosDeUsoDeCarta,
  consultas: web.consultasDeCatalogo,
  respuesta: dependenciasDeSesion.respuesta,
  traedorDeImagen: web.imagenesExternas,
  memoriaDeImagenes: web.memoriaDeImagenesDelPortal,
};

const GENERICO = errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA");

/** Los chips y la parte elegida de la carta de la sucursal, con el contexto que ya resolvió la página. */
export function cargarLosPlatos(
  contexto: ContextoOperativo,
  entrada: Readonly<{ sucursalId: string; seccionId?: string | null }>,
): Promise<Respuesta<PlatosParaLaPantalla>> {
  return verLosPlatos(dependencias, contexto, entrada);
}

/** Lee un campo de texto del formulario; `undefined` si no vino (lo ausente conserva lo guardado). */
const campoDe = (datos: FormData, nombre: string): string | undefined => {
  const valor = datos.get(nombre);
  return typeof valor === "string" ? valor : undefined;
};

function seQuedaEnLaPantalla<D>(respuesta: Respuesta<D>): ResultadoDeAccion {
  revalidatePath(RUTA_DE_LA_CARTA_EN_LINEA);
  return respuesta.ok ? { error: null } : { error: respuesta.error };
}

/** Lo que la página liga a «↑/↓»: la sección, la versión de su orden y la lista como se vio. */
export type MovimientoLigado = Readonly<{
  seccionId: string;
  versionDelOrden: number;
  renglones: readonly Readonly<{ tipo: "PRODUCTO" | "FAMILIA"; id: string }>[];
}>;

/**
 * Mueve un renglón un lugar: la sección, la versión de su orden y la lista como se vio las liga la página; el botón tocado manda su posición en `subir` o en `bajar` (un solo formulario para toda la
 * lista, como la de secciones). Un pedido sin ninguno de los dos (o con los dos) es el genérico.
 */
export async function moverElRenglonDeLaCarta(
  ligado: MovimientoLigado,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  const subir = campoDe(datos, CAMPO_DE_SUBIR);
  const bajar = campoDe(datos, CAMPO_DE_BAJAR);
  if ((subir === undefined) === (bajar === undefined))
    return seQuedaEnLaPantalla({ ok: false, error: GENERICO });
  return seQuedaEnLaPantalla(
    await conLaEmpresa((contexto) =>
      moverElRenglon(dependencias, contexto, {
        ...ligado,
        posicion: subir ?? bajar,
        hacia: subir === undefined ? "BAJAR" : "SUBIR",
      }),
    ),
  );
}

/** Guarda la foto desde la hoja del plato: el producto y su versión los liga la página; del formulario, la dirección y «Mostrar en la carta» (como en la ficha). */
export async function guardarLaFotoDelPlatoDeLaCarta(
  ligado: Readonly<{ productoId: string; versionEsperada: number }>,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  const visible = campoDe(datos, "fotoVisible");
  return seQuedaEnLaPantalla(
    await conLaEmpresa((contexto) =>
      guardarLaFotoDelPlato(dependencias, contexto, ligado, {
        foto: campoDe(datos, "foto"),
        fotoVisible: visible === undefined ? undefined : visible === "true",
      }),
    ),
  );
}

/** «Ocultar» desde la hoja del plato: en este local (la sucursal que fija el servidor), con el caso de uso de siempre. */
export async function ocultarElPlatoDeLaCarta(productoId: string): Promise<ResultadoDeAccion> {
  const resultado = await ocultarOMostrar(productoId, "LOCAL", true);
  revalidatePath(RUTA_DE_LA_CARTA_EN_LINEA);
  return resultado;
}

/** «Volver a mostrar» desde la hoja del plato: el de la lista de ocultos (lo saca de oculto donde esté, con el permiso de cada alcance). */
export async function mostrarElPlatoDeLaCarta(productoId: string): Promise<ResultadoDeAccion> {
  const resultado = await volverAMostrar([productoId]);
  revalidatePath(RUTA_DE_LA_CARTA_EN_LINEA);
  return resultado;
}

/**
 * La respuesta de la ruta de la miniatura (`/catalogo/carta-en-linea/foto/<producto>/<versión>.webp`): la foto guardada (WebP validada, `nosniff`, solo para quien la pidió) o un 404 plano para todo lo que
 * no se sirve (sin sesión, sin permiso, sin sucursal, versión que no es la guardada, cuenta no activa, proveedor caído: no hay oráculo). Un fallo inesperado es un 500 sin detalle.
 */
export async function atenderLaFotoDelPlato(
  productoId: string,
  tramoDeVersion: string,
): Promise<Response> {
  try {
    const r = await conLaEmpresa(async (contexto) => {
      const sucursalId = await sucursalDeLaCarta(contexto);
      if (sucursalId === "") return { ok: false as const, error: GENERICO };
      return {
        ok: true as const,
        dato: await fotoDelPlatoParaAdministrar(dependencias, contexto, {
          sucursalId,
          productoId,
          tramoDeVersion,
        }),
      };
    });
    return respuestaDelLogo(r.ok ? r.dato : null, true);
  } catch {
    console.error("[carta] no se pudo atender la foto del plato");
    return respuestaDeFalloDelLogo();
  }
}
