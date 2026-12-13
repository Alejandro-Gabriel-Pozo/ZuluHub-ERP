import { TEXTOS_DE_NO_OFRECER } from "./textos-de-no-ofrecer";
import { TEXTOS_DEL_PORTAL } from "./textos-del-portal";
import type { UsoDeTexto } from "./uso-y-fuente-de-texto";

const USO_EN_EL_LIBRO: UsoDeTexto = {
  como: "FUNCION",
  archivo: "apps/web/ui/plantillas/vidriera/PlantillaLibro.tsx",
  nombre: "PlantillaLibro",
};

/**
 * Los textos de la carta pública (C-2): lo que lee el comensal. En su archivo para que `catalogo.ts` no pase el tope de líneas; `CATALOGO_DE_TEXTOS` los suma con un spread.
 */
export const TEXTOS_DE_CARTA_PUBLICA = {
  // La pantalla «Portal» de la empresa (DEC-CAT-008): sus textos nuevos viven en `textos-del-portal.ts`.
  ...TEXTOS_DEL_PORTAL,
  // «No ofrecer hoy» de la pantalla de una sección (0174, DEC-CAT-043): sus textos viven en `textos-de-no-ofrecer.ts`.
  ...TEXTOS_DE_NO_OFRECER,
  // Carta pública (C-2): lo que lee el comensal. La interfaz recibe estos textos ya resueltos.
  "vidriera.buscar.etiqueta": { porDefecto: "Buscar en la carta" },
  "vidriera.buscar.un_resultado": { porDefecto: "1 resultado" },
  "vidriera.buscar.resultados": { porDefecto: "{cantidad} resultados", marcadores: ["cantidad"] },
  "vidriera.buscar.sin_resultados": {
    porDefecto: "No hay nada que diga «{texto}».",
    largoMaximo: 120,
    marcadores: ["texto"],
  },
  "vidriera.buscar.limpiar": { porDefecto: "Limpiar búsqueda" },
  "vidriera.indice.titulo": { porDefecto: "Secciones" },
  "vidriera.indice.ir": { porDefecto: "Ir al índice de secciones" },
  "vidriera.producto.agotado": { porDefecto: "Agotado" },
  "vidriera.producto.precios": { porDefecto: "Precios" },
  "vidriera.producto.cerrar": { porDefecto: "Cerrar" },
  "vidriera.producto.volver": { porDefecto: "Volver a la carta" },
  "vidriera.producto.ver_toda": { porDefecto: "Ver toda la carta" },
  "vidriera.producto.compartir": { porDefecto: "Compartir" },
  "vidriera.producto.enlace_copiado": { porDefecto: "Enlace copiado" },
  "vidriera.producto.enlace_no_copiado": {
    porDefecto: "No se pudo copiar el enlace. Probá de nuevo.",
    largoMaximo: 120,
  },
  "vidriera.producto.no_esta": { porDefecto: "Este producto ya no está en la carta." },
  // La línea corta de un plato con muchas opciones (dueño, 02/12/2026): «Con guarnición a elección», «Con salsa a elección». El grupo es dato de la carta.
  "vidriera.producto.con_a_eleccion": {
    porDefecto: "Con {grupo} a elección",
    marcadores: ["grupo"],
    usos: [
      {
        como: "FUNCION",
        archivo: "src/capacidades/experiencia/vidriera/vista.ts",
        nombre: "armarVistaDeVidriera",
      },
    ],
    fuente: { decision: "DEC-CAT-016" },
  },
  "vidriera.pie.iva": { porDefecto: "Los precios incluyen IVA." },
  // «Conectá tu cuenta de fotos» (cuentas de imagen declaradas, 0102): PROPUESTA de la sesión de construcción, pendiente del OK del dueño (DEC-CAT-001). CD-2 y CD-4 no están; los errores son el genérico aprobado.
  "catalogo.cuentas_de_fotos.titulo": {
    porDefecto: "Conectá tu cuenta de fotos",
    fuente: { decision: "DEC-CAT-001" },
  },
  "catalogo.cuentas_de_fotos.cuenta": {
    porDefecto: "Pegá el nombre de tu cuenta",
    usos: [{ como: "DATO", dato: "cuenta-de-foto" }],
    fuente: { decision: "DEC-CAT-001" },
  },
  // Foto por plato (DEC-CAT-044): checkbox junto al campo de la foto, aparte del «Ocultar» del producto entero.
  "catalogo.producto.foto_visible_en_la_carta": {
    porDefecto: "Mostrar en la carta",
    usos: [{ como: "DATO", dato: "foto-visible-de-producto" }],
    fuente: { decision: "DEC-CAT-044" },
  },
  // La foto es un caso de uso aparte de la ficha (DEC-CAT-044): si falla DESPUÉS de que la ficha ya guardó, este texto (no el genérico) deja claro que lo demás sí se guardó.
  "catalogo.error.foto_no_se_guardo": {
    porDefecto: "Guardamos los demás datos, pero no la foto. Volvé a intentar.",
    fuente: { decision: "DEC-CAT-045" },
  },
  // Capa Libro (L1+L2a): inventario aceptado por el orquestador, ver DEC-CAT-003.
  "vidriera.libro.desliza": {
    porDefecto: "Desliza para ver el menú",
    usos: [USO_EN_EL_LIBRO],
    fuente: { decision: "DEC-CAT-003" },
  },
  "vidriera.libro.indice": {
    porDefecto: "Índice",
    usos: [USO_EN_EL_LIBRO],
    fuente: { decision: "DEC-CAT-003" },
  },
  "vidriera.libro.seccion_n_de_m": {
    porDefecto: "Sección {n} de {m}",
    marcadores: ["n", "m"],
    usos: [USO_EN_EL_LIBRO],
    fuente: { decision: "DEC-CAT-003" },
  },
  "vidriera.libro.anterior": {
    porDefecto: "Anterior",
    usos: [USO_EN_EL_LIBRO],
    fuente: { decision: "DEC-CAT-003" },
  },
  "vidriera.libro.siguiente": {
    porDefecto: "Siguiente",
    usos: [USO_EN_EL_LIBRO],
    fuente: { decision: "DEC-CAT-003" },
  },
  // Maqueta v4 del Libro (DEC-CAT-016): el título del índice y los nombres de los íconos de las redes. Los mismos nombres rotulan los campos de las redes en «Carta en línea» (DEC-CAT-019): un solo texto por red.
  "vidriera.libro.menu": {
    porDefecto: "Menú",
    usos: [USO_EN_EL_LIBRO],
    fuente: { decision: "DEC-CAT-016" },
  },
  // La guía de la carta (dueño, 02/12/2026): el enlace de la tarjeta lo aprobó la maqueta («Sí a las 4», DEC-CAT-020); el título «Guía de la carta» y su subtítulo los pidió el dueño
  // después, cuando la guía pasó a armarse con los grupos marcados (DEC-CAT-023).
  "vidriera.guia.titulo": {
    porDefecto: "Guía de la carta",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/vidriera/GuiaDelLibro.tsx",
        nombre: "GuiaDelLibro",
      },
    ],
    fuente: { decision: "DEC-CAT-023" },
  },
  "vidriera.guia.subtitulo": {
    porDefecto: "Salsas, guarniciones, aderezos y otras preparaciones",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/vidriera/GuiaDelLibro.tsx",
        nombre: "GuiaDelLibro",
      },
    ],
    fuente: { decision: "DEC-CAT-023" },
  },
  "vidriera.guia.enlace": {
    porDefecto: "¿No conocés alguna? Ver la guía",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/vidriera/DetalleDeProducto.tsx",
        nombre: "DetalleDeProducto",
      },
    ],
    fuente: { decision: "DEC-CAT-020" },
  },
  "vidriera.libro.red_instagram": {
    porDefecto: "Instagram",
    usos: [USO_EN_EL_LIBRO, { como: "DATO", dato: "instagram-de-la-carta" }],
    fuente: { decision: "DEC-CAT-016" },
  },
  "vidriera.libro.red_whatsapp": {
    porDefecto: "WhatsApp",
    usos: [USO_EN_EL_LIBRO, { como: "DATO", dato: "whatsapp-de-la-carta" }],
    fuente: { decision: "DEC-CAT-016" },
  },
  "vidriera.libro.red_ubicacion": {
    porDefecto: "Ubicación",
    usos: [USO_EN_EL_LIBRO, { como: "DATO", dato: "ubicacion-de-la-carta" }],
    fuente: { decision: "DEC-CAT-016" },
  },
  "vidriera.libro.red_facebook": {
    porDefecto: "Facebook",
    usos: [USO_EN_EL_LIBRO, { como: "DATO", dato: "facebook-de-la-carta" }],
    fuente: { decision: "DEC-CAT-016" },
  },
  // Modelo de la carta (DEC-CAT-004): el dueño pidió el selector Lista/Libro el 27/11/2026. «Lista» y «Libro» son de `portal-de-la-empresa.html` (aprobados); «Modelo» es propuesta aceptada por delegación (fila 173).
  "catalogo.carta.mensaje_de_portada": {
    porDefecto: "Mensaje de portada",
    usos: [{ como: "DATO", dato: "mensaje-de-portada-de-la-carta" }],
    fuente: { decision: "DEC-CAT-004" },
  },
  // Dirección elegida de la carta (DEC-CAT-017): «Nombre de la dirección», aprobado por el dueño el 01/12/2026, y «Ese nombre ya está en uso», aprobado el 02/12/2026. La portada del Libro (DEC-CAT-018):
  // «Imagen de portada» es SUPUESTO (DEC-CAT-018) hasta que el dueño confirme el rótulo (cuesta cambiar este texto); su campo reusa los textos del logo («Dirección de la imagen», «Quitar», «La dirección no sirve»), sin duplicarlos.
  "catalogo.carta.nombre_de_direccion": {
    porDefecto: "Nombre de la dirección",
    usos: [{ como: "DATO", dato: "nombre-de-direccion-de-la-carta" }],
    fuente: { decision: "DEC-CAT-017" },
  },
  "catalogo.carta.portada": {
    porDefecto: "Imagen de portada",
    usos: [{ como: "DATO", dato: "portada-de-la-carta" }],
    fuente: { decision: "DEC-CAT-018" },
  },
  "catalogo.error.nombre_de_direccion_en_uso": {
    porDefecto: "Ese nombre ya está en uso",
    usos: [{ como: "DATO", dato: "nombre-de-direccion-de-la-carta" }],
    fuente: { decision: "DEC-CAT-017" },
  },
  "catalogo.carta.modelo": {
    porDefecto: "Modelo",
    usos: [{ como: "DATO", dato: "modelo-de-la-carta" }],
    fuente: { decision: "DEC-CAT-004" },
  },
  "catalogo.carta.modelo_lista": {
    porDefecto: "Lista",
    usos: [{ como: "DATO", dato: "modelo-de-la-carta" }],
    fuente: { decision: "DEC-CAT-004" },
  },
  "catalogo.carta.modelo_libro": {
    porDefecto: "Libro",
    usos: [{ como: "DATO", dato: "modelo-de-la-carta" }],
    fuente: { decision: "DEC-CAT-004" },
  },
} as const;
