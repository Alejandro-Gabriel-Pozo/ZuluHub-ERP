import type { FichaDePantalla } from "./tipos-de-ficha-de-reservas";

/**
 * LAS FICHAS DE «ARMADOS» Y «CAMAS» Y LO QUE SUMA A LA DE «HABITACIONES» (Reservas; maqueta v3 del dueño, 12/12/2026; DEC-RES-040; DDD:174: toda pantalla nueva nace con ficha). Mismo formato que
 * las de `ficha-de-reservas.ts` (que importa de acá las piezas del botón «Armados» de «Habitaciones»: ese archivo está cerca del tope de líneas). Las comprueba `test/web/ficha-de-reservas.test.ts`
 * contra el catálogo de textos, el de módulos y la tabla del menú. No crean acciones ni permisos. Previene: un botón o un texto que nadie aprobó, y una ruta o una fila de menú que se mueve sin
 * que la ficha lo note.
 */

type Textos = FichaDePantalla["textos"];

/** Los textos de «Armados», «Camas» y del botón «Armados» salen de la maqueta v3 del dueño (12/12/2026) y su inventario lo aceptó el orquestador (DEC-RES-040). */
const MAQUETA_V3 = {
  decidio:
    "el dueño, 12/12/2026: la maqueta v3 de Reservas con las pantallas «Armados» y «Camas» y el botón «Armados» de «Habitaciones» y sus textos (DEC-RES-040)",
  donde:
    "Pedernal-docs: maqueta «Reservas del hotel v3» (12/12/2026) y arquitectura/decisiones/registro/DEC-RES-040.json del repositorio de código",
} as const;
const USO_DEL_MODELO_DE_ARMADOS = "modelo de la lista (modelo-de-armados.ts)";
const USO_DEL_MODELO_DE_CAMAS = "modelo de la lista (modelo-de-camas.ts)";
const USO_DE_LAS_VENTANAS = "ventanas de la pantalla";
const USO_DEL_MENU = "fila del menú";
const USO_DE_LAS_PESTANAS = "pestaña de Reservas";
const COMUNES = [
  "apps/web/ui/plantillas/reservas/modelo-de-reservas.ts",
  "apps/web/ui/plantillas/reservas/PestanasDeReservas.tsx",
  "apps/web/ui/plantillas/reservas/VentanaDeReservas.cliente.tsx",
  "apps/web/ui/plantillas/reservas/useCambioDeEstado.ts",
  "apps/web/ui/plantillas/reservas/rutas-de-reservas.ts",
] as const;
const DE_LAS_VENTANAS_COMUNES = {
  "catalogo.accion.guardar": { usos: [USO_DE_LAS_VENTANAS], fuente: MAQUETA_V3 },
  "catalogo.accion.cancelar": { usos: [USO_DE_LAS_VENTANAS], fuente: MAQUETA_V3 },
  "salon.texto.escritorio_cerrar": { usos: [USO_DE_LAS_VENTANAS], fuente: MAQUETA_V3 },
  "reservas.menu.area": {
    usos: ["grupo «Reservas» del menú (área Ventas)", "rótulo de las pestañas de Reservas"],
    fuente: MAQUETA_V3,
  },
  "reservas.tipos.titulo": { usos: [USO_DE_LAS_PESTANAS], fuente: MAQUETA_V3 },
  "reservas.habitaciones.titulo": { usos: [USO_DE_LAS_PESTANAS], fuente: MAQUETA_V3 },
  "reservas.armados.titulo": {
    usos: ["título de la pantalla «Armados»", USO_DEL_MENU, USO_DE_LAS_PESTANAS],
    fuente: MAQUETA_V3,
  },
  "reservas.camas.titulo": {
    usos: ["título de la pantalla «Camas»", USO_DEL_MENU, USO_DE_LAS_PESTANAS],
    fuente: MAQUETA_V3,
  },
} as const satisfies Textos;

const PESTANAS = [
  {
    id: "pestana-tipos",
    texto: "reservas.tipos.titulo",
    hace: { navega: "/reservas/tipos-de-habitacion" },
    sinPermiso: "AUSENTE",
  },
  {
    id: "pestana-habitaciones",
    texto: "reservas.habitaciones.titulo",
    hace: { navega: "/reservas/habitaciones" },
    sinPermiso: "AUSENTE",
  },
  {
    id: "pestana-armados",
    texto: "reservas.armados.titulo",
    hace: { navega: "/reservas/armados" },
    sinPermiso: "AUSENTE",
  },
  {
    id: "pestana-camas",
    texto: "reservas.camas.titulo",
    hace: { navega: "/reservas/camas" },
    sinPermiso: "AUSENTE",
  },
] as const;

export const FICHA_DE_ARMADOS = {
  archivos: [
    "apps/web/app/s/app/(operacion)/reservas/armados/page.tsx",
    "apps/web/ui/plantillas/reservas/PantallaDeArmados.tsx",
    "apps/web/ui/plantillas/reservas/VentanasDeArmados.cliente.tsx",
    "apps/web/ui/plantillas/reservas/modelo-de-armados.ts",
    ...COMUNES,
  ],
  rutas: ["/reservas/armados"],
  titulo: "reservas.armados.titulo",
  acceso: "armados.ver",
  botones: [
    ...PESTANAS,
    {
      id: "agregar",
      texto: "reservas.armados.agregar",
      hace: { envia: "armados.crear" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "editar",
      texto: "reservas.armados.editar",
      hace: { envia: "armados.editar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "activo-desactivar",
      texto: "reservas.armados.activo",
      hace: { envia: "armados.desactivar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "activo-reactivar",
      texto: "reservas.armados.activo",
      hace: { envia: "armados.reactivar" },
      sinPermiso: "AUSENTE",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    ...DE_LAS_VENTANAS_COMUNES,
    "reservas.armados.agregar": {
      usos: [USO_DEL_MODELO_DE_ARMADOS, "botón que abre la ventana de alta"],
      fuente: MAQUETA_V3,
    },
    "reservas.armados.editar": {
      usos: [USO_DEL_MODELO_DE_ARMADOS, "botón que abre la ventana de cada fila"],
      fuente: MAQUETA_V3,
    },
    "reservas.armados.activo": {
      usos: [USO_DEL_MODELO_DE_ARMADOS, "interruptor de cada fila"],
      fuente: MAQUETA_V3,
    },
    "reservas.armados.resumen": { usos: [USO_DEL_MODELO_DE_ARMADOS], fuente: MAQUETA_V3 },
    "reservas.armados.resumen_una": { usos: [USO_DEL_MODELO_DE_ARMADOS], fuente: MAQUETA_V3 },
    "reservas.armados.ventana.titulo": {
      usos: [USO_DEL_MODELO_DE_ARMADOS, "título de las ventanas de alta y de edición"],
      fuente: MAQUETA_V3,
    },
    "reservas.armados.nombre": { usos: [USO_DE_LAS_VENTANAS], fuente: MAQUETA_V3 },
    "reservas.armados.plazas": { usos: [USO_DE_LAS_VENTANAS], fuente: MAQUETA_V3 },
    "reservas.armados.camas_que_ofrece": { usos: [USO_DE_LAS_VENTANAS], fuente: MAQUETA_V3 },
    "reservas.capacidad.resumen.plaza": { usos: [USO_DEL_MODELO_DE_ARMADOS], fuente: MAQUETA_V3 },
    "reservas.capacidad.resumen.plazas": { usos: [USO_DEL_MODELO_DE_ARMADOS], fuente: MAQUETA_V3 },
    "reservas.tipos.habitacion": { usos: [USO_DEL_MODELO_DE_ARMADOS], fuente: MAQUETA_V3 },
    "reservas.tipos.habitaciones": { usos: [USO_DEL_MODELO_DE_ARMADOS], fuente: MAQUETA_V3 },
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDePantalla;

export const FICHA_DE_CAMAS = {
  archivos: [
    "apps/web/app/s/app/(operacion)/reservas/camas/page.tsx",
    "apps/web/ui/plantillas/reservas/PantallaDeCamas.tsx",
    "apps/web/ui/plantillas/reservas/VentanasDeCamas.cliente.tsx",
    "apps/web/ui/plantillas/reservas/modelo-de-camas.ts",
    ...COMUNES,
  ],
  rutas: ["/reservas/camas"],
  titulo: "reservas.camas.titulo",
  acceso: "camas.ver",
  botones: [
    ...PESTANAS,
    {
      id: "agregar",
      texto: "reservas.camas.agregar",
      hace: { envia: "camas.crear" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "editar",
      texto: "reservas.camas.editar",
      hace: { envia: "camas.editar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "activa-desactivar",
      texto: "reservas.camas.activa",
      hace: { envia: "camas.desactivar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "activa-reactivar",
      texto: "reservas.camas.activa",
      hace: { envia: "camas.reactivar" },
      sinPermiso: "AUSENTE",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    ...DE_LAS_VENTANAS_COMUNES,
    "reservas.camas.agregar": {
      usos: [USO_DEL_MODELO_DE_CAMAS, "botón que abre la ventana de alta"],
      fuente: MAQUETA_V3,
    },
    "reservas.camas.editar": {
      usos: [USO_DEL_MODELO_DE_CAMAS, "botón que abre la ventana de cada fila"],
      fuente: MAQUETA_V3,
    },
    "reservas.camas.activa": {
      usos: [USO_DEL_MODELO_DE_CAMAS, "interruptor de cada fila"],
      fuente: MAQUETA_V3,
    },
    "reservas.camas.ventana.titulo": {
      usos: [USO_DEL_MODELO_DE_CAMAS, "título de las ventanas de alta y de edición"],
      fuente: MAQUETA_V3,
    },
    "reservas.camas.nombre": { usos: [USO_DE_LAS_VENTANAS], fuente: MAQUETA_V3 },
    "reservas.camas.descripcion": { usos: [USO_DE_LAS_VENTANAS], fuente: MAQUETA_V3 },
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDePantalla;

/** Lo que el botón «Armados» suma a la ficha de «Habitaciones» (se mezcla ahí): sus archivos, su botón y sus textos. */
export const ARCHIVOS_DEL_BOTON_ARMADOS = [
  "apps/web/ui/plantillas/reservas/VentanaDeArmadosDeLaHabitacion.cliente.tsx",
  "apps/web/ui/plantillas/reservas/modelo-de-armados.ts",
] as const;

export const BOTON_ARMADOS_DE_LA_HABITACION = {
  id: "armados",
  texto: "reservas.habitaciones.armados",
  hace: { envia: "habitaciones.editar" },
  sinPermiso: "AUSENTE",
} as const;

export const TEXTOS_DEL_BOTON_ARMADOS = {
  "reservas.habitaciones.armados": {
    usos: [
      "modelo de la lista (modelo-de-habitaciones.ts)",
      "botón que abre la ventana de cada fila",
    ],
    fuente: MAQUETA_V3,
  },
  "reservas.habitaciones.sin_armados": {
    usos: ["modelo de la lista (modelo-de-habitaciones.ts)"],
    fuente: MAQUETA_V3,
  },
  "reservas.habitaciones.armados.titulo": {
    usos: ["modelo de la lista (modelo-de-habitaciones.ts)", "título de la ventana de armados"],
    fuente: MAQUETA_V3,
  },
  "reservas.habitaciones.armados.admite": { usos: [USO_DE_LAS_VENTANAS], fuente: MAQUETA_V3 },
  "reservas.capacidad.resumen.plaza": {
    usos: ["opción de cada armado en la ventana de armados de la habitación"],
    fuente: MAQUETA_V3,
  },
  "reservas.capacidad.resumen.plazas": {
    usos: ["opción de cada armado en la ventana de armados de la habitación"],
    fuente: MAQUETA_V3,
  },
} as const satisfies Textos;
