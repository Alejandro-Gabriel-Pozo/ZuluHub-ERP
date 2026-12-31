/** Errores de una orden de producción con texto propio. En su archivo para que el de producción no pase de 400 líneas. */
export const TEXTOS_DE_ERRORES_DE_ORDEN = {
  "produccion.error.conciliacion_invalida": {
    porDefecto: "Escribí cuánto quedó, con el 0 si no queda nada, o elegí «No sé».",
    usos: [
      {
        como: "FUNCION",
        archivo: "src/capacidades/experiencia/respuesta-de-produccion.ts",
        nombre: "CLAVES_DE_ERRORES_DE_PRODUCCION",
      },
    ],
    fuente: { decision: "DEC-PRO-106" },
  },
  "produccion.error.lote_ya_usado": {
    porDefecto:
      "De ese lote ya se usó una parte y la orden no se puede anular. Quien administra el stock puede corregir la diferencia con un ajuste.",
    usos: [
      {
        como: "FUNCION",
        archivo: "src/capacidades/experiencia/respuesta-de-produccion.ts",
        nombre: "CLAVES_DE_ERRORES_DE_PRODUCCION",
      },
    ],
    largoMaximo: 160,
    fuente: { decision: "DEC-PRO-116" },
  },
} as const;
