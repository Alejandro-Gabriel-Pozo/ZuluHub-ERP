/**
 * Los textos nuevos de la pantalla «Portal» de la empresa (maqueta `portal-de-la-empresa.html`, claves `portal.*`; las letras A y B, de `carta-libro.html`). En su archivo para que `catalogo.ts`
 * no pase el tope de líneas; `TEXTOS_DE_CARTA_PUBLICA` los suma con un spread. Lo que ya existe se reusa y NO se repite acá: «Sucursales», «Nombre», «Teléfono», «Ocultar», «Oculto», «Fuera de línea», «Subir» y «Bajar» (con la sucursal), «Colores», «Usar lo de la empresa», las seis paletas, «Otro color», «Logo»,
 * «Quitar», «Dirección de la imagen», «La dirección no sirve», «Guardar». Fuente: el inventario aceptado por delegación del orquestador (fila 173), `DEC-CAT-008`.
 */
const FUENTE = { decision: "DEC-CAT-008" } as const;
const DEL_SITIO = { decision: "DEC-DOM-004" } as const;

export const TEXTOS_DEL_PORTAL = {
  "portal.titulo": { porDefecto: "Portal", usos: ["DE_FICHA"], fuente: FUENTE },
  "portal.aspecto": { porDefecto: "Aspecto", usos: ["DE_FICHA"], fuente: FUENTE },
  "portal.modelo_a": {
    porDefecto: "A · Listado de tarjetas",
    usos: [{ como: "DATO", dato: "variante-del-portal" }],
    fuente: FUENTE,
  },
  "portal.modelo_b": {
    porDefecto: "B · Imagen con tarjetas",
    usos: [{ como: "DATO", dato: "variante-del-portal" }],
    fuente: FUENTE,
  },
  "portal.linea": {
    porDefecto: "Nombre de la empresa",
    usos: [{ como: "DATO", dato: "linea-superior-del-portal" }],
    fuente: { decision: "DEC-CAT-013" },
  },
  "portal.tit": {
    porDefecto: "Texto debajo del nombre",
    usos: [{ como: "DATO", dato: "titulo-del-portal" }],
    fuente: { decision: "DEC-CAT-013" },
  },
  "portal.enc": {
    porDefecto: "Encabezado",
    usos: [{ como: "DATO", dato: "color-del-encabezado-del-portal" }],
    fuente: FUENTE,
  },
  "portal.pag": {
    porDefecto: "Página",
    usos: [{ como: "DATO", dato: "color-de-la-pagina-del-portal" }],
    fuente: FUENTE,
  },
  "portal.detras": {
    porDefecto: "Detrás de la imagen",
    usos: [{ como: "DATO", dato: "color-detras-de-la-imagen-del-portal" }],
    fuente: FUENTE,
  },
  "portal.mostrar": { porDefecto: "Volver a mostrar", usos: ["DE_FICHA"], fuente: FUENTE },
  "portal.logo_direccion": {
    porDefecto: "Dirección del logo",
    usos: [{ como: "DATO", dato: "logo-del-portal" }],
    fuente: FUENTE,
  },
  "portal.vista_previa": { porDefecto: "Vista previa", usos: ["DE_FICHA"], fuente: FUENTE },
  "portal.ver_la_carta": {
    porDefecto: "Ver la carta de {nombre}",
    marcadores: ["nombre"],
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/servidor/portal-publico.ts",
        nombre: "portalParaLaPantalla",
      },
      {
        como: "FUNCION",
        archivo: "apps/web/servidor/sitio-publico.ts",
        nombre: "sitioParaLaPantalla",
      },
    ],
    fuente: FUENTE,
  },
  "portal.volver": {
    porDefecto: "← PORTAL",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/servidor/portal-publico.ts",
        nombre: "enlaceAlPortalDeLaCarta",
      },
    ],
    fuente: FUENTE,
  },
  "portal.linea_por_defecto": {
    porDefecto: "Nuestros restaurantes",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/servidor/portal-publico.ts",
        nombre: "portalParaLaPantalla",
      },
    ],
    fuente: FUENTE,
  },
  "portal.titulo_por_defecto": {
    porDefecto: "Hacé clic en el restaurante",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/servidor/portal-publico.ts",
        nombre: "portalParaLaPantalla",
      },
    ],
    fuente: FUENTE,
  },
  // El título de la PÁGINA del portal (`<title>`, og:title, twitter:title), con el nombre del sitio; lo visible (línea superior y h1) no cambia (DEC-CAT-055).
  "portal.titulo_de_pagina": {
    porDefecto: "Cartas de {sitio}",
    marcadores: ["sitio"],
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/servidor/portal-publico.ts",
        nombre: "portalParaLaPantalla",
      },
    ],
    fuente: { decision: "DEC-CAT-055" },
  },
  // El sitio de la empresa (0481). SUPUESTOS del orquestador (DEC-DOM-004).
  "sitio.titulo": {
    porDefecto: "Sitio",
    usos: ["DE_FICHA"],
    fuente: DEL_SITIO,
  },
  "sitio.campo.encabezado": {
    porDefecto: "Título del sitio",
    usos: [{ como: "DATO", dato: "titulo-del-sitio" }],
    fuente: DEL_SITIO,
  },
  "sitio.campo.titulo_de_sucursales": {
    porDefecto: "Título de las sucursales",
    usos: [{ como: "DATO", dato: "titulo-de-las-sucursales-del-sitio" }],
    fuente: DEL_SITIO,
  },
  "sitio.campo.texto": {
    porDefecto: "Texto",
    usos: [{ como: "DATO", dato: "texto-del-sitio" }],
    fuente: DEL_SITIO,
  },
  "sitio.contador": {
    porDefecto: "{usados} de {maximo}",
    marcadores: ["usados", "maximo"],
    usos: ["DE_FICHA"],
    fuente: DEL_SITIO,
  },
  "sitio.publicar": {
    porDefecto: "Publicar el sitio",
    usos: ["DE_FICHA"],
    fuente: DEL_SITIO,
  },
  "sitio.despublicar": {
    porDefecto: "Dejar de publicar",
    usos: ["DE_FICHA"],
    fuente: DEL_SITIO,
  },
  "sitio.publicado": {
    porDefecto: "Publicado",
    usos: ["DE_FICHA"],
    fuente: DEL_SITIO,
  },
  "sitio.no_publicado": {
    porDefecto: "No publicado",
    usos: ["DE_FICHA"],
    fuente: DEL_SITIO,
  },
  "sitio.direccion": {
    porDefecto: "Dirección del sitio",
    usos: ["DE_FICHA"],
    fuente: DEL_SITIO,
  },
  "sitio.sin_direccion": {
    porDefecto: "Todavía no se ve: falta la dirección del sitio. Pedísela a Pedernal.",
    usos: ["DE_FICHA"],
    fuente: DEL_SITIO,
  },
  "sitio.falta_titulo": {
    porDefecto: "Para publicar, primero guardá el título del sitio.",
    usos: ["DE_FICHA"],
    fuente: DEL_SITIO,
  },
  "sitio.tarjetas": {
    porDefecto: "Las tarjetas se cambian en Portal.",
    usos: ["DE_FICHA"],
    fuente: DEL_SITIO,
  },
  "sitio.sin_tarjetas": {
    porDefecto: "Todavía no hay tarjetas: se cargan en Portal.",
    usos: ["DE_FICHA"],
    fuente: DEL_SITIO,
  },
  "sitio.otro_guardo": {
    porDefecto: "Otra persona guardó antes. Lo tuyo sigue acá: revisá y tocá Guardar.",
    usos: ["DE_FICHA"],
    fuente: DEL_SITIO,
  },
  // Otra persona cambió el sitio y se tocó publicar o mostrar tipos. SUPUESTO (DEC-DOM-004).
  "sitio.otro_cambio": {
    porDefecto: "Otra persona cambió el sitio y no se hizo nada. Revisá y volvé a tocar.",
    usos: ["DE_FICHA"],
    fuente: DEL_SITIO,
  },
  "sitio.guardado_por_otro": {
    porDefecto: "Lo que está guardado ahora",
    usos: ["DE_FICHA"],
    fuente: DEL_SITIO,
  },
  // Quien no opera todas las sucursales y quiere cambiar algo (DEC-PAN-138): qué pasa y quién lo resuelve.
  "catalogo.error.sitio_pide_todas_las_sucursales": {
    porDefecto:
      "Guardar el sitio pide acceso a todas las sucursales. Pedíselo a quien administra los accesos.",
    largoMaximo: 160,
    usos: ["DE_FICHA"],
    fuente: DEL_SITIO,
  },
  // El mismo aviso que da la pantalla, cuando el que lo rechaza es el servidor (DEC-PAN-138). SUPUESTO (DEC-DOM-004).
  "catalogo.error.sitio_texto_largo": {
    porDefecto: "El texto tiene {letras} letras; el máximo es {maximoDeLetras}.",
    marcadores: ["letras", "maximoDeLetras"],
    usos: ["DE_FICHA"],
    fuente: DEL_SITIO,
  },
  "sitio.no_sirve": {
    porDefecto: "Hay un signo que no se puede usar.",
    usos: ["DE_FICHA"],
    fuente: DEL_SITIO,
  },
  // Decir qué signo no se puede usar (DEC-PAN-138) y no publicar a ciegas lo que falta guardar. SUPUESTOS (DEC-DOM-004).
  "sitio.no_se_puede_usar": {
    porDefecto: "No se puede usar: {signo}",
    marcadores: ["signo"],
    usos: ["DE_FICHA"],
    fuente: DEL_SITIO,
  },
  "sitio.no_puede_empezar": {
    porDefecto: "Un renglón no puede empezar con «{signo}».",
    marcadores: ["signo"],
    usos: ["DE_FICHA"],
    fuente: DEL_SITIO,
  },
  "sitio.caracter_invisible": {
    porDefecto: "Hay un carácter invisible en «{campo}»: borrá esa parte y escribila.",
    marcadores: ["campo"],
    usos: ["DE_FICHA"],
    fuente: DEL_SITIO,
  },
  "sitio.demasiado_largo": {
    porDefecto: "«{campo}» tiene {n} letras; el máximo es {maximo}.",
    marcadores: ["campo", "n", "maximo"],
    usos: ["DE_FICHA"],
    fuente: DEL_SITIO,
  },
  "sitio.falta_espacio": {
    porDefecto: "Después de «-» al empezar un renglón, dejá un espacio.",
    usos: ["DE_FICHA"],
    fuente: DEL_SITIO,
  },
  "sitio.sin_guardar": {
    porDefecto: "Para publicar, primero guardá los cambios.",
    usos: ["DE_FICHA"],
    fuente: DEL_SITIO,
  },
  // El alojamiento en el sitio (0483). SUPUESTOS (DEC-DOM-004).
  "sitio.mostrar_alojamiento": {
    porDefecto: "Mostrar tipos de habitación",
    usos: ["DE_FICHA"],
    fuente: DEL_SITIO,
  },
  "sitio.ocultar_alojamiento": {
    porDefecto: "Dejar de mostrar tipos de habitación",
    usos: ["DE_FICHA"],
    fuente: DEL_SITIO,
  },
  "sitio.sin_alojamiento": {
    porDefecto: "Para mostrar tipos faltan habitaciones activas en una sucursal visible.",
    usos: ["DE_FICHA"],
    fuente: DEL_SITIO,
  },
  "sitio.alojamiento": {
    porDefecto: "Alojamiento",
    usos: ["DE_FICHA"],
    fuente: DEL_SITIO,
  },
  "sitio.ver_alojamiento": {
    porDefecto: "Ver alojamiento",
    usos: ["DE_FICHA"],
    fuente: DEL_SITIO,
  },
  "sitio.hasta_una": {
    porDefecto: "Hasta 1 persona",
    usos: ["DE_FICHA"],
    fuente: DEL_SITIO,
  },
  "sitio.hasta_varias": {
    porDefecto: "Hasta {n} personas",
    marcadores: ["n"],
    usos: ["DE_FICHA"],
    fuente: DEL_SITIO,
  },
} as const;
