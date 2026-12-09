import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  crearElConceptoDeVentaCargada,
  darDeAltaElPuntoDeVentaExterno,
  desactivarElConceptoDeVentaCargada,
  leerLosConceptosDeVentaCargada,
  leerLosEmisoresParaElegir,
  leerLosPuntosDeVentaExternos,
  type ConceptoParaLaPantalla,
  type DependenciasDeVentaSinEmisionWeb,
  type PuntoParaLaPantalla,
} from "../../../src/composicion/venta-sin-emision-web";
import {
  leerElDetalleDelComprobanteCargado,
  leerLaListaDeComprobantesCargados,
  type DependenciasDeComprobantesCargadosWeb,
  type DetalleParaLaPantalla,
  type ListaParaLaPantalla,
} from "../../../src/composicion/comprobantes-cargados-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import {
  RUTA_DE_CONCEPTOS_DE_VENTA_CARGADA,
  RUTA_DE_PUNTOS_DE_VENTA_EXTERNOS,
} from "../ui/plantillas/ventas-cargadas/rutas-de-ventas-cargadas";
import { TIPOS_CON_NUMERO_INICIAL } from "../ui/plantillas/ventas-cargadas/modelo-de-ventas-cargadas";
import type { ResultadoDeAccion } from "./acciones";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { textoDe } from "./formularios-de-caja";
import { sucursalDelPedido } from "./sucursal-elegida";
import { dependenciasDeSesion } from "./sesion";

/**
 * Las pantallas «Puntos de venta externos» y «Conceptos» de «Comprobantes de venta cargados» (CVC-3a-2): las lecturas para las páginas y el alta y desactivar para las acciones. Finas a propósito (ADR-015, punto 2):
 * la empresa y quién actúa salen de la SESIÓN, nunca del formulario ni de la dirección, y todo lo demás (los permisos `ventas_cargadas.administrar_puntos_de_venta` y `ventas_cargadas.administrar_conceptos`, el
 * alcance, la versión, la clave) lo decide el servidor dentro de su transacción en `src/composicion/venta-sin-emision-web.ts`. Leer NO escribe. El id de cada alta y el concepto y la versión de «Desactivar» los
 * liga la página con `bind`: lo único que viaja en un formulario es lo que la persona escribe.
 */

const dependencias: DependenciasDeVentaSinEmisionWeb = {
  casosDeUso: web.casosDeUsoDeVentaSinEmision,
  consultas: web.consultasDeVentaSinEmision,
  respuesta: dependenciasDeSesion.respuesta,
};

const dependenciasDeLaLista: DependenciasDeComprobantesCargadosWeb = {
  consultas: web.consultasDeVentaSinEmision,
  consultasDeIdentidad: web.consultasDeIdentidad,
  respuesta: dependenciasDeSesion.respuesta,
};

/**
 * La lista de comprobantes cargados (CVC-3b-2; `ventas_cargadas.ver`). La sucursal es la que dice la dirección (el filtro «Sucursal») o, si no trae una, la elegida en el dispositivo (la cookie que valida el
 * servidor en cada pedido); en los dos casos la consulta la verifica contra el alcance y nunca asume «todas». `pedido` ya viene armado por el modelo: solo trae filtros permitidos, nunca la empresa.
 */
export async function cargarLaListaDeComprobantes(
  contexto: ContextoOperativo,
  armar: (sucursalDelDispositivo: string | null) => Readonly<Record<string, string>>,
): Promise<Respuesta<ListaParaLaPantalla>> {
  const sucursales = await sucursalDelPedido(contexto);
  const elegida = sucursales.ok ? sucursales.dato.elegida : null;
  return leerLaListaDeComprobantesCargados(dependenciasDeLaLista, contexto, armar(elegida));
}

/** El detalle de un comprobante cargado (`ventas_cargadas.ver`): uno que no existe, de otra empresa o de una sucursal fuera del alcance es el mismo error (el genérico). */
export function cargarElDetalleDelComprobante(
  contexto: ContextoOperativo,
  comprobanteId: string,
): Promise<Respuesta<DetalleParaLaPantalla>> {
  return leerElDetalleDelComprobanteCargado(dependenciasDeLaLista, contexto, { comprobanteId });
}

/**
 * El id de UN intento de alta (de un punto o de un concepto): la clave de idempotencia, que fija la página al abrirse. Recargar la página es otro intento (otro id); reenviar el mismo formulario es el mismo.
 * Previene: que un doble toque o un reintento por red cortada creen dos puntos o dos conceptos. Chequeo: `test/web/ventas-cargadas-paginas.test.ts` (la acción llega ligada a un id nuevo por apertura).
 */
export const nuevoIdDeAltaDeVentaCargada = (): string => crypto.randomUUID();

/** Los puntos de venta externos de la empresa, los desactivados incluidos (`ventas_cargadas.ver`: los tres roles). */
export function cargarLosPuntosDeVentaExternos(
  contexto: ContextoOperativo,
): Promise<Respuesta<readonly PuntoParaLaPantalla[]>> {
  return leerLosPuntosDeVentaExternos(dependencias, contexto, { incluirDesactivados: true });
}

/** Los conceptos de la empresa, los desactivados incluidos (`ventas_cargadas.ver`: los tres roles). */
export function cargarLosConceptosDeVentaCargada(
  contexto: ContextoOperativo,
): Promise<Respuesta<readonly ConceptoParaLaPantalla[]>> {
  return leerLosConceptosDeVentaCargada(dependencias, contexto, { incluirDesactivados: true });
}

/** Los emisores activos de la empresa; solo con `ventas_cargadas.administrar_puntos_de_venta`: para los demás, el genérico y la pantalla no ofrece el alta. */
export function cargarLosEmisoresParaElAlta(contexto: ContextoOperativo) {
  return leerLosEmisoresParaElegir(dependencias, contexto);
}

/**
 * El número de un campo de formulario: solo dígitos; lo que no lo es (letras, signos, decimales) es `NaN`, que el servidor rechaza al validar la entrada (lista de permitidos). El rango (1 a 99998 el punto, 1 a
 * 99.999.999 el inicial) lo decide el caso de uso con su primitiva, no esta función.
 */
const enteroDe = (texto: string): number =>
  /^\d+$/.test(texto.trim()) ? Number(texto.trim()) : NaN;

/**
 * Da de alta el punto: el número, la sucursal y los números iniciales (los de tipo en blanco no se mandan: el servidor admite a lo sumo uno por tipo) salen del formulario; el id del intento y el emisor los liga
 * la página. Si sale bien vuelve a pedir la lista; si no, devuelve el error ya traducido.
 */
export async function darDeAltaElPuntoDeLaPantalla(
  clave: string,
  emisorId: string,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  const numerosIniciales = TIPOS_CON_NUMERO_INICIAL.flatMap((tipo) => {
    const escrito = textoDe(datos, `inicial-${tipo}`);
    return escrito.trim() === "" ? [] : [{ tipo, numero: enteroDe(escrito) }];
  });
  const respuesta = await conLaEmpresa((contexto) =>
    darDeAltaElPuntoDeVentaExterno(dependencias, contexto, {
      clave,
      emisorId,
      sucursalId: textoDe(datos, "sucursal"),
      numero: enteroDe(textoDe(datos, "numero")),
      numerosIniciales,
    }),
  );
  if (!respuesta.ok) return { error: respuesta.error };
  revalidatePath(RUTA_DE_PUNTOS_DE_VENTA_EXTERNOS);
  redirect(RUTA_DE_PUNTOS_DE_VENTA_EXTERNOS);
}

/** Crea el concepto; si sale bien vuelve a pedir la lista; si no, devuelve el error ya traducido. */
export async function crearElConceptoDeLaPantalla(
  clave: string,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  const respuesta = await conLaEmpresa((contexto) =>
    crearElConceptoDeVentaCargada(dependencias, contexto, {
      clave,
      nombre: textoDe(datos, "nombre"),
      alicuotaPorDefecto: textoDe(datos, "alicuota"),
    }),
  );
  if (!respuesta.ok) return { error: respuesta.error };
  revalidatePath(RUTA_DE_CONCEPTOS_DE_VENTA_CARGADA);
  redirect(RUTA_DE_CONCEPTOS_DE_VENTA_CARGADA);
}

/** Desactiva el concepto con la versión que se vio; si sale bien vuelve a pedir la lista; si no, devuelve el error ya traducido. */
export async function desactivarElConceptoDeLaPantalla(
  conceptoId: string,
  versionEsperada: number,
): Promise<ResultadoDeAccion> {
  const respuesta = await conLaEmpresa((contexto) =>
    desactivarElConceptoDeVentaCargada(dependencias, contexto, { conceptoId, versionEsperada }),
  );
  if (!respuesta.ok) return { error: respuesta.error };
  revalidatePath(RUTA_DE_CONCEPTOS_DE_VENTA_CARGADA);
  redirect(RUTA_DE_CONCEPTOS_DE_VENTA_CARGADA);
}
