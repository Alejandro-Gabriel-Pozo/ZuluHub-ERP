/** Cerrar la caja con diferencia pide decir por qué (auditoría de plata, punto 18; textos aprobados el 29/12/2026, DEC-CAJ-170). */
export const TEXTOS_DE_LA_DIFERENCIA_DEL_ARQUEO = {
  "caja.arqueo.explicacion_de_la_diferencia": { porDefecto: "¿Por qué hay diferencia?" },
  "caja.arqueo.no_se_de_donde_sale": { porDefecto: "No sé de dónde sale" },
  "caja.error.falta_explicar_la_diferencia": {
    porDefecto: "Explicá la diferencia para cerrar.",
    usos: [
      {
        como: "FUNCION",
        archivo: "src/composicion/errores-de-caja.ts",
        nombre: "traducirErrorDeCaja",
      },
    ],
    fuente: { decision: "DEC-CAJ-170" },
  },
} as const;
