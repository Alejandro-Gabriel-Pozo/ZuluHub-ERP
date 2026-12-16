import { RUTA_DE_LA_CARTA_EN_LINEA } from "../plantillas/carta/modelo-de-carta-en-linea";
import { RUTA_DE_PRODUCTOS } from "../plantillas/catalogo/filtros-de-productos";
import { RUTA_DE_FAMILIAS } from "../plantillas/catalogo/modelo-de-familias";
import { RUTA_DE_CLASIFICACION } from "../plantillas/catalogo/modelo-de-clasificacion";
import { RUTA_DE_SECCIONES } from "../plantillas/catalogo/modelo-de-secciones";
import { RUTA_DE_NUEVA_PROMOCION } from "../plantillas/promociones/modelo-de-promocion";
import { RUTA_DE_PRODUCCION } from "../plantillas/produccion/filtros-de-ordenes";
import { RUTA_DEL_PORTAL } from "../plantillas/portal/modelo-de-portal";
import { RUTA_DE_RECETAS } from "../plantillas/recetas/filtros-de-recetas";
import { RUTAS_DE_STOCK } from "../plantillas/stock/rutas-de-stock";

/**
 * Las filas del área Catálogo del menú (productos, carta, stock y producción). Es SOLO una parte de la tabla del menú (`menu.ts`, que las compone en el orden de las áreas y es la única fuente que lee el resto): sumar una pantalla de este
 * área es sumar UNA fila acá. Los tipos y las reglas viven en `menu.ts`, que comprueba cada fila contra ellos al componerlas. Previene: que la tabla pase el tope de largo de archivo
 * (deuda `archivo-grande`).
 */
export const FILAS_DE_CATALOGO = [
  {
    tipo: "pantalla",
    clave: "productos",
    area: "catalogo",
    grupo: "productos",
    modulo: "catalogo",
    accion: "productos.ver",
    perilla: null,
    href: RUTA_DE_PRODUCTOS,
    etiqueta: "catalogo.lista.titulo",
    departamento: null,
  }, // Clasificación comercial (A14): solo gerente y administrador (`productos.editar`; maqueta `clasificacion.html`: el operador no ve la entrada). Su rótulo es el título aprobado «Clasificación comercial».
  {
    tipo: "pantalla",
    clave: "clasificacion",
    area: "catalogo",
    grupo: "productos",
    modulo: "catalogo",
    accion: "productos.editar",
    perilla: null,
    href: RUTA_DE_CLASIFICACION,
    etiqueta: "catalogo.clasificacion.titulo",
    departamento: null,
  },

  // «Promociones» (E8-T10; dueño, 15/12/2026, vía Padre: la fila abre directo «Nueva promoción»; la lista de promociones es un tramo siguiente): en Catálogo, grupo «Productos», para quien puede crear
  // productos (`productos.crear`, lo que `crearConjunto` exige primero) y solo si el plan trae la perilla `conjuntos`: sin ella no se ofrece. Rótulo: «Promociones» (DEC-CAT-056).
  {
    tipo: "pantalla",
    clave: "promociones",
    area: "catalogo",
    grupo: "productos",
    modulo: "catalogo",
    accion: "productos.crear",
    perilla: "conjuntos",
    href: RUTA_DE_NUEVA_PROMOCION,
    etiqueta: "catalogo.promocion.menu",
    departamento: null,
  },
  // «Secciones» (A8; dueño, 13/11/2026, `decisiones-del-dueno-2026-11.md` línea 110): en Catálogo, grupo «Carta». Módulo `catalogo` y acción `productos.ver`, las de su consulta (S7 de la ficha: la celda de la maqueta del menú dice `vidriera` y `vidrieras.ver`, pero el servidor resuelve estas).
  {
    tipo: "pantalla",
    clave: "secciones",
    area: "catalogo",
    grupo: "carta",
    modulo: "catalogo",
    accion: "productos.ver",
    perilla: null,
    href: RUTA_DE_SECCIONES,
    etiqueta: "catalogo.seccion.titulo",
    departamento: null,
  },
  // «Familias» (C1, dueño: pantalla de familias): en Catálogo, grupo «Carta», con la acción de su consulta (`productos.ver`, los tres roles; quien opera las ve y no las cambia). Rótulo corto aprobado el 13/11/2026.
  {
    tipo: "pantalla",
    clave: "familias",
    area: "catalogo",
    grupo: "carta",
    modulo: "catalogo",
    accion: "productos.ver",
    perilla: null,
    href: RUTA_DE_FAMILIAS,
    etiqueta: "catalogo.familia.titulo",
    departamento: null,
  },
  // «Carta en línea» (C1; dueño, 27/11/2026: la pantalla existía y no tenía entrada): en Catálogo, grupo «Carta», con el módulo y la acción de su consulta (`vidrieras.ver`) y la perilla que
  // la habilita (`vidriera_por_qr`, un extra de pago: sin ella no se ofrece). Rótulo: el título aprobado de la pantalla. «Cuentas de fotos» NO lleva entrada (DEC-CAT-002): se llega por la dirección.
  {
    tipo: "pantalla",
    clave: "carta-en-linea",
    area: "catalogo",
    grupo: "carta",
    modulo: "vidriera",
    accion: "vidrieras.ver",
    perilla: "vidriera_por_qr",
    href: RUTA_DE_LA_CARTA_EN_LINEA,
    etiqueta: "catalogo.carta.titulo",
    departamento: null,
  },
  // «Portal» de la empresa (E-1; DEC-CAT-008): en Catálogo, grupo «Carta», junto a «Carta en línea». SUPUESTO (DEC-CAT-008): el módulo y la perilla son los de la carta (`vidriera_por_qr`: es la que
  // gobierna si el portal se sirve, 0083). Rótulo: el título de la pantalla.
  {
    tipo: "pantalla",
    clave: "portal",
    area: "catalogo",
    grupo: "carta",
    modulo: "vidriera",
    accion: "vidrieras.ver",
    perilla: "vidriera_por_qr",
    href: RUTA_DEL_PORTAL,
    etiqueta: "portal.titulo",
    departamento: null,
  },
  {
    tipo: "pantalla",
    clave: "stock",
    area: "catalogo",
    grupo: "stock",
    modulo: "stock",
    accion: "stock.ver",
    perilla: null,
    href: RUTAS_DE_STOCK.entrada,
    etiqueta: "stock.pantalla.stock",
    departamento: null,
  },
  {
    tipo: "pantalla",
    clave: "produccion",
    area: "catalogo",
    grupo: "produccion",
    modulo: "produccion",
    accion: "transformaciones.ver",
    perilla: null,
    href: RUTA_DE_PRODUCCION,
    etiqueta: "produccion.pantalla.produccion",
    departamento: null,
  },
  // «Recetas» (REC-A; plan de producción del día uno, 25/11/2026, DEC-1053): módulo `stock` y acción `stock.ver`, las de su consulta (la receta es de la empresa; supuesto S2 de `recetas-pantalla.md`: la
  // celda de la maqueta del menú dice `produccion`, que sigue «en desarrollo»). Va en el grupo «Producción».
  {
    tipo: "pantalla",
    clave: "recetas",
    area: "catalogo",
    grupo: "produccion",
    modulo: "stock",
    accion: "stock.ver",
    perilla: null,
    href: RUTA_DE_RECETAS,
    etiqueta: "receta.pantalla.recetas",
    departamento: null,
  },
] as const;
