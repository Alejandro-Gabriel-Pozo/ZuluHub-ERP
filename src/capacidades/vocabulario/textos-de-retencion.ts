/** Los textos de la habitación retenida por una consulta (DEC-RES-229). */
export const TEXTOS_DE_RETENCION = {
  "reservas.error.habitacion_retenida": {
    porDefecto:
      "La habitación está retenida por una consulta. La libera quien atiende consultas, o elegí otra",
    largoMaximo: 120,
    usos: ["DE_FICHA"],
    fuente: { decision: "DEC-RES-229" },
  },
} as const;
