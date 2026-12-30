/**
 * Los textos de «Rubros de gasto» (prefijo `compras.rubro.`; Compras, tramo GS-1, dueño 03/12/2026): el título de la pantalla (y de su fila del menú), el nombre del botón de alta, el de la acción de
 * desactivar y el aviso de un rubro repetido. Los cuatro salen del inventario de textos §6 del diseño `compras-gastos-y-servicios-diseno-2026-12-03.md`, aceptado por el orquestador por la delegación del
 * 15/11/2026 (fila 173 de `decisiones-del-dueno-2026-11.md`) en DEC-COM-026. NINGÚN otro texto: el campo del nombre se rotula con «Nuevo rubro», el botón de alta es el «Guardar» que ya existe
 * (`caja.accion.guardar`), el error de todo lo demás es el genérico de compras (`compras.error.sin_permiso`) y un rubro desactivado se muestra tachado, sin un texto propio.
 * Su propio archivo para que `catalogo-compras.ts` no pase el tope de líneas.
 */

import { TEXTOS_DE_CUENTA_DEL_PROVEEDOR } from "./textos-de-cuenta-del-proveedor";
import { TEXTOS_DE_GASTOS } from "./textos-de-gastos";
import { TEXTOS_DE_ADJUNTOS_DE_FACTURA } from "./textos-de-adjuntos-de-factura";
import { TEXTOS_DE_MOTIVOS_CORREGIBLES_DE_COMPRAS } from "./textos-de-motivos-corregibles-de-compras";
import { TEXTOS_DE_SALDOS_DE_PROVEEDORES } from "./textos-de-saldos-de-proveedores";
import { TEXTOS_DE_PERCEPCIONES } from "./textos-de-percepciones";
import { TEXTOS_DEL_GASTO_POR_RUBRO } from "./textos-del-gasto-por-rubro";
import { TEXTOS_DEL_LIBRO_IVA } from "./textos-del-libro-iva";
import { TEXTOS_DE_SIN_DATOS_FISCALES } from "./textos-de-sin-datos-fiscales";
import { TEXTOS_DEL_PERIODO } from "./textos-del-periodo";

const ARCHIVO_DE_TEXTOS = "apps/web/ui/plantillas/compras/rubros/textos-de-rubros-de-gasto.ts";
const FUENTE = { decision: "DEC-COM-026" } as const;
const textos = [
  { como: "FUNCION", archivo: ARCHIVO_DE_TEXTOS, nombre: "textosDeRubrosDeGasto" },
] as const;

// Los de «Gastos» (GS-2) viajan con los de los rubros: son de la misma familia y así `catalogo-compras.ts` no pasa el tope de líneas.
export const TEXTOS_DE_RUBROS_DE_GASTO = {
  ...TEXTOS_DE_GASTOS,
  ...TEXTOS_DE_MOTIVOS_CORREGIBLES_DE_COMPRAS,
  ...TEXTOS_DE_ADJUNTOS_DE_FACTURA,
  ...TEXTOS_DE_CUENTA_DEL_PROVEEDOR,
  ...TEXTOS_DE_SALDOS_DE_PROVEEDORES,
  ...TEXTOS_DEL_PERIODO,
  ...TEXTOS_DE_PERCEPCIONES,
  ...TEXTOS_DEL_LIBRO_IVA,
  ...TEXTOS_DE_SIN_DATOS_FISCALES,
  ...TEXTOS_DEL_GASTO_POR_RUBRO,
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
