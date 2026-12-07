import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  errorDeCodigo,
  type ErrorPublico,
  type Respuesta,
} from "../../../src/capacidades/experiencia/respuesta";
import {
  leerElFormularioDeReceta,
  type EntradaDeLaListaDeRecetas,
} from "../../../src/composicion/entradas-de-recetas";
import {
  guardarLaReceta,
  listarLasRecetas,
  listarLasVersionesDeLaReceta,
  ofrecerTodosLosIngredientes,
  ofrecerTodosLosProductosSinReceta,
  verLaConfirmacionDeLaReceta,
  verLaFichaDeCocina,
  verLaReceta,
  type ConfirmacionDeLaReceta,
  type DependenciasDeRecetasWeb,
  type PaginaDeRecetasParaLaPantalla,
  type VersionParaLaPantalla,
} from "../../../src/composicion/recetas-web";
import {
  compararLasVersionesDeLaReceta,
  type DependenciasDeCompararVersionesWeb,
} from "../../../src/composicion/comparar-versiones-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import type {
  ComparacionDeVersiones,
  FichaDeCocina,
  RecetaDeProducto,
  RecetaDeSucursal,
} from "../../../src/modulos/stock/publico";
import {
  guardarLaRecetaPropia,
  volverALaCentralDeLaReceta,
  type DependenciasDeRecetasPropiasWeb,
} from "../../../src/composicion/recetas-propias-web";
import {
  verLaRecetaDeLaSucursal,
  type DependenciasDeRecetaDeSucursalWeb,
} from "../../../src/composicion/receta-de-sucursal-web";
import { rutaDeLaReceta, RUTA_DE_RECETAS } from "../ui/plantillas/recetas/filtros-de-recetas";
import type { ResultadoDeAccion } from "./acciones";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { dependenciasDeSesion } from "./sesion";
import { sucursalDelPedido } from "./sucursal-elegida";

/**
 * Las lecturas de «Recetas» (maqueta `receta.html`): la lista, la ficha de una receta y su ficha de cocina. Finas a propósito (ADR-015, punto 2): resuelven QUIÉN y DÓNDE actúa (el contexto lo
 * armó el servidor para este pedido) y llaman a `src/composicion/recetas-web.ts`, donde se prueba el resto. Una receta es de la EMPRESA, no de una sucursal: no hace falta sucursal elegida.
 * El permiso (`stock.ver`), los costos (`costos.ver`) y el módulo apagado los decide la consulta dentro de la transacción: la pantalla no replica ninguna regla.
 *
 * Guardar (REC-B): del formulario solo se toman el producto (al crear), el rinde, los pasos y las líneas (`receta_<línea>_ingrediente|bruto|merma`); la versión que la persona vio y la unidad de cada
 * ingrediente las liga la página (`bind`, cifradas por Next): el navegador no puede cambiar una unidad ni pisar una versión que no vio. Qué es una receta válida, quién puede guardar (`composiciones.editar`,
 * con alcance de todas las sucursales) y el módulo apagado los decide `guardarComposicion` dentro de su transacción: la pantalla no replica ninguna regla. Repetir no duplica: el mismo contenido es
 * `yaExistia` y no crea otra versión; dos guardados a la vez con la misma versión vista dejan una sola.
 */

const dependencias: DependenciasDeRecetasWeb = {
  casosDeUso: web.casosDeUsoDeStock,
  consultas: web.consultasDeStock,
  personas: web.consultasDeIdentidad,
  respuesta: dependenciasDeSesion.respuesta,
};

const dependenciasDeLaSucursal: DependenciasDeRecetaDeSucursalWeb = {
  consultas: web.consultasDeStock,
  respuesta: dependenciasDeSesion.respuesta,
};

const dependenciasDeComparar: DependenciasDeCompararVersionesWeb = {
  consultas: web.consultasDeStock,
  respuesta: dependenciasDeSesion.respuesta,
};

const dependenciasPropias: DependenciasDeRecetasPropiasWeb = {
  casosDeUso: web.casosDeUsoDeStock,
  respuesta: dependenciasDeSesion.respuesta,
};

/** Las recetas de la empresa con el filtro de la dirección. */
export function cargarLasRecetas(
  contexto: ContextoOperativo,
  entrada: EntradaDeLaListaDeRecetas,
): Promise<Respuesta<PaginaDeRecetasParaLaPantalla>> {
  return listarLasRecetas(dependencias, contexto, entrada);
}

/** La receta vigente de un producto de la empresa (`null` si no existe, es de otra empresa o el id está mal formado: indistinguibles). */
export function cargarLaReceta(
  contexto: ContextoOperativo,
  productoId: string,
): Promise<Respuesta<RecetaDeProducto | null>> {
  return verLaReceta(dependencias, contexto, { productoId });
}

/** Las versiones de la receta de la central de un producto (de la más nueva a la más vieja, con quién la guardó); vacía si no existe, es de otra empresa o el id está mal formado. */
export function cargarLasVersionesDeLaReceta(
  contexto: ContextoOperativo,
  productoId: string,
): Promise<Respuesta<readonly VersionParaLaPantalla[]>> {
  return listarLasVersionesDeLaReceta(dependencias, contexto, productoId);
}

/** Qué cambió entre dos versiones de la receta de la central (`null` si alguna no existe, el producto es de otra empresa o un dato está mal formado: indistinguibles). */
export function cargarLaComparacionDeVersiones(
  contexto: ContextoOperativo,
  entrada: Readonly<{ productoId: string; desde: number; hasta: number }>,
): Promise<Respuesta<ComparacionDeVersiones | null>> {
  return compararLasVersionesDeLaReceta(dependenciasDeComparar, contexto, entrada);
}

/**
 * La receta tal como rige en la sucursal con la que se trabaja (la elegida y validada en el servidor, nunca la del navegador). Sin sucursal que rija (`""`: ninguna elegida y varias posibles) no
 * se asume «todas»: devuelve `null` y la página muestra la receta de la central como siempre.
 */
export async function cargarLaRecetaDeLaSucursal(
  contexto: ContextoOperativo,
  productoId: string,
): Promise<Respuesta<RecetaDeSucursal | null>> {
  const sucursal = await sucursalDelPedido(contexto);
  if (!sucursal.ok) return sucursal;
  if (sucursal.dato.efectiva === "") return { ok: true, dato: null };
  return verLaRecetaDeLaSucursal(dependenciasDeLaSucursal, contexto, {
    productoId,
    sucursalId: sucursal.dato.efectiva,
  });
}

/**
 * La ficha de cocina de lo que rige hoy (`null` si no hay receta): con una sucursal con la que trabajar (la elegida y validada en el servidor), la de esa sucursal (propia o, si no tiene, la de la
 * central); sin sucursal que rija (`""`: nunca se asume «todas»), la de la central, como siempre.
 */
export async function cargarLaFichaDeCocina(
  contexto: ContextoOperativo,
  productoId: string,
): Promise<Respuesta<FichaDeCocina | null>> {
  const sucursal = await sucursalDelPedido(contexto);
  if (!sucursal.ok) return sucursal;
  return verLaFichaDeCocina(
    dependencias,
    contexto,
    productoId,
    sucursal.dato.efectiva === "" ? undefined : sucursal.dato.efectiva,
  );
}

/** Los productos que se pueden elaborar y todavía no tienen receta (el selector de «Nueva receta»), todos. */
export function cargarLosProductosSinReceta(
  contexto: ContextoOperativo,
): Promise<Respuesta<PaginaDeRecetasParaLaPantalla["recetas"]>> {
  return ofrecerTodosLosProductosSinReceta(dependencias, contexto);
}

/** Los ingredientes que se ofrecen para la receta de un producto (sin el propio producto), todos. */
export function cargarLosIngredientes(
  contexto: ContextoOperativo,
  productoId: string,
): ReturnType<typeof ofrecerTodosLosIngredientes> {
  return ofrecerTodosLosIngredientes(dependencias, contexto, productoId);
}

/** Lo que la página liga a las acciones de guardar y de confirmar. `productoId` es `null` al crear: entonces el producto viene del formulario. */
export type LigadoDeLaReceta = Readonly<{
  productoId: string | null;
  versionEsperada: number;
  unidades: Readonly<Record<string, string>>;
}>;

/** El pedido que entiende la composición: lo del formulario más lo que ligó la página. */
function pedidoDe(ligado: LigadoDeLaReceta, datos: FormData): unknown {
  const formulario = leerElFormularioDeReceta(datos.entries());
  return {
    productoId: ligado.productoId ?? formulario.producto,
    versionEsperada: ligado.versionEsperada,
    rinde: formulario.rinde,
    pasos: formulario.pasos,
    lineas: formulario.lineas,
    unidades: ligado.unidades,
  };
}

/** Guarda la receta; si sale bien, vuelve a su ficha (con la versión nueva); si no, devuelve el error ya traducido y pide la pantalla de nuevo. */
export async function guardarLaRecetaDelFormulario(
  ligado: LigadoDeLaReceta,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  const respuesta = await conLaEmpresa((contexto) =>
    guardarLaReceta(dependencias, contexto, pedidoDe(ligado, datos)),
  );
  revalidatePath(RUTA_DE_RECETAS);
  if (!respuesta.ok) return { error: respuesta.error };
  revalidatePath(rutaDeLaReceta(respuesta.dato.productoId));
  redirect(rutaDeLaReceta(respuesta.dato.productoId));
}

/** Lo que devuelve la acción de confirmar: el error ya traducido, o lo que calculó el servidor (`null` si lo pedido no se puede calcular). */
export type ResultadoDeLaConfirmacion = Readonly<
  { error: ErrorPublico } | { error: null; vista: ConfirmacionDeLaReceta | null }
>;

/** Calcula, sin guardar, lo que se muestra antes de guardar: el neto de cada ingrediente y el costo antes, ahora y la diferencia. */
export async function confirmarLaReceta(
  ligado: LigadoDeLaReceta,
  datos: FormData,
): Promise<ResultadoDeLaConfirmacion> {
  const respuesta = await conLaEmpresa((contexto) =>
    verLaConfirmacionDeLaReceta(dependencias, contexto, pedidoDe(ligado, datos)),
  );
  return respuesta.ok ? { error: null, vista: respuesta.dato } : { error: respuesta.error };
}

/**
 * Receta propia por sucursal. La sucursal NO viaja en lo que liga la página: se resuelve acá, en el servidor, en el momento de actuar (la elegida y validada contra las que la persona puede elegir);
 * sin ninguna que rija, el genérico y no se escribe nada. Lo que liga la página es lo que la persona VIO: la última versión propia (`versionEsperada`) y la de la central de la que parte (`origenNumero`).
 */
export type LigadoDeLaRecetaPropia = Readonly<{
  productoId: string;
  versionEsperada: number;
  origenNumero: number;
  unidades: Readonly<Record<string, string>>;
}>;

const SIN_SUCURSAL = errorDeCodigo("RECETA_ACCION_NO_PERMITIDA");

/** Guarda la receta propia de la sucursal de trabajo; si sale bien, vuelve a la ficha (que ahora dice «Receta propia de esta sucursal»). */
export async function guardarLaRecetaPropiaDelFormulario(
  ligado: LigadoDeLaRecetaPropia,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  const respuesta = await conLaEmpresa(
    async (contexto): ReturnType<typeof guardarLaRecetaPropia> => {
      const sucursal = await sucursalDelPedido(contexto);
      if (!sucursal.ok) return sucursal;
      if (sucursal.dato.efectiva === "") return { ok: false, error: SIN_SUCURSAL };
      return guardarLaRecetaPropia(dependenciasPropias, contexto, pedidoDe(ligado, datos), {
        sucursalId: sucursal.dato.efectiva,
        origenNumero: ligado.origenNumero,
      });
    },
  );
  revalidatePath(RUTA_DE_RECETAS);
  if (!respuesta.ok) return { error: respuesta.error };
  revalidatePath(rutaDeLaReceta(respuesta.dato.productoId));
  redirect(rutaDeLaReceta(respuesta.dato.productoId));
}

/** La sucursal de trabajo vuelve a la receta de la central. */
export async function volverALaCentralDeLaSucursal(
  ligado: Readonly<{ productoId: string; versionEsperada: number }>,
): Promise<ResultadoDeAccion> {
  const respuesta = await conLaEmpresa(
    async (contexto): ReturnType<typeof volverALaCentralDeLaReceta> => {
      const sucursal = await sucursalDelPedido(contexto);
      if (!sucursal.ok) return sucursal;
      if (sucursal.dato.efectiva === "") return { ok: false, error: SIN_SUCURSAL };
      return volverALaCentralDeLaReceta(dependenciasPropias, contexto, {
        productoId: ligado.productoId,
        sucursalId: sucursal.dato.efectiva,
        versionEsperada: ligado.versionEsperada,
      });
    },
  );
  revalidatePath(RUTA_DE_RECETAS);
  if (!respuesta.ok) return { error: respuesta.error };
  revalidatePath(rutaDeLaReceta(respuesta.dato.productoId));
  redirect(rutaDeLaReceta(respuesta.dato.productoId));
}

/** La confirmación de la propia: el costo se calcula con lo que rige en la sucursal de trabajo (sin sucursal que rija, el genérico). */
export async function confirmarLaRecetaPropia(
  ligado: LigadoDeLaRecetaPropia,
  datos: FormData,
): Promise<ResultadoDeLaConfirmacion> {
  const respuesta = await conLaEmpresa(
    async (contexto): ReturnType<typeof verLaConfirmacionDeLaReceta> => {
      const sucursal = await sucursalDelPedido(contexto);
      if (!sucursal.ok) return sucursal;
      if (sucursal.dato.efectiva === "") return { ok: false, error: SIN_SUCURSAL };
      return verLaConfirmacionDeLaReceta(
        dependencias,
        contexto,
        pedidoDe(ligado, datos),
        sucursal.dato.efectiva,
      );
    },
  );
  return respuesta.ok ? { error: null, vista: respuesta.dato } : { error: respuesta.error };
}
