import type { FichaDePantalla } from "./ficha-de-mesas";

/**
 * LA FICHA DE LA PANTALLA «NUEVA PROMOCIÓN» (E8-T10; DDD:174: toda pantalla nueva nace con ficha). Declara lo que la pantalla ofrece: ruta y archivos, el acceso, el botón con la acción que envía,
 * los estados y cada texto con SU uso y SU fuente. Misma forma que `ficha-de-mesas.ts` (el tipo se importa de ahí: una regla, un lugar) y la comprueba `test/web/ficha-de-nueva-promocion.test.ts`
 * contra el catálogo de textos y el de permisos, para que no se desfase. No crea acciones ni permisos: declara los que ya existen (`productos.crear` y `productos.cambiar_precio`, sin acciones
 * nuevas: DEC-CAT-057; los exige `crearConjunto` y los decide el servidor). Se llega por la fila «Promociones» del menú de Catálogo (con la perilla `conjuntos` del plan); la lista de promociones
 * (ver lo creado, editar, pausar) es un tramo siguiente. La flecha de cada sección, las casillas, las medidas, las opciones, «Elige uno» / «Van todos» y los pasos de cantidad solo cambian lo que la
 * persona está armando (no envían nada), por eso no figuran entre los botones con acción y sí sus textos. Al guardar bien vuelve a la lista de promociones, que dice «Guardado» (DEC-CAT-063 y 064) y resalta la fila nueva. Un error del servidor sale con el mensaje genérico, salvo el nombre repetido (texto aprobado) y el rechazo de un lugar o plato, que dice cuál (DEC-CAT-064).
 * Previene: un botón o un texto que nadie aprobó, y una ruta que se mueve sin que la ficha lo note.
 */

const DEL_DUENO = {
  decidio:
    "el dueño, 15/12/2026, vía Padre («Aprobada la maqueta de promociones»; DEC-CAT-061): la maqueta «Armar promoción por secciones» con su lista de textos nuevos y ya aprobados",
  donde:
    "Pedernal-docs 10-ux-ui, maqueta «Armar promoción por secciones» (artefacto de Claude aprobado el 15/12/2026) y arquitectura/decisiones/registro/DEC-CAT-061.json",
} as const;
const NOMBRE_DE_LA_COSA = {
  decidio:
    "el dueño, 14/12/2026, vía Padre («Para mí son promociones»; DEC-CAT-056): lo que el cliente y el personal ven de un combo se llama «Promoción» / «Promociones»",
  donde:
    "Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md (14/12/2026) y arquitectura/decisiones/registro/DEC-CAT-056.json",
} as const;
const YA_APROBADO = {
  decidio:
    "el dueño, 15/12/2026, vía Padre: la maqueta aprobada reutiliza estos textos ya aprobados («Nombre», «Sin elegir», «Según medida», «Medida», «Restar uno», «Sumar uno»; DEC-CAT-061)",
  donde:
    "Pedernal-docs 10-ux-ui, maqueta «Armar promoción por secciones» (nota «Textos»: «Ya aprobados») y arquitectura/decisiones/registro/DEC-CAT-061.json",
} as const;
const DE_LOS_ERRORES = {
  decidio:
    "el dueño, 15/12/2026, vía Padre («Aprobada la maqueta con tus recomendaciones», respuesta (c): dos mensajes de error que dicen qué plato o lugar falla, y el aviso de que otra persona guardó antes); DEC-CAT-064",
  donde:
    "Pedernal-docs 10-ux-ui, maqueta «Promociones: lista, guardado, errores y lugar a elegir» (artefacto de Claude aprobado el 15/12/2026, tabla «Textos nuevos») y arquitectura/decisiones/registro/DEC-CAT-064.json",
} as const;
const DEL_LUGAR_A_ELEGIR = {
  decidio:
    "el dueño, 15/12/2026, vía Padre («Aprobada la maqueta con tus recomendaciones», respuesta (d): los nombres «Lugar a elegir» y «Agregar lugar a elegir»); DEC-CAT-063",
  donde:
    "Pedernal-docs 10-ux-ui, maqueta «Promociones: lista, guardado, errores y lugar a elegir» (artefacto de Claude aprobado el 15/12/2026, pieza 4) y arquitectura/decisiones/registro/DEC-CAT-063.json",
} as const;
const USO_DE_LA_LISTA_A_ELEGIR = "ListaDeLaPromocion.cliente.tsx";
const USO_DE_LA_PANTALLA = "PantallaDePromocion.cliente.tsx";
const USO_DE_LA_SECCION = "SeccionDeLaPromocion.cliente.tsx";
const USO_DEL_RESUMEN = "ResumenDeLaPromocion.tsx";

export const FICHA_DE_NUEVA_PROMOCION = {
  archivos: [
    "apps/web/app/s/app/(operacion)/catalogo/promociones/nueva/page.tsx",
    "apps/web/app/s/app/acciones-de-promociones.ts",
    "apps/web/servidor/promociones.ts",
    "apps/web/ui/plantillas/promociones/PantallaDePromocion.cliente.tsx",
    "apps/web/ui/plantillas/promociones/SeccionDeLaPromocion.cliente.tsx",
    "apps/web/ui/plantillas/promociones/ListaDeLaPromocion.cliente.tsx",
    "apps/web/ui/plantillas/promociones/ResumenDeLaPromocion.tsx",
    "apps/web/ui/plantillas/promociones/modelo-de-promocion.ts",
    "apps/web/ui/plantillas/promociones/armado-de-la-promocion.ts",
    "apps/web/ui/plantillas/promociones/textos-de-promocion.ts",
  ],
  rutas: ["/catalogo/promociones/nueva"],
  titulo: "catalogo.promocion.titulo",
  acceso: "productos.crear",
  botones: [
    {
      id: "guardar-version",
      texto: "catalogo.promocion.guardar_version",
      hace: { envia: "productos.crear" },
      sinPermiso: "AUSENTE",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "catalogo.promocion.titulo": {
      usos: [USO_DE_LA_PANTALLA + " (título de la pantalla)"],
      fuente: DEL_DUENO,
    },
    "catalogo.promocion.menu": {
      usos: ["menu-filas-catalogo.ts (fila «Promociones» del menú)"],
      fuente: NOMBRE_DE_LA_COSA,
    },
    "catalogo.promocion.precio": { usos: [USO_DE_LA_PANTALLA], fuente: DEL_DUENO },
    "catalogo.promocion.que_lleva": { usos: [USO_DE_LA_PANTALLA], fuente: DEL_DUENO },
    "catalogo.promocion.asi_queda": { usos: [USO_DE_LA_PANTALLA], fuente: DEL_DUENO },
    "catalogo.promocion.guardar_version": { usos: [USO_DE_LA_PANTALLA], fuente: DEL_DUENO },
    "catalogo.promocion.cantidad": { usos: [USO_DE_LA_SECCION], fuente: DEL_DUENO },
    "catalogo.promocion.toda_la_seccion": {
      usos: [USO_DE_LA_SECCION + " (insignia)", USO_DEL_RESUMEN],
      fuente: DEL_DUENO,
    },
    "catalogo.promocion.error_solo_servicios": {
      usos: [USO_DE_LA_PANTALLA + " (aviso bajo «Así queda»; la pantalla pone el nombre)"],
      fuente: DE_LOS_ERRORES,
    },
    "catalogo.promocion.seccion_con_servicios": {
      usos: [USO_DE_LA_SECCION + " (aviso de la sección entera)"],
      fuente: DE_LOS_ERRORES,
    },
    "catalogo.promocion.n_de_m": { usos: [USO_DE_LA_SECCION + " (insignia)"], fuente: DEL_DUENO },
    "catalogo.promocion.elige_uno": {
      usos: [USO_DE_LA_SECCION + " (modo)", USO_DEL_RESUMEN],
      fuente: DEL_DUENO,
    },
    "catalogo.promocion.van_todos": { usos: [USO_DE_LA_SECCION + " (modo)"], fuente: DEL_DUENO },
    "catalogo.promocion.elige_el_cliente": {
      usos: [USO_DE_LA_SECCION + " (ayuda bajo las medidas)"],
      fuente: DEL_DUENO,
    },
    "catalogo.promocion.error_plato": {
      usos: [USO_DE_LA_PANTALLA + " (aviso bajo «Así queda»; la pantalla pone los nombres)"],
      fuente: DE_LOS_ERRORES,
    },
    "catalogo.promocion.error_lugar": {
      usos: [USO_DE_LA_PANTALLA + " (aviso bajo «Así queda»; la pantalla pone el nombre)"],
      fuente: DE_LOS_ERRORES,
    },
    "catalogo.promocion.error_servicio": {
      usos: [USO_DE_LA_PANTALLA + " (aviso bajo «Así queda»; la pantalla pone el nombre)"],
      fuente: DE_LOS_ERRORES,
    },
    "catalogo.promocion.error_desactualizada": {
      usos: [
        "promociones-web.ts (código CATALOGO_PROMOCION_DESACTUALIZADA; lo muestra «Editar», PR-C)",
      ],
      fuente: DE_LOS_ERRORES,
    },
    "catalogo.promocion.lugar_a_elegir": {
      usos: [USO_DE_LA_LISTA_A_ELEGIR + " (título del lugar)", USO_DEL_RESUMEN],
      fuente: DEL_LUGAR_A_ELEGIR,
    },
    "catalogo.promocion.agregar_lugar_a_elegir": {
      usos: [USO_DE_LA_PANTALLA + " (botón bajo «Qué lleva»)"],
      fuente: DEL_LUGAR_A_ELEGIR,
    },
    "catalogo.accion.quitar": {
      usos: [USO_DE_LA_LISTA_A_ELEGIR + " (saca el lugar)"],
      fuente: YA_APROBADO,
    },
    "catalogo.dato.nombre": { usos: [USO_DE_LA_PANTALLA], fuente: YA_APROBADO },
    "catalogo.dato.sin_elegir": {
      usos: [USO_DE_LA_SECCION + " (sin opción decidida)", USO_DEL_RESUMEN + " (medida sin tocar)"],
      fuente: YA_APROBADO,
    },
    "catalogo.precio.segun_medida": { usos: [USO_DE_LA_SECCION], fuente: YA_APROBADO },
    "ventas.venta.medida": {
      usos: [USO_DE_LA_SECCION, USO_DEL_RESUMEN],
      fuente: YA_APROBADO,
    },
    "ventas.venta.restar_uno": { usos: [USO_DE_LA_SECCION], fuente: YA_APROBADO },
    "ventas.venta.sumar_uno": { usos: [USO_DE_LA_SECCION], fuente: YA_APROBADO },
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDePantalla;
