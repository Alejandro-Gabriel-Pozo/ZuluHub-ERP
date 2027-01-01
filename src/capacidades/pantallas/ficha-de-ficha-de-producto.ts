import type { ClaveAccion } from "../modulos/catalogo";
import type { ClaveDeTexto } from "../vocabulario/catalogo";

/**
 * LA FICHA DE LA PANTALLA «FICHA DEL PRODUCTO» (solapa «Datos»; DDD:174: toda pantalla nace con ficha). Una ruta, `/catalogo/productos/[id]`, con un solo «Guardar» que lleva los datos del producto y,
 * para materia prima, insumo y reventa activos, el tilde «Se controla el stock» (PR-3 de Catálogo). Es solo una declaración: la comprueba `test/web/ficha-de-ficha-de-producto.test.ts` contra el catálogo
 * de textos y el de permisos. No crea acciones ni permisos. Los campos y sus datos son los del camino `guardar-ficha-de-producto` y `controlar-el-stock-de-un-producto` (no se repiten acá).
 * Previene: un botón o un texto que nadie aprobó, y una acción de permiso que se mueve sin que la ficha lo note.
 *
 * DIFERENCIAS CON LA MAQUETA (`productos.html`; la maqueta manda: cada desvío lleva su fundamento y lo decide el dueño):
 *  1. La casilla se dibuja DESPUÉS del enlace «Secciones» y antes de «Guardar»; en la práctica son clases distintas (el enlace solo existe para lo que se vende y la casilla solo para lo que se controla),
 *     así que nunca conviven: no hay orden que decidir.
 *  2. La casilla no se dibuja para el elaborado ni el vendible (la maqueta la dibuja para toda clase salvo vendible): hasta que exista producción rige E5 S-6 / E6 S-5 (DDD fila 91, resuelto por el
 *     ingeniero el 12/11/2026, a corregir por el dueño). Revertirlo cuesta cambiar `seControlaStockLaClase`.
 *  3. Sin permiso (`articulos.controlar`) la casilla se ve apagada con su estado real, sin texto extra (Interfaz sobria): decide el servidor al guardar.
 *  4. La casilla nace sin tildar; el alta la ofrece solo para la reventa y a quien puede controlar stock (H9 de Usuario 0; DDD filas 100 y 104 decían que no).
 *  5. Cambiar la casilla abre un diálogo de confirmación (pedido del dueño, 20/11/2026; DEC-0813): título «Se controla el stock», una frase por sentido, «Confirmar» y «Cancelar». Aplica el valor a la
 *     casilla; no guarda (el guardado es «Guardar»). Cancelar la deja como estaba.
 */

type FuenteDeTexto = Readonly<{ decidio: string; donde: string }>;
type TextoDeFicha = Readonly<{ usos: readonly string[]; fuente: FuenteDeTexto }>;
type BotonDeFicha = Readonly<{
  id: string;
  texto: ClaveDeTexto;
  hace: Readonly<{ envia: ClaveAccion }>;
  /** Sin permiso el botón sale apagado; no se esconde. */
  sinPermiso: "APAGADO";
}>;

export type FichaDeFichaDeProducto = Readonly<{
  archivos: readonly string[];
  rutas: readonly string[];
  botones: readonly BotonDeFicha[];
  /** Los textos de los campos de la solapa «Datos», por el campo del formulario. */
  rotulos: Readonly<Record<string, ClaveDeTexto>>;
  estados: Readonly<Record<"ERROR", ClaveDeTexto>>;
  textos: Readonly<Partial<Record<ClaveDeTexto, TextoDeFicha>>>;
  estadoDeLaFicha: "EN_CONSTRUCCION" | "TERMINADA";
}>;

const DEL_DUENO: FuenteDeTexto = {
  decidio:
    "el dueño, 09/11/2026 y 12/11/2026 (aprobó la maqueta de productos y su tabla «Textos nuevos»), con la regla «manda la maqueta»; decisiones-del-dueno-2026-11.md filas 100 y 104; por delegación (fila 173) el orquestador acepta los textos ya aprobados",
  donde: "Pedernal-docs 10-ux-ui, maqueta productos.html (vDatos, tabla Textos nuevos); DEC-0797",
};
const DEL_DUENO_LOTE: FuenteDeTexto = {
  decidio:
    "el dueño, 25/11/2026 (aprobó «Controlar por lote», fila 449) y 17/11/2026 (STK-3: se marca con un tilde en la ficha del producto)",
  donde:
    "Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md; arquitectura/decisiones/registro/DEC-STK-005.json del repositorio de código",
};
const DEL_DUENO_SIN_SALIDA: FuenteDeTexto = {
  decidio:
    "el dueño: ningún mensaje deja sin salida (DEC-PAN-138); «Los datos cambiaron mientras los mirabas…» es su voseo del 04/11/2026 (D-113), reusado como en DEC-RES-049",
  donde:
    "Pedernal-docs 11-especificaciones/facturador-contratos-de-pantalla.md; arquitectura/decisiones/registro/DEC-PAN-138.json del repositorio de código",
};
const DEL_DUENO_FOTO: FuenteDeTexto = {
  decidio:
    "el dueño: maqueta aprobada el 11/12/2026 (artifact 2BAMQKgAeMMJvrpFQg2uZy, foto por plato) y decisión de Cloudinary el 12/12/2026; por delegación (fila 173) el orquestador aceptó el checkbox «Mostrar en la carta» el 13/12/2026",
  donde:
    "Pedernal-docs: maqueta «foto por plato» (11/12/2026, artifact 2BAMQKgAeMMJvrpFQg2uZy) y arquitectura/decisiones/registro/DEC-CAT-044.json del repositorio de código",
};
const DEL_DUENO_COMO_SE_VENDE: FuenteDeTexto = {
  decidio:
    "el dueño, 14/11/2026 («Cómo se vende», «Porciones» y «Paso mínimo» aprobados; los rótulos ½ ¼ ⅛ también) y 12/11/2026 («Porciones» confirmado tal cual; «solo 2, 4 y 8»)",
  donde:
    "Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md filas 52, 81 (punto c), 117 y 122; arquitectura/decisiones/registro/DEC-0370.json",
};
const USO = "apps/web/ui/plantillas/catalogo/";

export const FICHA_DE_FICHA_DE_PRODUCTO = {
  archivos: [
    "apps/web/app/s/app/(operacion)/catalogo/productos/[id]/page.tsx",
    "apps/web/app/s/app/acciones-de-productos.ts",
    "apps/web/servidor/ficha-de-producto.ts",
    "apps/web/ui/patrones/AvisoDeGuardado.cliente.tsx",
    "apps/web/ui/patrones/guardado.ts",
    "apps/web/servidor/control-de-stock.ts",
    "apps/web/servidor/estado-de-producto.ts",
    "apps/web/app/s/app/acciones-de-estado-de-producto.ts",
    "apps/web/servidor/clase-de-producto.ts",
    "apps/web/app/s/app/acciones-de-clase-de-producto.ts",
    "apps/web/ui/componentes/Casilla.tsx",
    `${USO}FormularioDeFichaDeProducto.cliente.tsx`,
    `${USO}EstadoDeLaFichaDeProducto.cliente.tsx`,
    `${USO}modelo-de-estado-de-producto.ts`,
    "apps/web/servidor/forma-de-venta.ts",
    "apps/web/app/s/app/acciones-de-forma-de-venta.ts",
    `${USO}FormaDeVentaDeLaFichaDeProducto.cliente.tsx`,
    `${USO}modelo-de-forma-de-venta.ts`,
    `${USO}ClaseDeLaFichaDeProducto.cliente.tsx`,
    `${USO}modelo-de-clase-de-producto.ts`,
    `${USO}modelo-de-ficha-de-producto.ts`,
  ],
  rutas: ["/catalogo/productos/[id]"],
  botones: [
    {
      id: "guardar",
      texto: "catalogo.accion.guardar",
      hace: { envia: "productos.editar" },
      sinPermiso: "APAGADO",
    },
    {
      id: "desactivar",
      texto: "catalogo.accion.desactivar",
      hace: { envia: "productos.desactivar" },
      sinPermiso: "APAGADO",
    },
    {
      id: "reactivar",
      texto: "catalogo.accion.reactivar",
      hace: { envia: "productos.reactivar" },
      sinPermiso: "APAGADO",
    },
    {
      id: "guardar_forma_de_venta",
      texto: "catalogo.accion.guardar",
      hace: { envia: "productos.editar" },
      sinPermiso: "APAGADO",
    },
    {
      id: "cambiar_clase",
      texto: "catalogo.accion.cambiar_clase",
      hace: { envia: "productos.editar" },
      sinPermiso: "APAGADO",
    },
  ],
  rotulos: {
    nombre: "catalogo.dato.nombre",
    nombreDeCocina: "catalogo.dato.nombre_de_cocina",
    codigo: "catalogo.dato.codigo_interno",
    codigoDeBarras: "catalogo.dato.codigo_de_barras",
    alicuota: "catalogo.dato.alicuota_de_iva",
    seccionDeCartaId: "catalogo.dato.seccion_de_la_carta",
    seControlaElStock: "catalogo.dato.se_controla_el_stock",
    controlarPorLote: "stock.lotes.controlar",
    foto: "catalogo.carta.direccion_de_la_imagen",
    fotoVisible: "catalogo.producto.foto_visible_en_la_carta",
  },
  // Todo rechazo del tilde sale como el genérico: no se crea un texto por motivo.
  estados: { ERROR: "catalogo.error.accion_no_permitida" },
  textos: {
    "catalogo.accion.guardar": { usos: ["botón único de la ficha"], fuente: DEL_DUENO },
    "catalogo.ficha.guardada": {
      usos: ["aviso arriba de la ficha y de los precios del producto, una vez, tras guardar"],
      fuente: {
        decidio:
          "el dueño, por delegación (decisiones-del-dueno-2026-11.md, filas 173 y 174): el orquestador aceptó el texto y el patrón de aviso tras guardar el 11/12/2026; DEC-CAT-037 (hallazgo H17 del informe de Usuario 0)",
        donde:
          "Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md filas 173 y 174; arquitectura/decisiones/registro/DEC-CAT-037.json",
      },
    },
    "catalogo.accion.desactivar": {
      usos: [
        "botón del estado, con el producto activo (con existencia o conteo abierto el servidor lo frena)",
      ],
      fuente: DEL_DUENO,
    },
    "catalogo.accion.reactivar": {
      usos: ["botón del estado, con el producto desactivado"],
      fuente: DEL_DUENO,
    },
    "catalogo.accion.cambiar_clase": {
      usos: [
        "botón junto a la clase, solo en un producto que se vende (vendible o reventa): pasa de una a la otra si nada lo ata; el servidor decide y rechaza con el genérico",
      ],
      fuente: {
        decidio:
          "el dueño, 11/12/2026 («Sí, aprobadas las tres»): el cambio de clase entre vendible y reventa; el texto, por delegación (decisiones-del-dueno-2026-11.md, fila 173), lo aceptó el orquestador",
        donde:
          "Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md fila 173; arquitectura/decisiones/registro/DEC-CAT-040.json y DEC-CAT-041.json",
      },
    },
    "catalogo.forma.titulo": {
      usos: [
        "título de la sección «Cómo se vende», debajo de los datos; solo en un producto que se vende por unidad, con la función de fracciones encendida",
      ],
      fuente: DEL_DUENO_COMO_SE_VENDE,
    },
    "catalogo.forma.porciones": {
      usos: [
        "rótulo del grupo de casillas de las porciones del entero (ninguna marcada es «por unidad»)",
      ],
      fuente: DEL_DUENO_COMO_SE_VENDE,
    },
    "catalogo.forma.paso": {
      usos: ["línea de solo lectura con la fracción más fina que se ofrece, junto a las porciones"],
      fuente: DEL_DUENO_COMO_SE_VENDE,
    },
    "ventas.cantidad.fraccion_1_2": {
      usos: ["rótulo de la casilla de la porción 2 en «Cómo se vende»; el mismo de la venta"],
      fuente: DEL_DUENO_COMO_SE_VENDE,
    },
    "ventas.cantidad.fraccion_1_4": {
      usos: ["rótulo de la casilla de la porción 4 en «Cómo se vende»; el mismo de la venta"],
      fuente: DEL_DUENO_COMO_SE_VENDE,
    },
    "ventas.cantidad.fraccion_1_8": {
      usos: ["rótulo de la casilla de la porción 8 en «Cómo se vende»; el mismo de la venta"],
      fuente: DEL_DUENO_COMO_SE_VENDE,
    },
    "catalogo.estado.desactivado": {
      usos: ["marca del estado, junto al botón, con el producto desactivado"],
      fuente: DEL_DUENO,
    },
    "catalogo.dato.nombre": { usos: ["rótulo del campo"], fuente: DEL_DUENO },
    "catalogo.dato.nombre_de_cocina": { usos: ["rótulo del campo"], fuente: DEL_DUENO },
    "catalogo.dato.codigo_interno": { usos: ["rótulo del campo"], fuente: DEL_DUENO },
    "catalogo.dato.codigo_de_barras": { usos: ["rótulo del campo"], fuente: DEL_DUENO },
    "catalogo.dato.alicuota_de_iva": { usos: ["rótulo del campo"], fuente: DEL_DUENO },
    "catalogo.dato.seccion_de_la_carta": { usos: ["rótulo del campo"], fuente: DEL_DUENO },
    "catalogo.dato.seccion": {
      usos: ["rótulo del campo, sin el módulo de vidriera"],
      fuente: {
        decidio:
          "el dueño, por delegación (filas 173 y 174): el orquestador aceptó el texto como SUPUESTO para su hoja (DEC-CAT-081)",
        donde:
          "Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md filas 173 y 174; arquitectura/decisiones/registro/DEC-CAT-081.json",
      },
    },
    "catalogo.dato.se_controla_el_stock": {
      usos: [
        "rótulo de la casilla, antes de «Guardar», solo si el producto admite control de stock",
      ],
      fuente: DEL_DUENO,
    },
    "stock.lotes.controlar": {
      usos: [
        "rótulo de la casilla, debajo de la del stock, solo en un producto que ya lo controla",
      ],
      fuente: DEL_DUENO_LOTE,
    },
    "error.sin_permiso_con_nombre": {
      usos: ["línea bajo una casilla de control apagada por falta de permiso: nombra cuál pedir"],
      fuente: DEL_DUENO_SIN_SALIDA,
    },
    "error.fiscal_version_desactualizada": {
      usos: ["al guardar, cuando otra persona guardó antes la misma ficha"],
      fuente: DEL_DUENO_SIN_SALIDA,
    },
    "catalogo.error.necesita_todas_las_sucursales": {
      usos: ["al guardar, con una persona limitada a sus sucursales"],
      fuente: DEL_DUENO_SIN_SALIDA,
    },
    "catalogo.control_de_stock.activar": {
      usos: ["cuerpo del diálogo que confirma al tildar «Se controla el stock»"],
      fuente: DEL_DUENO,
    },
    "catalogo.control_de_stock.activar_sin_receta": {
      usos: ["cuerpo del diálogo que confirma al tildar «Se controla el stock» en una reventa"],
      fuente: DEL_DUENO,
    },
    "catalogo.control_de_stock.apagar": {
      usos: ["cuerpo del diálogo que confirma al destildar «Se controla el stock»"],
      fuente: DEL_DUENO,
    },
    "catalogo.error.accion_no_permitida": {
      usos: ["rechazo al guardar (también el del tilde)"],
      fuente: DEL_DUENO,
    },
    "catalogo.carta.direccion_de_la_imagen": {
      usos: [
        "rótulo del campo «Foto» (DEC-CAT-044); el mismo texto que el logo y la portada de la carta en línea",
      ],
      fuente: DEL_DUENO_FOTO,
    },
    "catalogo.carta.direccion_no_sirve": {
      usos: [
        "error del campo «Foto» cuando la dirección pegada no es de Cloudinary o no tiene esa forma",
      ],
      fuente: DEL_DUENO_FOTO,
    },
    "catalogo.carta.quitar": {
      usos: [
        "botón junto al campo «Foto», solo con una foto cargada: la quita (no envía nada por sí solo)",
      ],
      fuente: DEL_DUENO_FOTO,
    },
    "catalogo.producto.foto_visible_en_la_carta": {
      usos: [
        "casilla junto al campo «Foto», solo con una foto cargada; tildada por defecto al cargarla",
      ],
      fuente: DEL_DUENO_FOTO,
    },
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDeFichaDeProducto;
