/**
 * Los textos de «Rubros de gasto» (prefijo `compras.rubro.`; Compras, tramo GS-1, dueño 03/12/2026): el título de la pantalla (y de su fila del menú), el nombre del botón de alta, el de la acción de
 * desactivar y el aviso de un rubro repetido. Los cuatro salen del inventario de textos §6 del diseño `compras-gastos-y-servicios-diseno-2026-12-03.md`, aceptado por el orquestador por la delegación del
 * 15/11/2026 (fila 173 de `decisiones-del-dueno-2026-11.md`) en DEC-COM-026. NINGÚN otro texto: el campo del nombre se rotula con «Nuevo rubro», el botón de alta es el «Guardar» que ya existe
 * (`caja.accion.guardar`), el error de todo lo demás es el genérico de compras (`compras.error.sin_permiso`) y un rubro desactivado se muestra tachado, sin un texto propio.
 * Su propio archivo para que `catalogo-compras.ts` no pase el tope de líneas.
 */

const ARCHIVO_DE_TEXTOS = "apps/web/ui/plantillas/compras/rubros/textos-de-rubros-de-gasto.ts";
const FUENTE = { decision: "DEC-COM-026" } as const;
const textos = [
  { como: "FUNCION", archivo: ARCHIVO_DE_TEXTOS, nombre: "textosDeRubrosDeGasto" },
] as const;

export const TEXTOS_DE_RUBROS_DE_GASTO = {
  "compras.rubro.titulo": {
    porDefecto: "Rubros de gasto",
    usos: [
      ...textos,
      { como: "FUNCION", archivo: "apps/web/ui/navegacion/menu.ts", nombre: "FILAS_DEL_MENU" },
    ],
    fuente: FUENTE,
  },
  "compras.rubro.nuevo": { porDefecto: "Nuevo rubro", usos: textos, fuente: FUENTE },
  "compras.rubro.desactivar": { porDefecto: "Desactivar", usos: textos, fuente: FUENTE },
  "compras.rubro.ya_existe": {
    porDefecto: "Ya existe un rubro con ese nombre",
    usos: ["DE_FICHA"],
    fuente: FUENTE,
  },
} as const;
