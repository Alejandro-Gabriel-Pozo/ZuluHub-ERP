import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";

/**
 * El modelo de vista de la lista de familias de productos (maqueta aprobada `familias.html`, vista «Lista»): de lo que entrega el servidor, lo que se ve en cada fila (nombre, cuántos productos, la
 * marca «Desactivado» y el botón «Desactivar» / «Reactivar»), y NADA más. Puro: sin React ni servidor. Los textos salen del catálogo; solo son nuevos «Familias» y la cantidad de productos
 * (`textos-de-familias.ts`); «Desactivar», «Reactivar» y «Desactivado» son los ya aprobados. El botón pide el estado CONTRARIO al de hoy y sale solo si la persona puede editar productos (la ayuda
 * que apaga el botón; el guard decide): sin permiso sale apagado, no desaparece.
 */

/** La dirección de la lista de familias. */
export const RUTA_DE_FAMILIAS = "/catalogo/familias";
/** La ficha de una familia y la pantalla de agregarle un producto: la dirección de cada una. */
export const rutaDeLaFamilia = (id: string): string => `${RUTA_DE_FAMILIAS}/${id}`;
export const rutaDeAgregarAFamilia = (id: string): string => `${rutaDeLaFamilia(id)}/agregar`;
/** «Nueva familia» y el nombre de una familia (el mismo formulario del alta y de «Renombrar»). */
const RUTA_DE_LA_FAMILIA_NUEVA = `${RUTA_DE_FAMILIAS}/nueva`;
export const rutaDelNombreDeLaFamilia = (id: string): string => `${rutaDeLaFamilia(id)}/nombre`;

/** Una familia como la entrega el servidor (`src/composicion/familias-web.ts`, que la interfaz no importa: las apps entran por `apps/web/servidor`). Misma forma, declarada acá por lo que la pantalla usa. */
export type FamiliaParaLaPantalla = Readonly<{
  id: string;
  nombre: string;
  activa: boolean;
  version: number;
  miembros: number;
}>;

export type FilaDeFamiliaArmada = Readonly<{
  id: string;
  nombre: string;
  /** La ficha de la familia (el nombre es el enlace). */
  href: string;
  /** «3 productos» / «1 producto». */
  productos: string;
  /** La marca «Desactivado»; `null` si la familia está activa. */
  marca: string | null;
  boton: string;
  /** El estado que pide el botón (el contrario al de hoy) y la versión que se vio: los liga la página a la acción. */
  activaPedida: boolean;
  version: number;
  /** Si el botón se puede tocar. */
  puede: boolean;
}>;

/** Las familias, en el orden del servidor (por nombre), todas: las desactivadas también, con su marca. */
export function armarLaListaDeFamilias(
  familias: readonly FamiliaParaLaPantalla[],
  puedeEditar: boolean,
  d: DiccionarioResuelto = {},
): readonly FilaDeFamiliaArmada[] {
  return familias.map((f) => ({
    id: f.id,
    nombre: f.nombre,
    href: rutaDeLaFamilia(f.id),
    productos:
      f.miembros === 1
        ? texto(d, "catalogo.familia.un_producto")
        : texto(d, "catalogo.familia.productos", { n: String(f.miembros) }),
    marca: f.activa ? null : texto(d, "catalogo.estado.desactivado"),
    boton: texto(d, f.activa ? "catalogo.accion.desactivar" : "catalogo.accion.reactivar"),
    activaPedida: !f.activa,
    version: f.version,
    puede: puedeEditar,
  }));
}

/** «Nueva familia» (al final de la lista, como en «Secciones»): `null` si la persona no puede editar productos (la ayuda; el guard decide). */
export function armarElEnlaceDeNuevaFamilia(
  puedeEditar: boolean,
  d: DiccionarioResuelto = {},
): Readonly<{ href: string; texto: string }> | null {
  return puedeEditar
    ? { href: RUTA_DE_LA_FAMILIA_NUEVA, texto: texto(d, "catalogo.familia.nueva") }
    : null;
}
