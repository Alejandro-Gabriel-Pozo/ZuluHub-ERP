/**
 * Los textos de «Gastos» (prefijo `compras.gasto.`; Compras, tramo GS-2, dueño 03/12/2026): la lista, «Nuevo gasto» y su ficha. Los ocho primeros salen del inventario de textos §6 del diseño
 * `compras-gastos-y-servicios-diseno-2026-12-03.md`, aceptado por el orquestador por la delegación del 15/11/2026 (fila 173 de `decisiones-del-dueno-2026-11.md`) en DEC-COM-028. Los dos últimos NO están en
 * el inventario; los aceptó el orquestador por la misma delegación el 03/12/2026 (DEC-COM-029): «Agregar rubro» (otro renglón del gasto) y el motivo cuando la imputación no suma 100.
 * Todo lo demás de la pantalla reutiliza textos ya aprobados (`compras.factura.*`, `compras.compra.proveedor`, `caja.campo.sucursal`, `catalogo.accion.quitar`, `caja.estado.anulado`, `caja.accion.guardar`).
 * Su propio archivo para que `catalogo-compras.ts` no pase el tope de líneas.
 */

const ARCHIVO_DE_TEXTOS = "apps/web/ui/plantillas/compras/gastos/textos-de-gastos.ts";
const FUENTE = { decision: "DEC-COM-028" } as const;
const FUENTE_PENDIENTE = { decision: "DEC-COM-029" } as const;
const textos = [{ como: "FUNCION", archivo: ARCHIVO_DE_TEXTOS, nombre: "textosDeGastos" }] as const;

export const TEXTOS_DE_GASTOS = {
  "compras.gasto.titulo_lista": {
    porDefecto: "Gastos",
    usos: [
      ...textos,
      { como: "FUNCION", archivo: "apps/web/ui/navegacion/menu.ts", nombre: "FILAS_DEL_MENU" },
    ],
    fuente: FUENTE,
  },
  "compras.gasto.nuevo": { porDefecto: "Nuevo gasto", usos: textos, fuente: FUENTE },
  "compras.gasto.rubro": { porDefecto: "Rubro", usos: textos, fuente: FUENTE },
  "compras.gasto.porcentaje": { porDefecto: "Porcentaje", usos: textos, fuente: FUENTE },
  "compras.gasto.sin_sucursal": {
    porDefecto: "Sin sucursal (administración central)",
    usos: textos,
    fuente: FUENTE,
  },
  "compras.gasto.periodo": { porDefecto: "Período", usos: textos, fuente: FUENTE },
  "compras.gasto.a_pagar": { porDefecto: "A pagar", usos: textos, fuente: FUENTE },
  "compras.gasto.aviso_repetido": {
    porDefecto: "Ya hay un gasto del mismo proveedor por el mismo importe en los últimos 7 días",
    usos: textos,
    fuente: FUENTE,
  },
  "compras.gasto.agregar_rubro": {
    porDefecto: "Agregar rubro",
    usos: textos,
    fuente: FUENTE_PENDIENTE,
  },
  "compras.gasto.suma_de_porcentajes": {
    porDefecto: "Los porcentajes tienen que sumar 100",
    usos: ["DE_FICHA"],
    fuente: FUENTE_PENDIENTE,
  },
} as const;
