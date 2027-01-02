/** Producto de tipo servicio (0426): la casilla del alta, su aviso antes de guardar y el dato fijo de la ficha. Aparte por el tope de líneas. */
export const TEXTOS_DE_PRODUCTO_SERVICIO = {
  "catalogo.dato.es_un_servicio": {
    porDefecto: "Es un servicio",
    usos: [{ como: "DATO", dato: "tipo-de-producto" }],
    fuente: { decision: "DEC-CAT-104" },
  },
  "catalogo.alta.servicio_no_cambia": {
    largoMaximo: 160,
    porDefecto:
      "No se puede cambiar después. Si te equivocás, cambiale el nombre a este producto, desactivalo y creá otro.",
    usos: [{ como: "DATO", dato: "tipo-de-producto" }],
    fuente: { decision: "DEC-CAT-104" },
  },
  "catalogo.dato.tipo": {
    porDefecto: "Tipo",
    usos: [{ como: "DATO", dato: "tipo-de-producto" }],
    fuente: { decision: "DEC-CAT-104" },
  },
  "catalogo.tipo.servicio": {
    porDefecto: "Servicio",
    usos: [{ como: "DATO", dato: "tipo-de-producto" }],
    fuente: { decision: "DEC-CAT-104" },
  },
  "catalogo.promocion.error_servicio": {
    porDefecto: "«{lugar}» lleva un servicio. Un servicio no entra en una promoción: sacalo.",
    marcadores: ["lugar"],
    largoMaximo: 120,
    usos: ["DE_FICHA"],
    fuente: { decision: "DEC-CAT-104" },
  },
  "catalogo.promocion.error_solo_servicios": {
    porDefecto: "«{lugar}» tiene solo servicios. Elegí otra sección.",
    marcadores: ["lugar"],
    largoMaximo: 120,
    usos: ["DE_FICHA"],
    fuente: { decision: "DEC-CAT-104" },
  },
  "catalogo.promocion.seccion_con_servicios": {
    porDefecto:
      "Los servicios de esta sección no entran. Un paquete se carga como un servicio con su precio.",
    largoMaximo: 120,
    usos: ["DE_FICHA"],
    fuente: { decision: "DEC-CAT-104" },
  },
} as const;
