import type { FichaDePantalla } from "./ficha-de-mesas";

/**
 * LA FICHA DE LA PANTALLA «PORTAL» (portal de la vidriera, 0078; DDD:174: toda pantalla tiene su ficha). Una ruta, `/catalogo/portal`, de la EMPRESA (no de una sucursal): el aspecto del portal (variante A o B, nombre de la empresa
 * y texto debajo del nombre, tres colores, logo y, con la B, la imagen por dirección externa). Misma forma que `ficha-de-cuentas-de-fotos.ts` y la comprueba `test/web/ficha-del-portal.test.ts` contra el catálogo de textos y
 * el de permisos. No crea acciones ni permisos: declara los que ya existen (`vidrieras.ver` para ver, `vidrieras.administrar_portal` para guardar: gerente y administrador).
 *
 * Qué se ve sin permiso de guardar: el formulario con todo apagado y «Guardar» apagado (la consulta de ver pide `vidrieras.ver`, la de los tres roles). Todo rechazo (versión vieja, dato inválido, falta de permiso)
 * sale con el genérico aprobado («Esta acción no está permitida»).
 *
 * SUPUESTOS (DEC-CAT-008; el orquestador los acepta por delegación; se revierten cambiando lo dicho):
 *  1. La ruta es propia, hermana de «Carta en línea», CON entrada en el menú (la regla de pantalla exige fila o enlace): grupo «Carta», módulo `vidriera` y perilla `vidriera_por_qr`, la que gobierna si el portal se sirve (0083).
 *  2. La pantalla trae el aspecto (variante, nombre de la empresa, texto debajo del nombre, colores, logo con su dirección, imagen) y, por sucursal con carta en línea, la tarjeta (variante A: nombre, teléfono, foto, orden con «Subir» y «Bajar», ocultar) o, con la B, una fila corta (nombre y ocultar o mostrar) cuya zona se acomoda en la vista previa, a la derecha y fija en pantalla ancha y antes de las sucursales en celular. Una sucursal sin carta en línea dice «Fuera de línea». La zona de una sucursal nueva nace con una caja por defecto (30 % × 22 % en el primer lugar libre de una grilla de 3 × 4, solo con la B elegida; dueño, 12/12/2026, maqueta aprobada) y no se escribe en porcentajes: se arrastra y redimensiona, o se mueve con el teclado, solo con la imagen guardada a la vista.
 *  3. Las pestañas «Colores» y «Modelo» de la maqueta se muestran como grupos del mismo formulario (sin navegación interna).
 *  4. Guardar manda SIEMPRE las dos listas completas (tarjetas y zonas): cambiar de variante no pierde lo cargado en la otra; lo de una sucursal que acá no se edita (sin carta en línea o fuera de tu alcance) se manda tal cual para no perderlo. Una tarjeta se crea por cada sucursal con carta en línea al guardar. Revertir: no mandar tarjetas sin cargar.
 *  5. E-4: con el portal creado, debajo del formulario se ve su dirección pública (`/portal/<código>` en el host PÚBLICO de la carta: el dominio propio activo de la empresa o, si no, el host canónico de CARTA de su marca; nunca el de la aplicación, donde el portal no se sirve; sin ninguno, solo el camino y sin QR) con «Copiar» y su QR descargable en SVG (los textos y el componente de la carta en línea). El QR lleva en el centro el logo de la empresa (a lo sumo el 20 % del lado, sobre un respaldo blanco, nivel «H»; traído con el traedor seguro del logo) solo si el logo está cargado, visible y de una cuenta activa; si no, sale sin logo y se lee igual. Sin portal creado no hay QR. Revertir: quitar el logo del QR o la sección.
 * Previene: un botón o un texto que nadie aprobó, y una acción de permiso que se mueve sin que la ficha lo note.
 */

const DE_LA_MAQUETA = {
  decidio:
    "el dueño, maqueta portal-de-la-empresa.html (aprobada) y pedido del 12/11/2026; por delegación (fila 173) el orquestador acepta el inventario de textos (DEC-CAT-008)",
  donde:
    "Pedernal-docs 10-ux-ui, maqueta portal-de-la-empresa.html y carta-libro.html; arquitectura/decisiones/registro/DEC-CAT-008.json",
} as const;
const DEL_DUENIO_01_12 = {
  decidio:
    "el dueño, chat del 01/12/2026: «Línea sobre el título» pasa a «Nombre de la empresa» y «Título» a «Texto debajo del nombre» (DEC-CAT-013)",
  donde:
    "Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md (chat del 01/12/2026); arquitectura/decisiones/registro/DEC-CAT-013.json",
} as const;
const YA_APROBADO = {
  decidio:
    "el dueño, 09/11/2026 y 15/11/2026 (maquetas carta.html y productos.html aprobadas, fila 171); por delegación (fila 173) el orquestador acepta los textos ya aprobados",
  donde:
    "Pedernal-docs 10-ux-ui, maquetas carta.html y productos.html; catálogo de textos: `catalogo.carta.*` y `catalogo.accion.guardar`",
} as const;
const USO = "FormularioDePortal.cliente.tsx";
const USO_EDITOR = "EditorDeSucursalesDelPortal.cliente.tsx";

export const FICHA_DEL_PORTAL = {
  archivos: [
    "apps/web/app/s/app/(operacion)/catalogo/portal/page.tsx",
    "apps/web/app/s/app/acciones-de-portal.ts",
    "apps/web/servidor/portal.ts",
    "apps/web/ui/plantillas/portal/PantallaDePortal.tsx",
    "apps/web/ui/plantillas/portal/FormularioDePortal.cliente.tsx",
    "apps/web/ui/plantillas/carta/DireccionDeLaCarta.cliente.tsx",
    "apps/web/ui/plantillas/portal/EditorDeSucursalesDelPortal.cliente.tsx",
    "apps/web/ui/plantillas/portal/VistaPreviaDelPortal.cliente.tsx",
    "apps/web/ui/plantillas/portal/modelo-de-portal.ts",
    "apps/web/ui/plantillas/portal/modelo-de-sucursales-del-portal.ts",
  ],
  rutas: ["/catalogo/portal"],
  titulo: "portal.titulo",
  acceso: "vidrieras.administrar_portal",
  botones: [
    {
      id: "guardar",
      texto: "catalogo.accion.guardar",
      hace: { envia: "vidrieras.administrar_portal" },
      sinPermiso: "APAGADO",
    },
    {
      id: "quitar",
      texto: "catalogo.carta.quitar",
      hace: { envia: "vidrieras.administrar_portal" },
      sinPermiso: "APAGADO",
    },
    {
      id: "ocultar",
      texto: "catalogo.ocultar.ocultar",
      hace: { envia: "vidrieras.administrar_portal" },
      sinPermiso: "APAGADO",
    },
    {
      id: "subir",
      texto: "catalogo.seccion.subir",
      hace: { envia: "vidrieras.administrar_portal" },
      sinPermiso: "APAGADO",
    },
    {
      id: "bajar",
      texto: "catalogo.seccion.bajar",
      hace: { envia: "vidrieras.administrar_portal" },
      sinPermiso: "APAGADO",
    },
    {
      id: "volver-a-mostrar",
      texto: "portal.mostrar",
      hace: { envia: "vidrieras.administrar_portal" },
      sinPermiso: "APAGADO",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "portal.titulo": {
      usos: ["título de la pantalla y leyenda de la variante"],
      fuente: DE_LA_MAQUETA,
    },
    "portal.aspecto": { usos: [USO], fuente: DE_LA_MAQUETA },
    "portal.mostrar": { usos: [USO], fuente: DE_LA_MAQUETA },
    "portal.modelo_a": { usos: [USO], fuente: DE_LA_MAQUETA },
    "portal.modelo_b": { usos: [USO], fuente: DE_LA_MAQUETA },
    "portal.linea": { usos: [USO], fuente: DEL_DUENIO_01_12 },
    "portal.tit": { usos: [USO], fuente: DEL_DUENIO_01_12 },
    "portal.enc": { usos: [USO], fuente: DE_LA_MAQUETA },
    "portal.pag": { usos: [USO], fuente: DE_LA_MAQUETA },
    "portal.detras": { usos: [USO], fuente: DE_LA_MAQUETA },
    "portal.logo_direccion": { usos: [USO], fuente: DE_LA_MAQUETA },
    "portal.vista_previa": { usos: ["título de la vista previa"], fuente: DE_LA_MAQUETA },
    "usuarios.campo.sucursales": { usos: ["leyenda de las sucursales"], fuente: YA_APROBADO },
    "catalogo.dato.nombre": { usos: [USO_EDITOR], fuente: YA_APROBADO },
    "sucursal.telefono": { usos: [USO_EDITOR], fuente: YA_APROBADO },
    "catalogo.ocultar.ocultar": {
      usos: ["botón de ocultar la tarjeta o la zona"],
      fuente: YA_APROBADO,
    },
    "catalogo.carta.oculto": { usos: [USO_EDITOR], fuente: YA_APROBADO },
    "catalogo.carta.fuera_de_linea": { usos: [USO_EDITOR], fuente: YA_APROBADO },
    "catalogo.seccion.subir": {
      usos: ["botón de subir la tarjeta, con la sucursal"],
      fuente: YA_APROBADO,
    },
    "catalogo.seccion.bajar": {
      usos: ["botón de bajar la tarjeta, con la sucursal"],
      fuente: YA_APROBADO,
    },
    "catalogo.carta.direccion": {
      usos: ["título de la dirección pública y su QR"],
      fuente: YA_APROBADO,
    },
    "catalogo.accion.copiar": { usos: ["botón que copia la dirección"], fuente: YA_APROBADO },
    "vidriera.producto.enlace_copiado": { usos: ["aviso al copiar"], fuente: YA_APROBADO },
    "catalogo.carta.descargar_qr": {
      usos: ["enlace que descarga el QR (PNG)"],
      fuente: YA_APROBADO,
    },
    "catalogo.accion.guardar": { usos: ["botón de guardar"], fuente: YA_APROBADO },
    "catalogo.carta.quitar": { usos: ["botón de quitar el logo y la imagen"], fuente: YA_APROBADO },
    "catalogo.carta.colores": { usos: [USO], fuente: YA_APROBADO },
    "catalogo.carta.usar_empresa": { usos: [USO], fuente: YA_APROBADO },
    "catalogo.carta.otro_color": { usos: [USO], fuente: YA_APROBADO },
    "catalogo.carta.color_invalido": { usos: [USO], fuente: YA_APROBADO },
    "catalogo.carta.contraste_aviso": { usos: [USO], fuente: YA_APROBADO },
    "catalogo.carta.logo": { usos: [USO], fuente: YA_APROBADO },
    "catalogo.carta.direccion_de_la_imagen": { usos: [USO], fuente: YA_APROBADO },
    "catalogo.carta.direccion_no_sirve": { usos: [USO], fuente: YA_APROBADO },
    "catalogo.carta.paleta_azul": { usos: [USO], fuente: YA_APROBADO },
    "catalogo.carta.paleta_verde": { usos: [USO], fuente: YA_APROBADO },
    "catalogo.carta.paleta_bordo": { usos: [USO], fuente: YA_APROBADO },
    "catalogo.carta.paleta_tostado": { usos: [USO], fuente: YA_APROBADO },
    "catalogo.carta.paleta_negro": { usos: [USO], fuente: YA_APROBADO },
    "catalogo.carta.paleta_violeta": { usos: [USO], fuente: YA_APROBADO },
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDePantalla;
