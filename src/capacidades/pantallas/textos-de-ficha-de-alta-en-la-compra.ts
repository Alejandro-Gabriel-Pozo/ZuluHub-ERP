/** Lo de «Nuevo producto» en la ficha de «Nueva compra» (DEC-COM-210), aparte para que la ficha no pase el tope de líneas. */
const DEL_ALTA_DE_PRODUCTO = {
  decidio: "el dueño, 22/12 (DEC-COM-210); textos ya aprobados, aceptados (fila 173)",
  donde: "arquitectura/decisiones/registro/DEC-COM-210.json (todavía no está en Pedernal-docs)",
};

const BOTONES = [
  {
    id: "nuevo-producto",
    texto: "catalogo.lista.nuevo",
    hace: { envia: "productos.crear" },
    sinPermiso: "AUSENTE",
  },
  {
    id: "guardar-producto",
    texto: "catalogo.accion.guardar",
    hace: { envia: "productos.crear" },
    sinPermiso: "AUSENTE",
  },
] as const;

const TEXTOS = {
  "catalogo.lista.nuevo": {
    usos: ["botón y título de la hoja del producto nuevo"],
    fuente: DEL_ALTA_DE_PRODUCTO,
  },
  "catalogo.lista.que_es": {
    usos: ["selector de la clase del producto nuevo"],
    fuente: DEL_ALTA_DE_PRODUCTO,
  },
  "catalogo.dato.unidad": {
    usos: ["unidad base del producto nuevo"],
    fuente: DEL_ALTA_DE_PRODUCTO,
  },
  "catalogo.dato.alicuota_de_iva": {
    usos: ["alícuota opcional del producto nuevo"],
    fuente: DEL_ALTA_DE_PRODUCTO,
  },
  "catalogo.accion.guardar": {
    usos: ["botón que crea el producto"],
    fuente: DEL_ALTA_DE_PRODUCTO,
  },
  "catalogo.clase.materia_prima": {
    usos: ["opción de clase del producto nuevo"],
    fuente: DEL_ALTA_DE_PRODUCTO,
  },
  "catalogo.clase.insumo": {
    usos: ["opción de clase del producto nuevo"],
    fuente: DEL_ALTA_DE_PRODUCTO,
  },
  "catalogo.clase.reventa": {
    usos: ["opción de clase del producto nuevo"],
    fuente: DEL_ALTA_DE_PRODUCTO,
  },
  "catalogo.alicuota.5": { usos: ["opción de alícuota 5 %"], fuente: DEL_ALTA_DE_PRODUCTO },
  "catalogo.alicuota.2_5": { usos: ["opción de alícuota 2,5 %"], fuente: DEL_ALTA_DE_PRODUCTO },
  "catalogo.alicuota.0": { usos: ["opción de alícuota 0 %"], fuente: DEL_ALTA_DE_PRODUCTO },
  "catalogo.error.falta_el_nombre": {
    usos: ["rechazo del alta sin nombre"],
    fuente: DEL_ALTA_DE_PRODUCTO,
  },
  "catalogo.error.nombre_repetido": {
    usos: ["rechazo del alta con un nombre que ya existe"],
    fuente: DEL_ALTA_DE_PRODUCTO,
  },
  "receta.edicion.sin_control_de_stock": {
    usos: ["aviso: el producto se creó sin controlar el stock"],
    fuente: DEL_ALTA_DE_PRODUCTO,
  },
} as const;

export const ALTA_EN_LA_COMPRA = {
  archivos: [
    "apps/web/ui/plantillas/compras/nueva/AltaDeProductoEnLaCompra.cliente.tsx",
    "src/composicion/alta-de-producto-desde-la-compra-web.ts",
  ],
  botones: BOTONES,
  textos: TEXTOS,
} as const;
