/** El único texto propio del reporte de cortesías; los demás se reutilizan (ver su ficha). SUPUESTO (DEC-VEN-194): es descriptivo y calca el de «Anulaciones». */
export const TEXTOS_DEL_REPORTE_DE_CORTESIAS = {
  "ventas.cortesias.demasiadas": {
    porDefecto: "Hay demasiadas cortesías en este período. Elegí menos días.",
    largoMaximo: 120,
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/cortesias/textos-de-cortesias.ts",
        nombre: "textosDeCortesias",
      },
    ],
    fuente: { decision: "DEC-VEN-194" },
  },
} as const;
