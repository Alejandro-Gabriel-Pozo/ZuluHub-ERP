/** Los rótulos de las tolerancias de compras (DEC-COM-226). */
const DE_LA_PANTALLA = { decision: "DEC-COM-226" } as const;
const USO = [
  {
    como: "FUNCION",
    archivo: "apps/web/ui/plantillas/compras/diferencias/textos-de-tolerancias.ts",
    nombre: "textosDeTolerancias",
  },
] as const;

export const TEXTOS_DE_TOLERANCIAS_DE_COMPRAS = {
  "compras.tolerancia.cantidad": {
    porDefecto: "Cantidad de más (%)",
    usos: USO,
    fuente: DE_LA_PANTALLA,
  },
  "compras.tolerancia.precio": { porDefecto: "Precio (%)", usos: USO, fuente: DE_LA_PANTALLA },
  "compras.tolerancia.importe": { porDefecto: "Importe máximo", usos: USO, fuente: DE_LA_PANTALLA },
  "compras.tolerancia.recepcion": {
    porDefecto: "Recepción de más (%)",
    usos: USO,
    fuente: DE_LA_PANTALLA,
  },
} as const;
