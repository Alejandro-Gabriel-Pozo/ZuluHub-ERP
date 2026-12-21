/**
 * Los textos de «Nueva promoción» (prefijo `catalogo.promocion.`; E8-T10). Nombre visible de un combo: «Promoción» (DEC-CAT-056). Maqueta «Armar promoción por secciones», aprobada por el dueño el
 * 15/12/2026 (DEC-CAT-061). Los textos que ya tenían clave («Nombre», «Sin elegir», «Según medida», «Medida», «Restar uno», «Sumar uno») se reusan: un texto, una clave. Lo incluye `catalogo-catalogo.ts` (como los de familias y opciones) y existe aparte para no pasar
 * su tope de líneas.
 */
export const TEXTOS_DE_PROMOCIONES = {
  // «Nueva promoción» (E8-T10; maqueta «Armar promoción por secciones», aprobada por el dueño el 15/12/2026: DEC-CAT-061). El nombre visible de un combo es «Promoción» (DEC-CAT-056).
  "catalogo.promocion.menu": {
    porDefecto: "Promociones",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/promociones/textos-de-promocion.ts",
        nombre: "textosDePromocion",
      },
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/venta/textos-de-venta-de-promocion.ts",
        nombre: "textosDeVentaDePromocion",
      },
    ],
    fuente: { decision: "DEC-CAT-056" },
  },
  "catalogo.promocion.titulo": {
    porDefecto: "Nueva promoción",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/promociones/textos-de-promocion.ts",
        nombre: "textosDePromocion",
      },
    ],
    fuente: { decision: "DEC-CAT-061" },
  },
  "catalogo.promocion.que_lleva": {
    porDefecto: "Qué lleva",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/promociones/textos-de-promocion.ts",
        nombre: "textosDePromocion",
      },
    ],
    fuente: { decision: "DEC-CAT-061" },
  },
  "catalogo.promocion.precio": {
    porDefecto: "Precio",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/promociones/textos-de-promocion.ts",
        nombre: "textosDePromocion",
      },
    ],
    fuente: { decision: "DEC-CAT-061" },
  },
  "catalogo.promocion.cantidad": {
    porDefecto: "Cantidad",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/promociones/textos-de-promocion.ts",
        nombre: "textosDePromocion",
      },
    ],
    fuente: { decision: "DEC-CAT-061" },
  },
  "catalogo.promocion.guardar_version": {
    porDefecto: "Guardar versión",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/promociones/textos-de-promocion.ts",
        nombre: "textosDePromocion",
      },
    ],
    fuente: { decision: "DEC-CAT-061" },
  },
  "catalogo.promocion.asi_queda": {
    porDefecto: "Así queda",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/promociones/textos-de-promocion.ts",
        nombre: "textosDePromocion",
      },
    ],
    fuente: { decision: "DEC-CAT-061" },
  },
  "catalogo.promocion.toda_la_seccion": {
    porDefecto: "Toda la sección",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/promociones/textos-de-promocion.ts",
        nombre: "textosDePromocion",
      },
    ],
    fuente: { decision: "DEC-CAT-061" },
  },
  "catalogo.promocion.elige_uno": {
    porDefecto: "Elige uno",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/promociones/textos-de-promocion.ts",
        nombre: "textosDePromocion",
      },
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/venta/textos-de-venta-de-promocion.ts",
        nombre: "textosDeVentaDePromocion",
      },
    ],
    fuente: { decision: "DEC-CAT-061" },
  },
  "catalogo.promocion.van_todos": {
    porDefecto: "Van todos",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/promociones/textos-de-promocion.ts",
        nombre: "textosDePromocion",
      },
    ],
    fuente: { decision: "DEC-CAT-061" },
  },
  "catalogo.promocion.n_de_m": {
    porDefecto: "{n} de {m}",
    marcadores: ["n", "m"],
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/promociones/textos-de-promocion.ts",
        nombre: "textosDePromocion",
      },
    ],
    fuente: { decision: "DEC-CAT-061" },
  },
  "catalogo.promocion.elige_el_cliente": {
    porDefecto: "Elige el cliente: {medidas}",
    marcadores: ["medidas"],
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/promociones/textos-de-promocion.ts",
        nombre: "textosDePromocion",
      },
    ],
    fuente: { decision: "DEC-CAT-061" },
  },
  // Lista de promociones (PR-A; DEC-CAT-063, aprobada por el dueño el 15/12/2026 con la maqueta «Promociones: lista, guardado, errores y lugar a elegir»).
  "catalogo.promocion.lugares": {
    porDefecto: "Lugares",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/promociones/modelo-de-lista-de-promociones.ts",
        nombre: "textosDeLaListaDePromociones",
      },
    ],
    fuente: { decision: "DEC-CAT-063" },
  },
  "catalogo.promocion.vacia": {
    porDefecto: "Todavía no hay promociones.",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/promociones/modelo-de-lista-de-promociones.ts",
        nombre: "textosDeLaListaDePromociones",
      },
    ],
    fuente: { decision: "DEC-CAT-063" },
  },
  // Errores de contenido y de versión (PR-B; DEC-CAT-064, aprobados por el dueño el 15/12/2026, respuesta (c): dos mensajes que dicen qué plato o lugar falla). El servidor manda solo posiciones: la pantalla pone los nombres.
  "catalogo.promocion.error_plato": {
    porDefecto: "«{plato}» no se puede usar en «{lugar}».",
    marcadores: ["lugar", "plato"],
    largoMaximo: 160,
    usos: ["DE_FICHA"],
    fuente: { decision: "DEC-CAT-064" },
  },
  "catalogo.promocion.error_lugar": {
    porDefecto: "«{lugar}» no está completo.",
    marcadores: ["lugar"],
    largoMaximo: 120,
    usos: ["DE_FICHA"],
    fuente: { decision: "DEC-CAT-064" },
  },
  "catalogo.promocion.error_desactualizada": {
    porDefecto: "Otra persona guardó esta promoción antes. Volvé a abrirla para ver los cambios.",
    largoMaximo: 120,
    usos: ["DE_FICHA"],
    fuente: { decision: "DEC-CAT-064" },
  },
  // T10b, «Lugar a elegir» (PR-C; textos aprobados por el dueño el 15/12/2026, respuesta (d): DEC-CAT-063).
  "catalogo.promocion.lugar_a_elegir": {
    porDefecto: "Lugar a elegir",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/promociones/textos-de-promocion.ts",
        nombre: "textosDePromocion",
      },
    ],
    fuente: { decision: "DEC-CAT-063" },
  },
  "catalogo.promocion.agregar_lugar_a_elegir": {
    porDefecto: "Agregar lugar a elegir",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/promociones/textos-de-promocion.ts",
        nombre: "textosDePromocion",
      },
    ],
    fuente: { decision: "DEC-CAT-063" },
  },
  // «Sale en la carta» (E8-T10, PR-E3): el interruptor que pone una promoción en la carta pública de un local. SUPUESTO (DEC-CAT-075) de Padre, pendiente del dueño: el nombre del interruptor tal como lo aprobó el dueño el
  // 19/12/2026 («Sí a las cuatro. Sobre la c, pido una condición…»); se revierte cambiando solo este texto.
  "catalogo.promocion.sale_en_la_carta": {
    porDefecto: "Sale en la carta",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/promociones/textos-de-sale-en-la-carta.ts",
        nombre: "textosDeSaleEnLaCarta",
      },
    ],
    fuente: { decision: "DEC-CAT-075" },
  },
} as const;
