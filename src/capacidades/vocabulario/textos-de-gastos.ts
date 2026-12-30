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
/** GS-3: el aviso lo aprobó el dueño el 04/12/2026 (DEC-COM-035); los otros cuatro los aceptó el orquestador por delegación (DEC-COM-036). */
const FUENTE_DEL_AVISO = { decision: "DEC-COM-035" } as const;
const FUENTE_DEL_AJUSTE = { decision: "DEC-COM-036" } as const;
/** GS-MARCA: los dos textos de «Esa salida ya tiene factura» los aprobó el dueño el 04/12/2026 (DEC-COM-067). */
const FUENTE_DE_LA_MARCA = { decision: "DEC-COM-067" } as const;
/** «Repartir por porcentaje» en rubros (dueño, 29/12: A-117 y DEC-COM-277); los dos rótulos y el aviso del rubro en cero los aceptó el orquestador (DEC-COM-296). */
const FUENTE_DEL_REPARTO = { decision: "DEC-COM-296" } as const;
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
  "compras.gasto.rubro": {
    porDefecto: "Rubro",
    // GS-CAJA (DEC-COM-053): el dueño aprobó reutilizarlo en el campo «Rubro» de la pantalla «Salida de dinero» de Caja.
    usos: [
      ...textos,
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/caja/FormularioDeSalidaDeDinero.cliente.tsx",
        nombre: "FormularioDeSalidaDeDinero",
      },
    ],
    fuente: FUENTE,
  },
  "compras.gasto.porcentaje": { porDefecto: "Porcentaje", usos: textos, fuente: FUENTE },
  "compras.gasto.repartir_por": {
    porDefecto: "Repartir por",
    usos: textos,
    fuente: FUENTE_DEL_REPARTO,
  },
  "compras.gasto.neto_a_repartir": {
    porDefecto: "Neto a repartir",
    usos: textos,
    fuente: FUENTE_DEL_REPARTO,
  },
  "compras.gasto.rubro_sin_importe": {
    porDefecto: "Cada rubro tiene que llevar algo del gasto. Revisá los porcentajes.",
    largoMaximo: 120,
    usos: ["DE_FICHA"],
    fuente: FUENTE_DEL_REPARTO,
  },
  "compras.gasto.sin_sucursal": {
    porDefecto: "Sin sucursal (administración central)",
    usos: textos,
    fuente: FUENTE,
  },
  "compras.gasto.periodo": { porDefecto: "Período", usos: textos, fuente: FUENTE },
  // El período del gasto, para los informes (dueño, 29/12).
  "compras.gasto.periodo_del_gasto": {
    porDefecto: "Período del gasto",
    usos: textos,
    fuente: { decision: "DEC-COM-280" },
  },
  "compras.gasto.aviso_periodo_del_gasto": {
    porDefecto: "El período del gasto no es el del comprobante.",
    usos: textos,
    fuente: { decision: "DEC-COM-280" },
  },
  "compras.gasto.a_pagar": { porDefecto: "A pagar", usos: textos, fuente: FUENTE },
  "compras.gasto.aviso_repetido": {
    porDefecto: "Ya hay un gasto del mismo proveedor por el mismo importe en los últimos 7 días",
    usos: textos,
    fuente: FUENTE,
  },
  "compras.gasto.agregar_rubro": {
    porDefecto: "Agregar rubro",
    usos: [
      ...textos,
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/caja/FormularioDeSalidaDeDinero.cliente.tsx",
        nombre: "FormularioDeSalidaDeDinero",
      },
    ],
    fuente: FUENTE_PENDIENTE,
  },
  "compras.gasto.suma_de_porcentajes": {
    porDefecto: "Los porcentajes tienen que sumar 100",
    usos: ["DE_FICHA"],
    fuente: FUENTE_PENDIENTE,
  },
  "compras.gasto.ajustar_imputacion": {
    porDefecto: "Ajustar imputación",
    usos: textos,
    fuente: FUENTE_DEL_AJUSTE,
  },
  "compras.gasto.motivo_del_ajuste": {
    porDefecto: "Motivo del ajuste",
    usos: textos,
    fuente: FUENTE_DEL_AJUSTE,
  },
  "compras.gasto.ajuste_no_cambia_deuda": {
    porDefecto:
      "El ajuste no cambia el cargo, el IVA ni lo que se le debe al proveedor por sucursal",
    largoMaximo: 120,
    usos: textos,
    fuente: FUENTE_DEL_AVISO,
  },
  "compras.gasto.historial_de_imputacion": {
    porDefecto: "Historial de imputación",
    usos: textos,
    fuente: FUENTE_DEL_AJUSTE,
  },
  "compras.gasto.aviso_salida_de_caja": {
    porDefecto:
      "Hay una salida de caja por el mismo importe en esta sucursal en los últimos 15 días",
    largoMaximo: 120,
    usos: textos,
    fuente: FUENTE_DE_LA_MARCA,
  },
  "compras.salida.marcar_con_factura": {
    porDefecto: "Esa salida ya tiene factura",
    usos: textos,
    fuente: FUENTE_DE_LA_MARCA,
  },
  "compras.gasto.imputacion_cambio": {
    porDefecto: "La imputación cambió mientras la mirabas; revisá la vigente",
    usos: ["DE_FICHA"],
    fuente: FUENTE_DEL_AJUSTE,
  },
} as const;
