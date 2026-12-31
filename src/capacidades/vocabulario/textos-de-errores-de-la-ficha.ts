/** Errores de la ficha y el alta de producto. Aparte de `catalogo-catalogo.ts` para no pasar su tope de líneas. */
export const TEXTOS_DE_ERRORES_DE_LA_FICHA = {
  "catalogo.error.elegi_la_alicuota": { porDefecto: "Elegí la alícuota" },
  "catalogo.error.precio_invalido": { porDefecto: "Escribí un precio válido" },
  "catalogo.error.falta_el_nombre": { porDefecto: "Falta el nombre" },
  // La ficha del producto rechazada por alcance: dice por qué y quién lo resuelve (DEC-PAN-138; SUPUESTO pendiente de OK del dueño).
  "catalogo.error.necesita_todas_las_sucursales": {
    porDefecto:
      "Los productos son de toda la empresa. Pedíselo a alguien con acceso a todas las sucursales.",
    largoMaximo: 160,
    usos: [
      {
        como: "FUNCION",
        archivo: "src/composicion/errores-de-catalogo.ts",
        nombre: "errorDeAlcanceDeLaFicha",
      },
    ],
    fuente: { decision: "DEC-CAT-079" },
  },
} as const;
