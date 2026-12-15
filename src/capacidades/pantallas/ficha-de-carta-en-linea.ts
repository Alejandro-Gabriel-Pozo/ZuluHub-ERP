import type { ClaveAccion } from "../modulos/catalogo";
import type { ClaveDeTexto } from "../vocabulario/catalogo";

/**
 * LA FICHA DE LA PANTALLA «CARTA EN LÍNEA» (DDD:174: toda pantalla nace con ficha). Una ruta, `/catalogo/carta-en-linea`, de UNA sucursal: el estado de la carta y su botón, los tres textos, la identidad (cara,
 * color y logo; V1), la dirección pública con su QR y cuántos productos salen. Es solo una declaración: la comprueba `test/web/ficha-de-carta-en-linea.test.ts` contra el catálogo de textos y el de permisos.
 * No crea acciones ni permisos. Los campos y sus datos son los del formulario (`nombre-de-la-carta`, `rubro-de-la-carta`, `lugar-de-la-carta`, `cara-de-la-carta`, `color-de-la-carta`, `logo-de-la-carta`, `nombre-de-direccion-de-la-carta`, `portada-de-la-carta` y los de las cuatro redes: no se
 * repiten acá). Previene: un botón o un texto que nadie aprobó, y una acción de permiso que se mueve sin que la ficha lo note.
 *
 * Estados: sin carta (solo el formulario), fuera de línea, en línea y sin sucursal elegida (la página manda a `/sucursal`). Sin permiso, los controles salen apagados y el servidor devuelve el genérico.
 * Un modal (DEC-CAT-047): la confirmación de «Poner en línea» / «Sacar de línea», con el botón al final de la pantalla. Título «¿Poner la carta en línea?» o «¿Sacar la carta de línea?» (este con
 * «Quien escanee el QR no la va a ver.»), «Cancelar» (no envía nada; el foco vuelve al botón) y el mismo verbo, que envía (sacar, en rojo). Mientras envía no se cierra; el error queda en la hoja.
 * Diferencia con la maqueta v2: los botones de la hoja van uno debajo del otro, «Cancelar» primero, como toda hoja de confirmación de la app (`HojaDeDejarDeUsar`); la maqueta los pone en fila con el
 * verbo primero. Revertirlo cuesta cambiar el orden en `FormularioDeEstadoDeCarta.cliente.tsx`.
 *
 * Por partes (DEC-CAT-048 y DEC-CAT-049, maqueta v2): chips que son pestañas (`?seccion=`): «Portada» (todo lo anterior) y uno por sección activa con su cantidad de renglones, «Sin sección» si hay
 * alguno y «Nueva sección» (lleva a `/catalogo/secciones/nueva`). «Ver», arriba a la derecha desde cualquier chip, abre la carta pública en otra pestaña (sin dirección completa no sale). En una sección:
 * cada renglón con su miniatura, nombre, precio («Sin precio») y «Oculto»; ↑/↓ (sin confirmación; los sin sección no se ordenan) y «Agregar producto» (lleva a la pantalla de la sección). Un modal:
 * la hoja del plato (tocar un plato; una familia no abre nada) con la foto grande, «Dirección de la imagen», «Quitar», «Mostrar en la carta», «Guardar», «Ocultar» / «Volver a mostrar» (en este local,
 * sin confirmación) y «Cancelar». Sin `productos.ver` no hay chips. Diferencias con la maqueta: «Guardar» va debajo de la foto y antes de «Ocultar» (dos formularios distintos); «Nueva sección» y
 * «Agregar producto» no son altas en línea (SUPUESTO de Padre, DEC-CAT-049; revertirlo cuesta un formulario de alta en esta pantalla).
 *
 * DIFERENCIAS CON LA MAQUETA (la maqueta manda: cada desvío lleva su fundamento y lo decide el dueño):
 *  1. La maqueta de la identidad (`carta.html`) es de la EMPRESA con herencia por sucursal («Usar lo de la empresa» / «Propio»); acá cada sucursal elige su cara, su color y su logo propios (plan P4 del 16/11:
 *     «campos dentro de Carta en línea»). «Usar lo de la empresa» es la opción vacía del color y el logo vacío. Revertirlo cuesta una pantalla de empresa (otro tramo).
 *  2. El logo se pega como dirección de la imagen (fila 232, P3 «A»: dirección externa; no se suben archivos); la maqueta lo sube desde el celular. «Quitar» lo vacía.
 *  3. La cara sin elegir se muestra como «Día» (la que rige) y se guarda explícita al guardar. Los nombres «Día», «Boliche» y «Noche» y el rótulo «Cara» son SUPUESTO (DEC-0827): la maqueta los muestra, el rótulo
 *     exacto no está confirmado. Revertirlo cuesta cambiar cuatro textos del catálogo.
 *  4. El color de la empresa no se edita acá (no hay caso de uso que lo escriba): «Usar lo de la empresa» usa lo que haya. No hay selector de modelo (Libro, Cuadrícula): VYP-3.
 */

type FuenteDeTexto = Readonly<{ decidio: string; donde: string }>;
type TextoDeFicha = Readonly<{ usos: readonly string[]; fuente: FuenteDeTexto }>;
type BotonDeFicha = Readonly<{
  id: string;
  texto: ClaveDeTexto;
  hace: Readonly<{ envia: ClaveAccion }>;
  /**
   * Sin permiso: `APAGADO`, el botón sale apagado (no se esconde); `LO_RECHAZA_EL_SERVIDOR`, se ve igual y el servidor devuelve el genérico al intentarlo (regla «Interfaz sobria»: no se replica la
   * regla del backend; los platos, DEC-CAT-049).
   */
  sinPermiso: "APAGADO" | "LO_RECHAZA_EL_SERVIDOR";
}>;

export type FichaDeCartaEnLinea = Readonly<{
  archivos: readonly string[];
  rutas: readonly string[];
  botones: readonly BotonDeFicha[];
  /** Los textos de los campos del formulario, por el campo. */
  rotulos: Readonly<Record<string, ClaveDeTexto>>;
  estados: Readonly<Record<"ERROR", ClaveDeTexto>>;
  textos: Readonly<Partial<Record<ClaveDeTexto, TextoDeFicha>>>;
  estadoDeLaFicha: "EN_CONSTRUCCION" | "TERMINADA";
}>;

const DE_LA_CARTA: FuenteDeTexto = {
  decidio:
    "el dueño, filas 60 y 70 de decisiones-del-dueno-2026-11.md (aprobó la maqueta de Carta en línea); por delegación (fila 173) el orquestador acepta los textos ya aprobados",
  donde:
    "Pedernal-docs 10-ux-ui, maqueta carta-en-linea.html (Textos por aprobar y Textos ya aprobados)",
};
const DE_LA_IDENTIDAD: FuenteDeTexto = {
  decidio:
    "el dueño, 09/11/2026 (aprobó las maquetas carta.html y carta-caras.html) y fila 171 del 15/11/2026; por delegación (fila 173) el orquestador acepta el inventario de textos (DEC-0827)",
  donde:
    "Pedernal-docs 10-ux-ui, maquetas carta.html y carta-caras.html (Colores, Logo, paletas, Usar lo de la empresa); DEC-0827",
};
const DE_LA_DIRECCION: FuenteDeTexto = {
  decidio:
    "el dueño, 01/12/2026 (aprobó «Nombre de la dirección» y la maqueta v4 del Libro: portada e íconos de las redes) y 02/12/2026 («Ese nombre ya está en uso»); por delegación (fila 173) el orquestador acepta el resto (DEC-CAT-017 a 019)",
  donde:
    "Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md y la maqueta v4 del Libro; arquitectura/decisiones/registro/DEC-CAT-017.json, DEC-CAT-018.json y DEC-CAT-019.json",
};
const DE_LA_CONFIRMACION: FuenteDeTexto = {
  decidio:
    "el dueño, 13/12/2026 (aprobó la maqueta «Carta en línea con secciones» v2: «Aprobadas las dos maquetas»), DEC-CAT-047; «Cancelar» y «Cerrar» son los ya aprobados de toda hoja",
  donde:
    "maqueta «Carta en línea con secciones» v2 (tabla de textos: los dos títulos y la frase del QR), artefacto aprobado vía Padre y todavía sin copia en Pedernal-docs; arquitectura/decisiones/registro/DEC-CAT-047.json",
};
const DE_LAS_PARTES: FuenteDeTexto = {
  decidio:
    "el dueño, 13/12/2026 (aprobó la maqueta «Carta en línea con secciones» v2) y 14/12/2026 («Segunda parte»), DEC-CAT-048; los demás textos ya estaban aprobados; Padre por delegación (fila 174), DEC-CAT-049",
  donde:
    "maqueta «Carta en línea con secciones» v2 (tabla de textos: «Ver» y «Portada» nuevos; el resto, ya aprobados), artefacto aprobado vía Padre y todavía sin copia en Pedernal-docs; arquitectura/decisiones/registro/DEC-CAT-048.json y DEC-CAT-049.json",
};
const USO = "apps/web/ui/plantillas/carta/";

export const FICHA_DE_CARTA_EN_LINEA = {
  archivos: [
    "apps/web/app/s/app/(operacion)/catalogo/carta-en-linea/page.tsx",
    "apps/web/app/s/app/acciones-de-carta-en-linea.ts",
    "apps/web/servidor/carta-en-linea.ts",
    `${USO}PantallaDeCartaEnLinea.tsx`,
    `${USO}FormularioDeCartaEnLinea.cliente.tsx`,
    `${USO}FormularioDeEstadoDeCarta.cliente.tsx`,
    `${USO}DireccionDeLaCarta.cliente.tsx`,
    `${USO}modelo-de-carta-en-linea.ts`,
    "apps/web/app/s/app/acciones-de-platos-de-la-carta.ts",
    "apps/web/servidor/platos-de-la-carta.ts",
    "apps/web/app/s/app/(operacion)/catalogo/carta-en-linea/foto/[producto]/[version]/route.ts",
    `${USO}ListaDePlatos.cliente.tsx`,
    `${USO}HojaDelPlato.cliente.tsx`,
    `${USO}modelo-de-platos-de-la-carta.ts`,
  ],
  rutas: ["/catalogo/carta-en-linea"],
  botones: [
    {
      id: "guardar",
      texto: "catalogo.accion.guardar",
      hace: { envia: "vidrieras.editar" },
      sinPermiso: "APAGADO",
    },
    {
      id: "poner",
      texto: "catalogo.carta.poner",
      hace: { envia: "vidrieras.publicar_en_linea" },
      sinPermiso: "APAGADO",
    },
    {
      id: "sacar",
      texto: "catalogo.carta.sacar",
      hace: { envia: "vidrieras.retirar_de_linea" },
      sinPermiso: "APAGADO",
    },
    {
      id: "quitar-el-logo",
      texto: "catalogo.carta.quitar",
      hace: { envia: "vidrieras.editar" },
      sinPermiso: "APAGADO",
    },
    {
      id: "quitar-la-portada",
      texto: "catalogo.carta.quitar",
      hace: { envia: "vidrieras.editar" },
      sinPermiso: "APAGADO",
    },
    {
      id: "subir-un-plato",
      texto: "catalogo.seccion.subir",
      hace: { envia: "productos.editar" },
      sinPermiso: "LO_RECHAZA_EL_SERVIDOR",
    },
    {
      id: "bajar-un-plato",
      texto: "catalogo.seccion.bajar",
      hace: { envia: "productos.editar" },
      sinPermiso: "LO_RECHAZA_EL_SERVIDOR",
    },
    {
      id: "guardar-la-foto-del-plato",
      texto: "catalogo.accion.guardar",
      hace: { envia: "productos.editar" },
      sinPermiso: "LO_RECHAZA_EL_SERVIDOR",
    },
    {
      id: "quitar-la-foto-del-plato",
      texto: "catalogo.carta.quitar",
      hace: { envia: "productos.editar" },
      sinPermiso: "LO_RECHAZA_EL_SERVIDOR",
    },
    {
      id: "ocultar-el-plato",
      texto: "catalogo.ocultar.ocultar",
      hace: { envia: "vidrieras.marcar_disponibilidad" },
      sinPermiso: "LO_RECHAZA_EL_SERVIDOR",
    },
    {
      id: "volver-a-mostrar-el-plato",
      texto: "catalogo.ocultar.volver_a_mostrar",
      hace: { envia: "vidrieras.marcar_disponibilidad" },
      sinPermiso: "LO_RECHAZA_EL_SERVIDOR",
    },
  ],
  rotulos: {
    nombre: "catalogo.dato.nombre",
    rubro: "catalogo.carta.rubro",
    lugar: "catalogo.carta.lugar",
    cara: "catalogo.carta.cara",
    paleta: "catalogo.carta.colores",
    colorPropio: "catalogo.carta.otro_color",
    logo: "catalogo.carta.direccion_de_la_imagen",
    nombreDeDireccion: "catalogo.carta.nombre_de_direccion",
    portada: "catalogo.carta.direccion_de_la_imagen",
    fotoDelPlato: "catalogo.carta.direccion_de_la_imagen",
    fotoVisibleDelPlato: "catalogo.producto.foto_visible_en_la_carta",
    instagram: "vidriera.libro.red_instagram",
    whatsapp: "vidriera.libro.red_whatsapp",
    ubicacion: "vidriera.libro.red_ubicacion",
    facebook: "vidriera.libro.red_facebook",
  },
  // Todo rechazo del servidor sale como el genérico: no se crea un texto por motivo.
  estados: { ERROR: "catalogo.error.accion_no_permitida" },
  textos: {
    "catalogo.carta.titulo": { usos: ["título de la pantalla"], fuente: DE_LA_CARTA },
    "catalogo.carta.ver": {
      usos: ["enlace arriba a la derecha que abre la carta pública en otra pestaña"],
      fuente: DE_LAS_PARTES,
    },
    "catalogo.carta.parte_portada": { usos: ["primer chip"], fuente: DE_LAS_PARTES },
    "catalogo.seccion.nueva": { usos: ["último chip"], fuente: DE_LAS_PARTES },
    "catalogo.seccion.agregar_producto": {
      usos: ["enlace al final de la lista de una sección"],
      fuente: DE_LAS_PARTES,
    },
    "catalogo.seccion.subir": {
      usos: ["nombre accesible de ↑ de un plato"],
      fuente: DE_LAS_PARTES,
    },
    "catalogo.seccion.bajar": {
      usos: ["nombre accesible de ↓ de un plato"],
      fuente: DE_LAS_PARTES,
    },
    "catalogo.ocultar.ocultar": { usos: ["botón de la hoja del plato"], fuente: DE_LAS_PARTES },
    "catalogo.ocultar.volver_a_mostrar": {
      usos: ["botón de la hoja de un plato oculto"],
      fuente: DE_LAS_PARTES,
    },
    "catalogo.producto.foto_visible_en_la_carta": {
      usos: ["casilla de la hoja del plato"],
      fuente: DE_LAS_PARTES,
    },
    "catalogo.dato.nombre": { usos: ["rótulo del campo"], fuente: DE_LA_CARTA },
    "catalogo.carta.rubro": { usos: ["rótulo del campo"], fuente: DE_LA_CARTA },
    "catalogo.carta.lugar": { usos: ["rótulo del campo"], fuente: DE_LA_CARTA },
    "catalogo.accion.guardar": { usos: ["botón del formulario"], fuente: DE_LA_CARTA },
    "catalogo.carta.poner": {
      usos: ["botón de estado, carta fuera de línea"],
      fuente: DE_LA_CARTA,
    },
    "catalogo.carta.sacar": { usos: ["botón de estado, carta en línea"], fuente: DE_LA_CARTA },
    "catalogo.carta.sacar_titulo": {
      usos: ["título de la confirmación de sacar de línea"],
      fuente: DE_LA_CONFIRMACION,
    },
    "catalogo.carta.sacar_aviso": {
      usos: ["aviso de la confirmación de sacar de línea"],
      fuente: DE_LA_CONFIRMACION,
    },
    "catalogo.carta.poner_titulo": {
      usos: ["título de la confirmación de poner en línea"],
      fuente: DE_LA_CONFIRMACION,
    },
    "catalogo.accion.cancelar": {
      usos: ["botón de la confirmación que cierra sin enviar"],
      fuente: DE_LA_CONFIRMACION,
    },
    "vidriera.producto.cerrar": {
      usos: ["nombre accesible del botón que cierra la confirmación"],
      fuente: DE_LA_CONFIRMACION,
    },
    "catalogo.carta.en_linea": { usos: ["insignia de estado"], fuente: DE_LA_CARTA },
    "catalogo.carta.fuera_de_linea": { usos: ["insignia de estado"], fuente: DE_LA_CARTA },
    "catalogo.carta.direccion": { usos: ["título de la dirección pública"], fuente: DE_LA_CARTA },
    "catalogo.accion.copiar": { usos: ["botón que copia la dirección"], fuente: DE_LA_CARTA },
    "vidriera.producto.enlace_copiado": { usos: ["aviso al copiar"], fuente: DE_LA_CARTA },
    "catalogo.carta.descargar_qr": {
      usos: ["enlace que descarga el QR (PNG)"],
      fuente: DE_LA_CARTA,
    },
    "catalogo.carta.no_disponible": {
      usos: ["bajo la dirección mientras la carta está fuera de línea"],
      fuente: DE_LA_CARTA,
    },
    "catalogo.carta.salen": { usos: ["contador de productos que salen"], fuente: DE_LA_CARTA },
    "catalogo.carta.sale_uno": { usos: ["contador, un solo producto"], fuente: DE_LA_CARTA },
    "catalogo.precio.sin_precio": {
      usos: ["motivo de un producto que no sale", "precio de un plato sin precio en la lista"],
      fuente: DE_LA_CARTA,
    },
    "catalogo.carta.sin_seccion": {
      usos: ["motivo de un producto que no sale", "chip de los platos sin sección"],
      fuente: DE_LA_CARTA,
    },
    "catalogo.estado.desactivado": {
      usos: ["motivo de un producto que no sale"],
      fuente: DE_LA_CARTA,
    },
    "catalogo.carta.oculto": {
      usos: ["motivo de un producto que no sale", "marca de un plato oculto en la lista"],
      fuente: DE_LA_CARTA,
    },
    "catalogo.carta.cara": { usos: ["leyenda del grupo de caras"], fuente: DE_LA_IDENTIDAD },
    "catalogo.carta.cara_dia": { usos: ["opción de cara"], fuente: DE_LA_IDENTIDAD },
    "catalogo.carta.cara_boliche": { usos: ["opción de cara"], fuente: DE_LA_IDENTIDAD },
    "catalogo.carta.cara_noche": { usos: ["opción de cara"], fuente: DE_LA_IDENTIDAD },
    "catalogo.carta.colores": {
      usos: ["rótulo del desplegable de colores"],
      fuente: DE_LA_IDENTIDAD,
    },
    "catalogo.carta.usar_empresa": { usos: ["primera opción del color"], fuente: DE_LA_IDENTIDAD },
    "catalogo.carta.paleta_azul": { usos: ["opción de color"], fuente: DE_LA_IDENTIDAD },
    "catalogo.carta.paleta_verde": { usos: ["opción de color"], fuente: DE_LA_IDENTIDAD },
    "catalogo.carta.paleta_bordo": { usos: ["opción de color"], fuente: DE_LA_IDENTIDAD },
    "catalogo.carta.paleta_tostado": { usos: ["opción de color"], fuente: DE_LA_IDENTIDAD },
    "catalogo.carta.paleta_negro": { usos: ["opción de color"], fuente: DE_LA_IDENTIDAD },
    "catalogo.carta.paleta_violeta": { usos: ["opción de color"], fuente: DE_LA_IDENTIDAD },
    "catalogo.carta.otro_color": {
      usos: ["última opción del color y rótulo del campo del color propio"],
      fuente: DE_LA_IDENTIDAD,
    },
    "catalogo.carta.contraste_aviso": {
      usos: ["aviso bajo el color cuando el sistema lo oscurece para que se lea"],
      fuente: DE_LA_IDENTIDAD,
    },
    "catalogo.carta.color_invalido": {
      usos: ["error del color propio mal escrito"],
      fuente: DE_LA_IDENTIDAD,
    },
    "catalogo.carta.logo": { usos: ["leyenda del grupo del logo"], fuente: DE_LA_IDENTIDAD },
    "catalogo.carta.direccion_de_la_imagen": {
      usos: ["rótulo del campo del logo y del campo de la portada"],
      fuente: DE_LA_IDENTIDAD,
    },
    "catalogo.carta.direccion_no_sirve": {
      usos: ["error de la dirección del logo y de la portada"],
      fuente: DE_LA_IDENTIDAD,
    },
    "catalogo.carta.quitar": {
      usos: ["botón que vacía el logo y botón que vacía la portada"],
      fuente: DE_LA_IDENTIDAD,
    },
    "catalogo.carta.nombre_de_direccion": {
      usos: ["rótulo del campo del nombre de la dirección"],
      fuente: DE_LA_DIRECCION,
    },
    "catalogo.carta.portada": {
      usos: ["leyenda del grupo de la imagen de portada"],
      fuente: DE_LA_DIRECCION,
    },
    "vidriera.libro.red_instagram": {
      usos: ["rótulo del campo de Instagram"],
      fuente: DE_LA_DIRECCION,
    },
    "vidriera.libro.red_whatsapp": {
      usos: ["rótulo del campo de WhatsApp"],
      fuente: DE_LA_DIRECCION,
    },
    "vidriera.libro.red_ubicacion": {
      usos: ["rótulo del campo de la ubicación"],
      fuente: DE_LA_DIRECCION,
    },
    "vidriera.libro.red_facebook": {
      usos: ["rótulo del campo de Facebook"],
      fuente: DE_LA_DIRECCION,
    },
    "catalogo.error.nombre_de_direccion_en_uso": {
      usos: ["error del nombre de la dirección que ya tiene otra carta de la marca"],
      fuente: DE_LA_DIRECCION,
    },
    "catalogo.error.accion_no_permitida": {
      usos: ["rechazo del servidor al guardar o cambiar el estado"],
      fuente: DE_LA_CARTA,
    },
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDeCartaEnLinea;
