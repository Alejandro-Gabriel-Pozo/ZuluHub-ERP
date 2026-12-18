/**
 * LA FICHA DE LA PANTALLA «COMPROBANTES DE UN CLIENTE» (DDD:174: toda pantalla nueva nace con ficha). Una ruta: `/facturacion/comprobantes/por-cliente?cliente=<id>`, la lista de los comprobantes que tienen a ese cliente
 * (la parte del directorio) como receptor, en TODAS las sucursales que la persona ve, con la sucursal de cada uno. Se llega desde la ficha del cliente (`/clientes/[id]`), con un enlace que solo se ofrece si la parte
 * es cliente y la persona tiene `comprobantes.ver`. La lee la acción `comprobantes.ver` (sin permiso nuevo: muestra lo mismo que ya muestra el listado de una sucursal, reagrupado por cliente). Sin texto nuevo: el título
 * es el del listado de comprobantes («Comprobantes»), el nombre del cliente va debajo como dato y las columnas, el estado y la lista vacía son los del listado (orden de Padre, 18/12/2026: interfaz sobria).
 * La comprueba `test/web/ficha-de-comprobantes-de-un-cliente.test.ts`. Previene: un texto o un botón que nadie aprobó y un permiso que se ensancha sin que la ficha lo note.
 *
 * LÍMITES (declarados en el PR): el filtro es por la parte receptora (`receptor_parte_id`): un comprobante emitido sin elegir al cliente del directorio no aparece (el dueño confirmó que el cliente se elige del
 * directorio y, si no existe, se da de alta); las sucursales salen del alcance de la persona, nunca de la dirección, y sin ninguna en su alcance la consulta responde que está fuera de alcance. Costo de revertir:
 * quitar la ruta y el enlace; no hay datos nuevos.
 */

const YA_EXISTENTE = {
  decidio:
    "el dueño: texto ya aprobado y en uso en el listado de comprobantes (se reutiliza, no se duplica)",
  donde:
    "Pedernal-docs, catálogo de textos aprobados (`fiscal.pantalla.*` en src/capacidades/vocabulario/catalogo-fiscal-pantallas.ts)",
} as const;
const USO = "apps/web/ui/plantillas/facturacion/modelo-de-comprobantes-de-un-cliente.ts";
const RUTA = "/facturacion/comprobantes/por-cliente";

export const FICHA_DE_COMPROBANTES_DE_UN_CLIENTE = {
  archivos: [
    "apps/web/app/s/app/(operacion)/facturacion/comprobantes/por-cliente/page.tsx",
    "apps/web/ui/plantillas/facturacion/modelo-de-comprobantes-de-un-cliente.ts",
  ],
  pantallas: [{ ruta: RUTA, accion: "comprobantes.ver" }],
  botones: [
    {
      id: "comprobantes-del-cliente",
      texto: "fiscal.pantalla.listado_titulo",
      hace: { navega: RUTA },
      sinPermiso: "AUSENTE",
      permiso: "comprobantes.ver",
    },
    {
      id: "pagina-siguiente",
      texto: "fiscal.pantalla.listado_pagina_siguiente",
      hace: { navega: RUTA },
      sinPermiso: "AUSENTE",
      permiso: "comprobantes.ver",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO", VACIO: "fiscal.pantalla.listado_vacio" },
  textos: {
    "fiscal.pantalla.listado_titulo": {
      usos: [USO, "título de la pantalla y texto del enlace desde la ficha del cliente"],
      fuente: YA_EXISTENTE,
    },
    "fiscal.pantalla.listado_rotulo_sucursal": {
      usos: [USO, "encabezado de la columna con la sucursal de cada comprobante"],
      fuente: YA_EXISTENTE,
    },
    "fiscal.pantalla.listado_pagina_siguiente": {
      usos: [USO, "enlace a la página que sigue"],
      fuente: YA_EXISTENTE,
    },
    "fiscal.pantalla.listado_vacio": {
      usos: [
        USO,
        "lista vacía: el cliente no tiene comprobantes en las sucursales que la persona ve",
      ],
      fuente: YA_EXISTENTE,
    },
  },
  estadoDeLaFicha: "TERMINADA",
} as const;
