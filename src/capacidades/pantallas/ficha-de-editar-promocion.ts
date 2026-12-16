import type { FichaDePantalla } from "./ficha-de-mesas";

/**
 * LA FICHA DE LA PANTALLA «EDITAR» UNA PROMOCIÓN (E8-T10, PR-C2; DDD:174: toda pantalla nueva nace con ficha): `/catalogo/promociones/[id]`, a la que se llega con el enlace «Editar» de cada fila de la lista.
 * Es la misma pantalla de «Nueva promoción» (`ficha-de-nueva-promocion.ts`: sus campos, textos y botones) con lo guardado ya marcado: Nombre y Precio se muestran y NO se cambian (no hay caso de uso para
 * cambiarlos en un combo; acordado con Padre el 16/12/2026), y «Guardar versión» crea una versión nueva de «Qué lleva» mandando la versión que se vio (control de versión: si otra persona guardó antes sale
 * «Otra persona guardó esta promoción antes. Volvé a abrirla para ver los cambios.» y no se escribe nada). Una promoción que la pantalla no puede armar sin perder algo NO se abre: sale el mensaje genérico
 * (DEC-CAT-066). No crea acciones ni permisos: declara los que ya existen (`productos.ver` para leer, `productos.editar` para guardar, los que exigen `verPromocion` y `guardarConjunto`).
 * Previene: editar una promoción y perder contenido en silencio, o cambiar nombre y precio por una puerta que no es la del precio. Chequeo: `test/web/ficha-de-editar-promocion.test.ts`.
 */

const YA_APROBADO = {
  decidio:
    "el dueño (texto ya aprobado y en uso: «Editar» del catálogo, y los de «Nueva promoción», DEC-CAT-061), reutilizado sin cambios; DEC-CAT-066",
  donde:
    "Pedernal-docs 10-ux-ui, maqueta «Promociones: lista, guardado, errores y lugar a elegir» (estado «Editar» de la pieza 1) y arquitectura/decisiones/registro/DEC-CAT-066.json",
} as const;

export const FICHA_DE_EDITAR_PROMOCION = {
  archivos: [
    "apps/web/app/s/app/(operacion)/catalogo/promociones/[id]/page.tsx",
    "apps/web/app/s/app/acciones-de-promociones.ts",
    "apps/web/servidor/promociones.ts",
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
    "catalogo.promocion.guardar_version": {
      usos: ["PantallaDePromocion.cliente.tsx (el mismo botón de «Nueva promoción»)"],
      fuente: YA_APROBADO,
    },
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDePantalla;
