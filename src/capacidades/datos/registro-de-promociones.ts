import type { DefinicionDeDato, Proposito } from "./tipos-de-datos";

/**
 * Los datos de «Nueva promoción» (E8-T10): el nombre y el precio de una promoción (un combo, que es un producto) y las casillas con las que se marca una sección entera o un plato, en su propio
 * archivo para no pasar el tope de líneas por archivo del registro de productos. `registro.ts` los junta con el resto. Las medidas, las opciones y las cantidades son botones, no campos.
 */

const REQUIERE_CATALOGO = { modulo: "catalogo", estadoDeEmpresa: ["ACTIVE"] } as const;
const PANTALLA_DE_PROMOCION = "apps/web/ui/plantillas/promociones/PantallaDePromocion.cliente.tsx";
const LISTA_DE_PROMOCION = "apps/web/ui/plantillas/promociones/ListaDeLaPromocion.cliente.tsx";
const SALE_EN_LA_CARTA =
  "apps/web/ui/plantillas/promociones/SaleEnLaCartaDeLaPromocion.cliente.tsx";
const SECCION_DE_PROMOCION = "apps/web/ui/plantillas/promociones/SeccionDeLaPromocion.cliente.tsx";
const CARTA_PROPOSITO = (para: string): Proposito => ({
  para,
  fuente:
    "Pedernal-docs/11-especificaciones/decisiones-del-dueno-2026-12.md (respuesta del dueño del 19/12/2026, relevada por Padre: «Sí a las cuatro. Sobre la c, pido una condición: que el cambio de ese interruptor quede registrado en la auditoría.»), DEC-CAT-075 y DEC-CAT-076",
});
const PROMOCION_PROPOSITO = (para: string): Proposito => ({
  para,
  fuente:
    "la maqueta «Armar promoción por secciones» (aprobada por el dueño el 15/12/2026, vía Padre: «Aprobada la maqueta de promociones»; DEC-CAT-061) y 11-especificaciones/e8-combos-especificacion.md (`crearConjunto`, permisos `productos.crear` y `productos.cambiar_precio`; `guardarConjunto` con nombre y precio, DEC-CAT-067)",
});

export const DATOS_DE_PROMOCIONES = {
  "nombre-de-la-promocion": {
    // Es el nombre de un producto (el combo): una sola regla, la de `nombre-de-producto.ts`; `crearConjunto` lo valida con ella.
    ficha: "src/primitivas/texto/nombre-de-producto.ts",
    propositos: [
      PROMOCION_PROPOSITO(
        "Nombre de una promoción, al crearla o al editarla (obligatorio, único entre los productos de la empresa).",
      ),
    ],
    consumidores: [PANTALLA_DE_PROMOCION],
    ponerPor: ["productos.crear", "productos.editar"],
    requiere: REQUIERE_CATALOGO,
  },
  "precio-de-la-promocion": {
    // El importe se tipea en pesos con dos decimales (`CampoImporte`) y viaja como texto decimal (ADR-006); la validez la decide la primitiva del precio de venta dentro de `crearConjunto`.
    ficha: "src/primitivas/dinero/precio-de-venta.ts",
    propositos: [
      PROMOCION_PROPOSITO(
        "Precio de venta de una promoción, al crearla o al editarla (DEC-CAT-067), IVA incluido, para toda la empresa: un solo precio, no depende de lo que lleva ni de la medida que elige el cliente.",
      ),
    ],
    consumidores: [PANTALLA_DE_PROMOCION],
    ponerPor: ["productos.crear", "productos.editar", "productos.cambiar_precio"],
    requiere: REQUIERE_CATALOGO,
  },
  "seccion-de-la-promocion": {
    // Un sí o un no: «esta sección entera va en la promoción». El lugar que se guarda es «a elegir» sin lista de platos; las reglas son las de `conjuntos.ts` (el servidor decide).
    ficha: "src/modulos/catalogo/dominio/conjuntos.ts",
    propositos: [
      PROMOCION_PROPOSITO(
        "Marcar una sección de la carta entera como parte de una promoción nueva («Toda la sección»): el cliente elige entre sus platos que no tienen medidas.",
      ),
    ],
    consumidores: [SECCION_DE_PROMOCION],
    ponerPor: ["productos.crear"],
    requiere: REQUIERE_CATALOGO,
  },
  "plato-de-la-promocion": {
    // Un sí o un no: «este plato va en la promoción». Con su medida, sus opciones y su cantidad (botones, no campos de texto).
    ficha: "src/modulos/catalogo/dominio/conjuntos.ts",
    propositos: [
      PROMOCION_PROPOSITO(
        "Marcar un plato de una sección como parte de una promoción nueva: va siempre si es el único marcado de su sección, o entra a elegir o a llevar según el modo de la sección.",
      ),
    ],
    consumidores: [SECCION_DE_PROMOCION],
    ponerPor: ["productos.crear"],
    requiere: REQUIERE_CATALOGO,
  },
  "plato-del-lugar-a-elegir": {
    // Un sí o un no: «este plato entra en el lugar a elegir». Los platos con medidas no entran (DEC-CAT-065); las reglas (de 2 a 50 platos, de cualquier sección) son las de `conjuntos.ts`.
    ficha: "src/modulos/catalogo/dominio/conjuntos.ts",
    propositos: [
      PROMOCION_PROPOSITO(
        "Marcar un plato de cualquier sección como una de las opciones de un «Lugar a elegir» de una promoción nueva: el cliente elige uno entre los marcados (de 2 a 50).",
      ),
    ],
    consumidores: [LISTA_DE_PROMOCION],
    ponerPor: ["productos.crear"],
    requiere: REQUIERE_CATALOGO,
  },
  "sale-en-la-carta-de-la-promocion": {
    // Un sí o un no: «esta promoción sale en la carta pública de este local». El caso de uso fija el ESTADO (no alterna) y audita el cambio.
    ficha: "src/modulos/catalogo/dominio/conjunto-en-la-carta.ts",
    propositos: [
      CARTA_PROPOSITO(
        "Poner una promoción en la carta pública y el QR del local con el que se trabaja, o sacarla: se ve su nombre y su precio, y solo mientras todo lo que lleva esté a la vista en esa carta.",
      ),
    ],
    consumidores: [SALE_EN_LA_CARTA],
    ponerPor: ["productos.editar", "productos.cambiar_precio"],
    requiere: REQUIERE_CATALOGO,
  },
  "seccion-de-la-carta-de-la-promocion": {
    // Una sola elección entre las secciones activas de la carta (lista cerrada del servidor); el caso de uso vuelve a comprobar que exista y esté activa.
    ficha: "src/modulos/catalogo/casos-de-uso/conjunto-en-la-carta.ts",
    propositos: [
      CARTA_PROPOSITO(
        "Elegir en qué sección de la carta pública sale una promoción (una promoción no tiene sección propia).",
      ),
    ],
    consumidores: [SALE_EN_LA_CARTA],
    ponerPor: ["productos.editar", "productos.cambiar_precio"],
    requiere: REQUIERE_CATALOGO,
  },
} as const satisfies Readonly<Record<string, DefinicionDeDato>>;
