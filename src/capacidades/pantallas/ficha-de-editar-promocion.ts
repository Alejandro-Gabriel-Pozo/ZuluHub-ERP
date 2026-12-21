import type { FichaDePantalla } from "./ficha-de-mesas";

/**
 * LA FICHA DE LA PANTALLA «EDITAR» UNA PROMOCIÓN (E8-T10, PR-C2; DDD:174: toda pantalla nueva nace con ficha): `/catalogo/promociones/[id]`, a la que se llega con el enlace «Editar» de cada fila de la lista.
 * Es la misma pantalla de «Nueva promoción» (`ficha-de-nueva-promocion.ts`: sus campos, textos y botones) con lo guardado ya marcado: Nombre y Precio se editan como al crear (DEC-CAT-067) y «Guardar versión» guarda todo o nada en una sola operación del servidor: una versión nueva de «Qué lleva»
 * y, si cambiaron, el nombre y el precio (fila de precio nueva; las cuentas abiertas conservan el suyo). Manda lo que se vio al abrir (la versión, el nombre y la fila de precio): si otra persona guardó antes sale
 * «Otra persona guardó esta promoción antes. Volvé a abrirla para ver los cambios.» y no se escribe nada. Cambiar el precio exige además `productos.cambiar_precio`: sin él el servidor rechaza con el genérico. Una promoción que la pantalla no puede armar sin perder algo NO se abre: sale el mensaje genérico
 * (DEC-CAT-066). No crea acciones ni permisos: declara los que ya existen (`productos.ver` para leer, `productos.editar` para guardar, los que exigen `verPromocion` y `guardarConjunto`).
 * Previene: editar una promoción y perder contenido en silencio, o cambiar el precio sin el permiso del precio. Chequeo: `test/web/ficha-de-editar-promocion.test.ts`.
 */

const YA_APROBADO = {
  decidio:
    "el dueño (texto ya aprobado y en uso: «Editar» del catálogo, y los de «Nueva promoción», DEC-CAT-061), reutilizado sin cambios; DEC-CAT-066 y DEC-CAT-067",
  donde:
    "Pedernal-docs 10-ux-ui, maqueta «Promociones: lista, guardado, errores y lugar a elegir» (estado «Editar» de la pieza 1) y arquitectura/decisiones/registro/DEC-CAT-066.json y DEC-CAT-067.json",
} as const;

/** El interruptor «Sale en la carta» (E8-T10, PR-E3): el nombre tal como lo aprobó el dueño el 19/12/2026; SUPUESTO de Padre pendiente de su confirmación (DEC-CAT-075). */
const SALE_EN_LA_CARTA = {
  decidio:
    "el dueño, 19/12/2026, vía Padre («Sí a las cuatro. Sobre la c, pido una condición: que el cambio de ese interruptor quede registrado en la auditoría.»); el nombre exacto es SUPUESTO (DEC-CAT-075) de Padre pendiente de confirmación",
  donde:
    "Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-12.md (respuesta del dueño del 19/12/2026, relevada por Padre) y arquitectura/decisiones/registro/DEC-CAT-075.json y DEC-CAT-076.json",
} as const;

export const FICHA_DE_EDITAR_PROMOCION = {
  archivos: [
    "apps/web/app/s/app/(operacion)/catalogo/promociones/[id]/page.tsx",
    "apps/web/app/s/app/acciones-de-promociones.ts",
    "apps/web/servidor/promociones.ts",
    "apps/web/servidor/sale-en-la-carta.ts",
    "apps/web/ui/plantillas/promociones/SaleEnLaCartaDeLaPromocion.cliente.tsx",
    "apps/web/ui/plantillas/promociones/textos-de-sale-en-la-carta.ts",
  ],
  rutas: ["/catalogo/promociones/[id]"],
  titulo: "catalogo.accion.editar",
  acceso: "productos.editar",
  botones: [
    {
      id: "guardar-version",
      texto: "catalogo.promocion.guardar_version",
      hace: { envia: "productos.editar" },
      sinPermiso: "AUSENTE",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "catalogo.accion.editar": {
      usos: ["page.tsx (título de la pantalla)"],
      fuente: YA_APROBADO,
    },
    "catalogo.promocion.sale_en_la_carta": {
      usos: [
        "SaleEnLaCartaDeLaPromocion.cliente.tsx (la casilla que pone la promoción en la carta pública del local)",
      ],
      fuente: SALE_EN_LA_CARTA,
    },
    "catalogo.dato.seccion_de_la_carta": {
      usos: [
        "SaleEnLaCartaDeLaPromocion.cliente.tsx (el nombre del grupo con que se elige la sección de la carta)",
      ],
      fuente: YA_APROBADO,
    },
    "catalogo.promocion.guardar_version": {
      usos: ["PantallaDePromocion.cliente.tsx (el mismo botón de «Nueva promoción»)"],
      fuente: YA_APROBADO,
    },
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDePantalla;
