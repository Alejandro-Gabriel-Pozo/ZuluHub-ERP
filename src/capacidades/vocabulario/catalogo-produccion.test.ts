import { describe, expect, it } from "vitest";
import { CATALOGO_DE_TEXTOS } from "./catalogo";

/** Los textos de E6 son exactamente los de los prototipos que el dueño aprobó el 09/11/2026 y ninguno más (el generador de la pantalla no inventa). */
const propios = (prefijos: readonly string[]): Record<string, string> =>
  Object.fromEntries(
    Object.entries(CATALOGO_DE_TEXTOS)
      .filter(([clave]) => prefijos.some((p) => clave.startsWith(p)))
      .map(([clave, d]) => [clave, d.porDefecto]),
  );

describe("los textos de producción, receta y lotes", () => {
  it("producción: los de produccion.html «Textos aprobados»", () => {
    expect(Object.values(propios(["produccion."]))).toEqual([
      "Producción",
      "Nueva orden",
      "Orden",
      "Tanda",
      "Abierta",
      "Cerrada",
      "Cancelada",
      "Anulada",
      "Cantidad a producir",
      "Consume",
      "Obtiene",
      "En stock",
      // Aprobados por el dueño el 14/11/2026 (decisiones-del-dueno-2026-11.md).
      "Rinde",
      "La receta cambió desde que abriste la orden",
      "Costo estimado",
      "Abrir orden",
      "Cerrar con lo real",
      "Cerrar la orden",
      "Cancelar la orden",
      "Anular la orden",
      "Cantidad obtenida",
      "Vence",
      "Lote",
      "Costo por unidad",
      "Stock insuficiente",
      "Producir igual",
      "Se produce en tanda",
      "Se arma al usarlo",
      // PRO-A: franja y aviso del elaborado, aprobados por el dueño el 25/11/2026 (TP-4, TP-5 y TP-9).
      "Tiene stock propio: {existencia}",
      "No tiene stock propio: descuenta sus ingredientes.",
      "Al encenderlo, este producto deja de descontar sus ingredientes al venderse: se descuentan al producir.",
      "Hay cuentas abiertas con este plato. Al cerrarlas se descontará el plato y no sus ingredientes. ¿Confirmás?",
      // Conciliar al reponer (PR-PRO-1): los 8 textos del brief aceptados por el orquestador (delegación fila 173, 05/12/2026) y por el dueño («Diferencia de la tanda», «Más de lo esperado»); la pregunta, con la redacción del dueño del 06/12/2026 (DEC-PRO-113).
      "¿Cuánto queda de {producto}?",
      "Según los registros, deberían quedar {cantidad}.",
      "No sé",
      "Pendiente de conciliación",
      "Diferencia de la tanda",
      "Más de lo esperado",
      "Escribí cuánto quedó, con el 0 si no queda nada, o elegí «No sé».",
      // Anular con el lote ya usado (DEC-PRO-116).
      "De ese lote ya se usó una parte y la orden no se puede anular. Quien administra el stock puede corregir la diferencia con un ajuste.",
      "Cargá lo que quedó en la unidad del producto.",
      // produccion.html, textos sin fila en «Textos aprobados» aceptados por delegación (DEC-0555).
      "Todas",
      "Abiertas",
      "Consumió",
      "Orden anulada",
      "Se devuelve lo consumido y se saca lo producido. Queda el registro de la orden.",
      "Esperado {esperado} · obtenido {obtenido}",
      "No se puede enviar sin conexión.",
    ]);
  });
  it("receta: los de receta.html «Textos aprobados», con la receta propia por sucursal (DEC-PRO-006)", () => {
    expect(Object.values(propios(["receta."]))).toEqual([
      "Recetas",
      "Sin receta",
      "Con receta",
      "Este producto no tiene receta",
      "Versión",
      "vigente",
      // Receta propia por sucursal: aprobados el 09/11/2026 en receta.html y aceptados por delegación (fila 173), DEC-PRO-006.
      "Receta de la central",
      "Receta propia de esta sucursal",
      "Guardar como receta propia",
      "Volver a la central",
      "La central cambió",
      // Versiones y «Comparar» (entrega 2 de Recetas), propuestos y aceptados por delegación (fila 173), DEC-PRO-007.
      "Agregado",
      "Quitado",
      "Cambió",
      "No hay cambios.",
      // «Antes… → ahora…» de «Comparar», aprobados por el dueño el 02/12/2026 (DEC-PRO-008).
      "Antes",
      "ahora",
      // Food cost y margen en la ficha, aprobados por el dueño el 02/12/2026 (DEC-PRO-009).
      "Precio sin IVA",
      "Sin dato",
      // Food cost con las opciones elegibles, aprobado por el dueño el 16/12/2026 (DEC-PRO-114).
      "Plato con la opción",
      "Se cobra {importe} de más",
      "Ingredientes",
      "Merma",
      "Bruto",
      "Costo",
      "Food cost",
      "Margen",
      "Según lo que elija el cliente",
      "No entran en el costo",
      "Editar",
      "Guardar como versión {numero}",
      "Versiones",
      "Comparar",
      // Pantalla de Recetas, «ver» (REC-A): aprobados por el dueño (13, 14 y 15/11/2026; `recetas-pantalla.md` §5).
      "Neto",
      "Rinde",
      "Pasos",
      "Costo de la comida",
      "Todas",
      // Pantalla de Recetas, guardar (REC-B).
      "Costo antes",
      "Costo ahora",
      "Diferencia",
      "Volver a editar",
      "Se creó sin controlar el stock",
      "Agregar ingrediente",
      "Nueva receta",
      "Ficha de cocina",
      "Esta acción no está permitida",
    ]);
  });
  it("lotes: los de control.html «Textos nuevos»", () => {
    expect(Object.values(propios(["lotes."]))).toEqual([
      "Cuarentena",
      "En cuarentena",
      "En revisión",
      "Liberar",
      "Rechazar",
      "Dejar en revisión",
      "No se puede vender ni usar",
      "Por vencer",
      "Vencido",
      "Vence hoy",
      "Vence en {dias} días",
      "Dar de baja por vencimiento",
      "Se pierde",
      "Lote",
      "Vence",
      "Falta la fecha de vencimiento",
      "Ya está vencido",
      "Esta acción no está permitida",
    ]);
  });
});
