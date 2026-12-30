import {
  ARCHIVOS_DEL_BOTON_ARMADOS,
  BOTON_ARMADOS_DE_LA_HABITACION,
  TEXTOS_DEL_BOTON_ARMADOS,
} from "./ficha-de-armados";
import {
  BOTONES_DE_TIPOS_DE_EMPRESA,
  TEXTOS_DE_LA_FICHA_DE_TIPOS_DE_EMPRESA,
} from "./partes-de-tipos-de-empresa";
import type { FichaDePantalla, FuenteDeTexto } from "./tipos-de-ficha-de-reservas";

/**
 * LAS FICHAS DE «TIPOS DE HABITACIÓN» Y «HABITACIONES» (PR-RES-1; DDD:174: toda pantalla nueva nace con ficha). Declaran rutas y archivos, el acceso, los botones con la acción de permiso que
 * envía cada uno, los estados y cada texto con SU uso y SU fuente. Igual que la de «Mesas», llevan su tipo local (todavía no hay analizador común de fichas) y las comprueba
 * `test/web/ficha-de-reservas.test.ts` contra el catálogo de textos, el de módulos y la tabla del menú. No crean acciones ni permisos. Previene: un botón o un texto que nadie aprobó, y una ruta
 * o una fila de menú que se mueve sin que la ficha lo note.
 */

const MAQUETA_APROBADA: FuenteDeTexto = {
  decidio:
    "el dueño, 11/12/2026 («Sí a las dos»: aprobó la maqueta de «Habitaciones» y «Tipos de habitación» con su inventario de textos, sin el aviso de desactivar; DEC-RES-030)",
  donde:
    "Pedernal-docs: la decisión del 11/12/2026 (Reservas, PR-RES-1; por asentar en 11-especificaciones/decisiones-del-dueno-2026-12.md), la maqueta maqueta-pr-res-1.html y arquitectura/decisiones/registro/DEC-RES-030.json del repositorio de código",
};
const SINGULAR: FuenteDeTexto = {
  decidio:
    "por delegación del dueño (fila 173 de decisiones-del-dueno-2026-11.md), 11/12/2026: el singular de los resúmenes de capacidad, como «1 menor» y «1 habitación» de la maqueta (DEC-RES-031)",
  donde:
    "Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md (fila 173) y arquitectura/decisiones/registro/DEC-RES-031.json del repositorio de código",
};
const DELEGADO_BLOQUEO_CON_RESERVAS: FuenteDeTexto = {
  decidio:
    "por delegación del dueño (fila 173 de decisiones-del-dueno-2026-11.md), 30/12/2026: los textos de bloquear una habitación con reservas, acta A-112 punto 11 (DEC-RES-160)",
  donde:
    "Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md (fila 173) y arquitectura/decisiones/registro/DEC-RES-160.json del repositorio de código",
};
/** Los textos de «Bloqueos» salen de la maqueta v6 del dueño (12/12/2026); los dos de la v7 (la línea de las noches y el estado vacío) los aceptó el orquestador (DEC-RES-034). */
const MAQUETA_DE_BLOQUEOS: FuenteDeTexto = {
  decidio:
    "el dueño, 12/12/2026: la maqueta v6 de Reservas con la pantalla «Bloqueos» y sus textos (DEC-RES-032 y DEC-RES-034)",
  donde:
    "Pedernal-docs: maqueta «Reservas del hotel v6» y su revisión v7 (12/12/2026) y arquitectura/decisiones/registro/DEC-RES-032.json y DEC-RES-034.json del repositorio de código",
};
const USO_DEL_MODELO = "modelo de la lista (modelo-de-reservas.ts y modelo-de-habitaciones.ts)";
const USO_DE_LAS_VENTANAS = "ventanas de la pantalla";
const USO_DEL_SERVIDOR = "error del servidor";
const USO_DEL_MENU = "fila del menú";
const USO_DE_LAS_PESTANAS = "pestaña de Reservas";
const COMUNES = [
  "apps/web/ui/plantillas/reservas/modelo-de-reservas.ts",
  "apps/web/ui/plantillas/reservas/PestanasDeReservas.tsx",
  "apps/web/ui/plantillas/reservas/VentanaDeReservas.cliente.tsx",
  "apps/web/ui/plantillas/reservas/rutas-de-reservas.ts",
] as const;

export const FICHA_DE_TIPOS_DE_HABITACION = {
  archivos: [
    "apps/web/app/s/app/(operacion)/reservas/tipos-de-habitacion/page.tsx",
    "apps/web/ui/plantillas/reservas/PantallaDeTiposDeHabitacion.tsx",
    "apps/web/ui/plantillas/reservas/VentanasDeTipos.cliente.tsx",
    "apps/web/ui/plantillas/reservas/modelo-de-tipos-de-empresa.ts",
    ...COMUNES,
  ],
  rutas: ["/reservas/tipos-de-habitacion"],
  titulo: "reservas.tipos.titulo",
  acceso: "tipos_de_habitacion.ver",
  botones: [
    {
      id: "pestana-habitaciones",
      texto: "reservas.habitaciones.titulo",
      hace: { navega: "/reservas/habitaciones" },
      sinPermiso: "AUSENTE",
    },
    ...BOTONES_DE_TIPOS_DE_EMPRESA,
    {
      id: "agregar",
      texto: "reservas.tipos.agregar",
      hace: { envia: "tipos_de_habitacion.crear" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "editar",
      texto: "reservas.tipos.editar",
      hace: { envia: "tipos_de_habitacion.editar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "cambiar-capacidad",
      texto: "reservas.tipos.cambiar_capacidad",
      hace: { envia: "tipos_de_habitacion.editar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "desactivar",
      texto: "catalogo.accion.desactivar",
      hace: { envia: "tipos_de_habitacion.desactivar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "reactivar",
      texto: "salon.texto.admin_reactivar",
      hace: { envia: "tipos_de_habitacion.reactivar" },
      sinPermiso: "AUSENTE",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "reservas.tipos.titulo": {
      usos: ["título de la pantalla", USO_DEL_MENU, "enlace de «Habitaciones» sin tipos activos"],
      fuente: MAQUETA_APROBADA,
    },
    "reservas.habitaciones.titulo": { usos: [USO_DE_LAS_PESTANAS], fuente: MAQUETA_APROBADA },
    ...TEXTOS_DE_LA_FICHA_DE_TIPOS_DE_EMPRESA,
    "reservas.tipos.agregar": {
      usos: [USO_DEL_MODELO, "título del alta"],
      fuente: MAQUETA_APROBADA,
    },
    "reservas.tipos.editar": {
      usos: [USO_DEL_MODELO, "título de la edición"],
      fuente: MAQUETA_APROBADA,
    },
    "reservas.tipos.cambiar_capacidad": {
      usos: [USO_DEL_MODELO, "título del cambio de capacidad"],
      fuente: MAQUETA_APROBADA,
    },
    "reservas.tipos.encuadre": { usos: [USO_DE_LAS_VENTANAS], fuente: MAQUETA_APROBADA },
    "reservas.tipos.encuadre.hospedaje": {
      usos: [USO_DE_LAS_VENTANAS, USO_DEL_MODELO],
      fuente: MAQUETA_APROBADA,
    },
    "reservas.tipos.encuadre.locacion": {
      usos: [USO_DE_LAS_VENTANAS, USO_DEL_MODELO],
      fuente: MAQUETA_APROBADA,
    },
    "reservas.capacidad.titulo": { usos: [USO_DE_LAS_VENTANAS], fuente: MAQUETA_APROBADA },
    "reservas.capacidad.adultos": { usos: [USO_DE_LAS_VENTANAS], fuente: MAQUETA_APROBADA },
    "reservas.capacidad.menores": { usos: [USO_DE_LAS_VENTANAS], fuente: MAQUETA_APROBADA },
    "reservas.capacidad.plazas": { usos: [USO_DE_LAS_VENTANAS], fuente: MAQUETA_APROBADA },
    "reservas.capacidad.compartida": { usos: [USO_DE_LAS_VENTANAS], fuente: MAQUETA_APROBADA },
    "reservas.capacidad.extra": { usos: [USO_DE_LAS_VENTANAS], fuente: MAQUETA_APROBADA },
    "reservas.capacidad.cunas": { usos: [USO_DE_LAS_VENTANAS], fuente: MAQUETA_APROBADA },
    "reservas.capacidad.resumen.adultos": { usos: [USO_DEL_MODELO], fuente: MAQUETA_APROBADA },
    "reservas.capacidad.resumen.menores": { usos: [USO_DEL_MODELO], fuente: MAQUETA_APROBADA },
    "reservas.capacidad.resumen.menor": { usos: [USO_DEL_MODELO], fuente: MAQUETA_APROBADA },
    "reservas.capacidad.resumen.plazas": { usos: [USO_DEL_MODELO], fuente: MAQUETA_APROBADA },
    "reservas.capacidad.proxima": { usos: [USO_DEL_MODELO], fuente: MAQUETA_APROBADA },
    "reservas.tipos.habitaciones": { usos: [USO_DEL_MODELO], fuente: MAQUETA_APROBADA },
    "reservas.tipos.habitacion": { usos: [USO_DEL_MODELO], fuente: MAQUETA_APROBADA },
    "reservas.error.tipo_ya_existe": {
      usos: [`${USO_DEL_SERVIDOR} (nombre de tipo repetido)`],
      fuente: MAQUETA_APROBADA,
    },
    "reservas.error.capacidad": {
      usos: [`${USO_DEL_SERVIDOR} (capacidad que no cierra)`],
      fuente: MAQUETA_APROBADA,
    },
    "reservas.error.ya_cargado": {
      usos: [`${USO_DEL_SERVIDOR} (fecha ya cargada)`],
      fuente: MAQUETA_APROBADA,
    },
    "reservas.menu.area": {
      usos: ["grupo «Reservas» del menú (área Ventas)", "rótulo de las pestañas de Reservas"],
      fuente: MAQUETA_APROBADA,
    },
    "catalogo.dato.nombre": { usos: [USO_DE_LAS_VENTANAS], fuente: MAQUETA_APROBADA },
    "catalogo.precio.vigente_desde": { usos: [USO_DE_LAS_VENTANAS], fuente: MAQUETA_APROBADA },
    "catalogo.accion.guardar": { usos: [USO_DE_LAS_VENTANAS], fuente: MAQUETA_APROBADA },
    "catalogo.accion.cancelar": { usos: [USO_DE_LAS_VENTANAS], fuente: MAQUETA_APROBADA },
    "salon.texto.escritorio_cerrar": { usos: [USO_DE_LAS_VENTANAS], fuente: MAQUETA_APROBADA },
    "catalogo.accion.desactivar": { usos: [USO_DEL_MODELO], fuente: MAQUETA_APROBADA },
    "salon.texto.admin_reactivar": { usos: [USO_DEL_MODELO], fuente: MAQUETA_APROBADA },
    "catalogo.estado.desactivado": { usos: [USO_DEL_MODELO], fuente: MAQUETA_APROBADA },
    "reservas.capacidad.resumen.adulto": { usos: [USO_DEL_MODELO], fuente: SINGULAR },
    "reservas.capacidad.resumen.plaza": { usos: [USO_DEL_MODELO], fuente: SINGULAR },
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDePantalla;

export const FICHA_DE_HABITACIONES = {
  archivos: [
    "apps/web/ui/plantillas/reservas/modelo-de-habitaciones.ts",
    "apps/web/app/s/app/(operacion)/reservas/habitaciones/page.tsx",
    "apps/web/ui/plantillas/reservas/PantallaDeHabitaciones.tsx",
    "apps/web/ui/plantillas/reservas/VentanasDeHabitaciones.cliente.tsx",
    ...ARCHIVOS_DEL_BOTON_ARMADOS,
    ...COMUNES,
  ],
  rutas: ["/reservas/habitaciones"],
  titulo: "reservas.habitaciones.titulo",
  acceso: "habitaciones.ver",
  botones: [
    {
      id: "agregar",
      texto: "reservas.habitaciones.agregar",
      hace: { envia: "habitaciones.crear" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "pestana-tipos",
      texto: "reservas.tipos.titulo",
      hace: { navega: "/reservas/tipos-de-habitacion" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "ir-a-tipos",
      texto: "reservas.tipos.titulo",
      hace: { navega: "/reservas/tipos-de-habitacion" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "editar",
      texto: "reservas.habitaciones.editar",
      hace: { envia: "habitaciones.editar" },
      sinPermiso: "AUSENTE",
    },
    BOTON_ARMADOS_DE_LA_HABITACION,
    {
      id: "cambiar-tipo",
      texto: "reservas.habitaciones.cambiar_tipo",
      hace: { envia: "habitaciones.editar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "dar-de-baja",
      texto: "reservas.habitaciones.dar_de_baja",
      hace: { envia: "habitaciones.dar_de_baja" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "reactivar",
      texto: "salon.texto.admin_reactivar",
      hace: { envia: "habitaciones.reactivar" },
      sinPermiso: "AUSENTE",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    ...TEXTOS_DEL_BOTON_ARMADOS,
    "reservas.habitaciones.titulo": {
      usos: ["título de la pantalla", USO_DEL_MENU, USO_DE_LAS_PESTANAS],
      fuente: MAQUETA_APROBADA,
    },
    "reservas.habitaciones.agregar": {
      usos: [USO_DEL_MODELO, "título del alta"],
      fuente: MAQUETA_APROBADA,
    },
    "reservas.habitaciones.editar": {
      usos: [USO_DEL_MODELO, "título de la edición"],
      fuente: MAQUETA_APROBADA,
    },
    "reservas.habitaciones.cambiar_tipo": {
      usos: [USO_DEL_MODELO, "título del cambio de tipo"],
      fuente: MAQUETA_APROBADA,
    },
    "reservas.habitaciones.dar_de_baja": {
      usos: [USO_DEL_MODELO, USO_DE_LAS_VENTANAS],
      fuente: MAQUETA_APROBADA,
    },
    "reservas.habitaciones.desde_el_dia": { usos: [USO_DE_LAS_VENTANAS], fuente: MAQUETA_APROBADA },
    "reservas.habitaciones.dada_de_baja": { usos: [USO_DEL_MODELO], fuente: MAQUETA_APROBADA },
    "reservas.habitaciones.horas": { usos: [USO_DEL_MODELO], fuente: MAQUETA_APROBADA },
    "reservas.habitaciones.hora_entrada": { usos: [USO_DE_LAS_VENTANAS], fuente: MAQUETA_APROBADA },
    "reservas.habitaciones.hora_salida": { usos: [USO_DE_LAS_VENTANAS], fuente: MAQUETA_APROBADA },
    "reservas.habitaciones.proximo_tipo": { usos: [USO_DEL_MODELO], fuente: MAQUETA_APROBADA },
    "reservas.habitaciones.baja_programada": { usos: [USO_DEL_MODELO], fuente: MAQUETA_APROBADA },
    "reservas.error.habitacion_ya_existe": {
      usos: [`${USO_DEL_SERVIDOR} (nombre de habitación repetido)`],
      fuente: MAQUETA_APROBADA,
    },
    "reservas.error.ya_cargado": {
      usos: [`${USO_DEL_SERVIDOR} (fecha ya cargada)`],
      fuente: MAQUETA_APROBADA,
    },
    "reservas.tipos.titulo": {
      usos: ["enlace a «Tipos de habitación» sin tipos activos", USO_DE_LAS_PESTANAS],
      fuente: MAQUETA_APROBADA,
    },
    "reservas.menu.area": {
      usos: ["grupo «Reservas» del menú (área Ventas)", "rótulo de las pestañas de Reservas"],
      fuente: MAQUETA_APROBADA,
    },
    "caja.campo.tipo": { usos: [USO_DE_LAS_VENTANAS], fuente: MAQUETA_APROBADA },
    "catalogo.dato.nombre": { usos: [USO_DE_LAS_VENTANAS], fuente: MAQUETA_APROBADA },
    "catalogo.precio.vigente_desde": { usos: [USO_DE_LAS_VENTANAS], fuente: MAQUETA_APROBADA },
    "catalogo.accion.guardar": { usos: [USO_DE_LAS_VENTANAS], fuente: MAQUETA_APROBADA },
    "catalogo.accion.cancelar": { usos: [USO_DE_LAS_VENTANAS], fuente: MAQUETA_APROBADA },
    "salon.texto.escritorio_cerrar": { usos: [USO_DE_LAS_VENTANAS], fuente: MAQUETA_APROBADA },
    "salon.texto.admin_reactivar": {
      usos: [USO_DEL_MODELO, USO_DE_LAS_VENTANAS],
      fuente: MAQUETA_APROBADA,
    },
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDePantalla;

export const FICHA_DE_BLOQUEOS = {
  archivos: [
    "apps/web/app/s/app/(operacion)/reservas/bloqueos/page.tsx",
    "apps/web/ui/plantillas/reservas/PantallaDeBloqueos.tsx",
    "apps/web/ui/plantillas/reservas/VentanasDeBloqueos.cliente.tsx",
    "apps/web/ui/plantillas/reservas/FiltroDeLevantados.cliente.tsx",
    "apps/web/ui/plantillas/reservas/modelo-de-bloqueos.ts",
    ...COMUNES,
  ],
  rutas: ["/reservas/bloqueos"],
  titulo: "reservas.bloqueos.titulo",
  acceso: "bloqueos.ver",
  botones: [
    {
      id: "bloquear",
      texto: "reservas.bloqueos.bloquear",
      hace: { envia: "bloqueos.crear" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "levantar",
      texto: "reservas.bloqueos.levantar",
      hace: { envia: "bloqueos.levantar" },
      sinPermiso: "AUSENTE",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "reservas.bloqueos.titulo": {
      usos: ["título de la pantalla", USO_DEL_MENU],
      fuente: MAQUETA_DE_BLOQUEOS,
    },
    "reservas.bloqueos.bloquear": {
      usos: [USO_DEL_MODELO, "título de la ventana de alta"],
      fuente: MAQUETA_DE_BLOQUEOS,
    },
    "reservas.bloqueos.levantar": {
      usos: [USO_DEL_MODELO, "título y botón de la ventana de levantar"],
      fuente: MAQUETA_DE_BLOQUEOS,
    },
    "reservas.bloqueos.ver_levantados": {
      usos: [USO_DEL_MODELO, "botón que muestra u oculta los levantados"],
      fuente: MAQUETA_DE_BLOQUEOS,
    },
    "reservas.bloqueos.habitacion": {
      usos: [USO_DE_LAS_VENTANAS],
      fuente: MAQUETA_DE_BLOQUEOS,
    },
    "reservas.bloqueos.fechas": { usos: [USO_DEL_MODELO], fuente: MAQUETA_DE_BLOQUEOS },
    "reservas.bloqueos.fechas_una": { usos: [USO_DEL_MODELO], fuente: MAQUETA_DE_BLOQUEOS },
    "reservas.bloqueos.levantado_desde": { usos: [USO_DEL_MODELO], fuente: MAQUETA_DE_BLOQUEOS },
    "reservas.bloqueos.vacio": { usos: [USO_DEL_MODELO], fuente: MAQUETA_DE_BLOQUEOS },
    "reservas.bloqueos.noches": {
      usos: ["línea de las noches de la ventana de alta"],
      fuente: MAQUETA_DE_BLOQUEOS,
    },
    "reservas.bloqueos.noche": {
      usos: ["línea de las noches de la ventana de alta (una noche)"],
      fuente: MAQUETA_DE_BLOQUEOS,
    },
    "reservas.bloqueos.en_curso": { usos: [USO_DEL_MODELO], fuente: MAQUETA_DE_BLOQUEOS },
    "reservas.error.habitacion_ocupada": {
      usos: [`${USO_DEL_SERVIDOR} (habitación ocupada esas noches)`],
      fuente: MAQUETA_DE_BLOQUEOS,
    },
    "reservas.bloqueos.afectadas": {
      usos: ["aviso de la ventana de alta con varias reservas"],
      fuente: DELEGADO_BLOQUEO_CON_RESERVAS,
    },
    "reservas.bloqueos.afectada": {
      usos: ["aviso de la ventana de alta con una reserva"],
      fuente: DELEGADO_BLOQUEO_CON_RESERVAS,
    },
    "reservas.bloqueos.bloquear_igual": {
      usos: ["botón de la ventana de alta con reservas"],
      fuente: DELEGADO_BLOQUEO_CON_RESERVAS,
    },
    "reservas.bloqueos.para_resolver": {
      usos: [USO_DEL_MODELO],
      fuente: DELEGADO_BLOQUEO_CON_RESERVAS,
    },
    "reservas.reserva.ver_reserva": { usos: [USO_DEL_MODELO], fuente: MAQUETA_DE_BLOQUEOS },
    "reservas.bloqueos.cambiar_habitacion": {
      usos: [USO_DEL_MODELO],
      fuente: DELEGADO_BLOQUEO_CON_RESERVAS,
    },
    "reservas.bloqueos.sin_libres": {
      usos: [USO_DEL_MODELO],
      fuente: DELEGADO_BLOQUEO_CON_RESERVAS,
    },
    "reservas.error.bloqueo_reservas_cambiaron": {
      usos: [`${USO_DEL_SERVIDOR} (entró una reserva mientras la ventana estaba abierta)`],
      fuente: DELEGADO_BLOQUEO_CON_RESERVAS,
    },
    "fiscal.pantalla.listado_rotulo_desde": {
      usos: [USO_DE_LAS_VENTANAS],
      fuente: MAQUETA_DE_BLOQUEOS,
    },
    "fiscal.pantalla.listado_rotulo_hasta": {
      usos: [USO_DE_LAS_VENTANAS],
      fuente: MAQUETA_DE_BLOQUEOS,
    },
    "stock.accion.motivo": { usos: [USO_DE_LAS_VENTANAS], fuente: MAQUETA_DE_BLOQUEOS },
    "catalogo.accion.guardar": { usos: [USO_DE_LAS_VENTANAS], fuente: MAQUETA_DE_BLOQUEOS },
    "catalogo.accion.cancelar": { usos: [USO_DE_LAS_VENTANAS], fuente: MAQUETA_DE_BLOQUEOS },
    "salon.texto.escritorio_cerrar": { usos: [USO_DE_LAS_VENTANAS], fuente: MAQUETA_DE_BLOQUEOS },
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDePantalla;
