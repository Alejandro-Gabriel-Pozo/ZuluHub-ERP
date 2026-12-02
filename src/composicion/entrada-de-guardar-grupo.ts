import type {
  EntradaDeGuardarGrupoDeOpciones,
  GrupoParaEditar,
  OpcionAGuardar,
} from "../modulos/catalogo/publico";
import { claveDeNombre } from "../primitivas/texto/nombre-de-producto";
import { idDerivado } from "./conjunto-de-opciones";
import type { PedidoDeGrupo } from "./entradas-de-opciones";

/**
 * De lo que mandó la pantalla de «Editar grupo» a la entrada de la acción atómica de «Guardar» (DEC-CAT-024; contrato `guardarGrupoDeOpciones`): el grupo, sus opciones, la marca de la guía y la descripción de
 * cada opción, en una sola transacción. Puro: sin base ni servidor. Solo sirve para un grupo que YA existe y no es la variante (el alta y la medida van por su camino); si no, `"GRUPO_NO_EDITABLE"`.
 * Reglas (las mismas del conjunto de opciones de hoy, que acá se repiten para que repetir el pedido no duplique):
 *  - Una fila existente (`id`) tiene que ser una opción del grupo; la que no lo es se descarta.
 *  - Una fila nueva lleva el id derivado de la clave del cambio y de su posición (así el doble toque y el reintento mandan lo mismo); si el grupo ya tiene una opción desactivada con el mismo nombre
 *    (por clave), la fila la reactiva en vez de crear otra. Un mismo id no entra dos veces.
 *  - Lo que no se manda (`descripcion`, `fichaVersion`, `fichaActiva`) viaja como `null`: sin ficha para esa fila.
 * Chequeo: `entrada-de-guardar-grupo.test.ts`.
 */
export function armarLaEntradaDeGuardar(
  grupo: GrupoParaEditar | undefined,
  pedido: PedidoDeGrupo,
): EntradaDeGuardarGrupoDeOpciones | "GRUPO_NO_EDITABLE" {
  if (pedido.grupoId === null || pedido.esVariante) return "GRUPO_NO_EDITABLE";
  if (
    grupo === undefined ||
    !grupo.activo ||
    grupo.clase === "VARIANTE" ||
    grupo.id !== pedido.grupoId
  )
    return "GRUPO_NO_EDITABLE";
  const opciones = opcionesDeLaEntrada(grupo, pedido);
  return {
    productoId: pedido.productoId,
    grupoId: grupo.id,
    versionDeOpcionesEsperada: pedido.versionDeOpciones,
    nombre: pedido.nombre,
    esObligatorio: pedido.esObligatorio,
    admiteVarias: pedido.admiteVarias,
    seMuestraEnCarta: pedido.seMuestraEnCarta,
    apareceEnLaGuia: pedido.apareceEnLaGuia ?? false,
    opciones,
  };
}

/**
 * La entrada del ALTA de un grupo nuevo en la misma acción atómica: el id del grupo es la clave del cambio de la página (así repetir el pedido —doble toque, reintento— es el mismo alta y el servidor
 * contesta `yaEstaba`), con su clase (solo «Incluida» o «Adicional»: la variante no se crea por acá). Todas las filas son nuevas. Un pedido que no es un alta o es de la variante: `"NO_ES_UN_ALTA"`.
 * Chequeo: `entrada-de-guardar-grupo.test.ts`.
 */
export function armarLaEntradaDeAlta(
  pedido: PedidoDeGrupo,
): EntradaDeGuardarGrupoDeOpciones | "NO_ES_UN_ALTA" {
  if (pedido.grupoId !== null || pedido.esVariante) return "NO_ES_UN_ALTA";
  if (pedido.clase !== "INCLUIDA" && pedido.clase !== "ADICIONAL") return "NO_ES_UN_ALTA";
  return {
    productoId: pedido.productoId,
    grupoId: pedido.claveDelCambio,
    clase: pedido.clase,
    versionDeOpcionesEsperada: pedido.versionDeOpciones,
    nombre: pedido.nombre,
    esObligatorio: pedido.esObligatorio,
    admiteVarias: pedido.admiteVarias,
    seMuestraEnCarta: pedido.seMuestraEnCarta,
    apareceEnLaGuia: pedido.apareceEnLaGuia ?? false,
    opciones: opcionesDeLaEntrada(undefined, pedido),
  };
}

/** Las opciones de la entrada. Con `grupo` (el que ya existe) se ligan a sus ids y se reactivan las desactivadas; sin él (alta) todas las filas son nuevas. */
function opcionesDeLaEntrada(
  grupo: GrupoParaEditar | undefined,
  pedido: PedidoDeGrupo,
): readonly OpcionAGuardar[] {
  const existentes = grupo?.opciones ?? [];
  const usadas = new Set<string>();
  const opciones: OpcionAGuardar[] = [];
  pedido.opciones.forEach((fila, posicion) => {
    const derivado = idDerivado(pedido.claveDelCambio, posicion);
    const nombre = claveDeNombre(fila.nombre.trim());
    const existente =
      fila.id === null
        ? (existentes.find((o) => o.id === derivado) ??
          existentes.find((o) => !o.activa && claveDeNombre(o.nombre) === nombre))
        : existentes.find((o) => o.id === fila.id);
    if (fila.id !== null && existente === undefined) return;
    const id = existente?.id ?? derivado;
    if (usadas.has(id)) return;
    usadas.add(id);
    opciones.push({
      id,
      clave: fila.clave,
      nombre: fila.nombre,
      recargo: fila.recargo,
      activa: true,
      descripcion: fila.descripcion ?? null,
      fichaVersion: fila.fichaVersion ?? null,
      fichaActiva: fila.fichaActiva ?? null,
    });
  });
  return opciones;
}
