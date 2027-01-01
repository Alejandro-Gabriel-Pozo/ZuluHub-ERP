import type { FichaDePantalla } from "./tipos-de-ficha-de-reservas";

/**
 * LA FICHA DE «CALENDARIO» (Reservas; maqueta v8 del dueño, 12/12/2026; DEC-RES-041; DDD:174: toda pantalla nueva nace con ficha). Mismo formato que las de `ficha-de-reservas.ts` y `ficha-de-armados.ts`.
 * La comprueba `test/web/ficha-de-reservas.test.ts` contra el catálogo de textos, el de módulos y la tabla del menú. No crea acciones ni permisos: solo lee, y sus botones son enlaces. Recortes
 * aceptados (R1 a R5): sin tarifa por día, sin «Opciones abiertas», la ventana de una reserva solo muestra datos y «Nueva reserva» se ofrece desde que existe Cargar reserva (DEC-RES-044); el texto de cada estado
 * que no se dibuja (cancelada, no se presentó) no se declara. Previene: un botón o un texto que nadie aprobó, y una ruta o una fila de menú que se mueve sin que la ficha lo note.
 */

const MAQUETA_V8 = {
  decidio:
    "el dueño, 12/12/2026: la maqueta v8 «Calendario de habitaciones» de Reservas y sus textos, con los recortes R1 a R5 (DEC-RES-041)",
  donde:
    "Pedernal-docs: maqueta «Calendario de habitaciones v8» (12/12/2026, artifact YC8t9Nnvc1spQSR1Yfs3e4) y arquitectura/decisiones/registro/DEC-RES-041.json del repositorio de código",
} as const;
const USO_DEL_MODELO = "modelo del calendario (modelo-del-calendario.ts)";
const USO_DE_LA_PANTALLA = "pantalla del calendario (CalendarioDeHabitaciones.cliente.tsx)";
const USO_DE_LAS_VENTANAS = "ventanas del calendario (VentanasDelCalendario.tsx)";
const USO_DEL_MENU = "fila del menú";
const de = (...usos: string[]) => ({ usos, fuente: MAQUETA_V8 }) as const;

// Redacción SUPUESTO, pendiente del OK del dueño (DEC-RES-177).
const deLosBloqueosConHora = (...usos: string[]) =>
  ({
    usos,
    fuente: {
      decidio:
        "por delegación del dueño (fila 173 de decisiones-del-dueno-2026-11.md), 31/12/2026: la marca de los bloqueos con hora o sin fin (DEC-RES-175); la redacción es SUPUESTO (DEC-RES-177)",
      donde:
        "Pedernal-docs: decisiones-del-dueno-2026-11.md (fila 173) y arquitectura/decisiones/registro/DEC-RES-177.json del repositorio de código",
    },
  }) as const;

export const FICHA_DE_CALENDARIO = {
  archivos: [
    "apps/web/app/s/app/(operacion)/reservas/calendario/page.tsx",
    "apps/web/ui/plantillas/reservas/PantallaDelCalendario.tsx",
    "apps/web/ui/plantillas/reservas/CalendarioDeHabitaciones.cliente.tsx",
    "apps/web/ui/plantillas/reservas/VentanasDelCalendario.tsx",
    "apps/web/ui/plantillas/reservas/modelo-del-calendario.ts",
    "apps/web/ui/plantillas/reservas/vista-del-calendario.ts",
    "apps/web/ui/plantillas/reservas/fechas-del-calendario.ts",
    "apps/web/ui/plantillas/reservas/bloqueos-del-calendario.ts",
    "apps/web/ui/plantillas/reservas/cuando-bloquea.ts",
    "apps/web/ui/plantillas/reservas/rutas-de-reservas.ts",
  ],
  rutas: ["/reservas/calendario"],
  titulo: "reservas.calendario.titulo",
  acceso: "habitaciones.ver",
  botones: [
    {
      id: "semana-anterior",
      texto: "reservas.calendario.semana_anterior",
      hace: { navega: "/reservas/calendario" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "semana-siguiente",
      texto: "reservas.calendario.semana_siguiente",
      hace: { navega: "/reservas/calendario" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "mes-anterior",
      texto: "reservas.calendario.mes_anterior",
      hace: { navega: "/reservas/calendario" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "mes-siguiente",
      texto: "reservas.calendario.mes_siguiente",
      hace: { navega: "/reservas/calendario" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "hoy",
      texto: "fiscal.pantalla.listado_periodo_hoy",
      hace: { navega: "/reservas/calendario" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "semana",
      texto: "reservas.calendario.semana",
      hace: { navega: "/reservas/calendario" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "mes",
      texto: "reservas.calendario.mes",
      hace: { navega: "/reservas/calendario" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "bloquear",
      texto: "reservas.calendario.bloquear",
      hace: { navega: "/reservas/bloqueos" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "nueva_reserva",
      texto: "reservas.calendario.nueva_reserva",
      hace: { navega: "/reservas/cargar-reserva" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "ver_reserva",
      texto: "reservas.reserva.ver_reserva",
      hace: { navega: "/reservas/reserva" },
      sinPermiso: "AUSENTE",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "reservas.calendario.titulo": de("título de la pantalla", USO_DEL_MENU, "nombre de la grilla"),
    "reservas.calendario.habitacion": de(
      "cabecera de la columna de habitaciones",
      USO_DE_LAS_VENTANAS,
    ),
    "reservas.calendario.buscar": de("etiqueta del campo de búsqueda"),
    "reservas.calendario.semana_anterior": de("enlace de la barra de navegación"),
    "reservas.calendario.semana_siguiente": de("enlace de la barra de navegación"),
    "reservas.calendario.mes_anterior": de("enlace de la barra de navegación"),
    "reservas.calendario.mes_siguiente": de("enlace de la barra de navegación"),
    "reservas.calendario.semana": de("enlace de la vista"),
    "reservas.calendario.mes": de("enlace de la vista"),
    "reservas.calendario.bloquear": de("enlace a la pantalla «Bloqueos»"),
    "reservas.calendario.nueva_reserva": de("enlace a la pantalla «Cargar reserva»"),
    // «Ver reserva» (DEC-RES-046): lo agregó la pantalla «Reserva» y su fuente es la de esa maqueta.
    "reservas.reserva.ver_reserva": {
      usos: ["enlace de la ventana de una reserva (VentanasDelCalendario.tsx)"],
      fuente: {
        decidio:
          "el dueño, 13/12/2026: la maqueta «Reserva» v1 de Reservas y sus textos (DEC-RES-046)",
        donde:
          "Pedernal-docs: maqueta «Reserva v1» (13/12/2026, artifact BsLjgELmycG9VnkWYrcLXc) y arquitectura/decisiones/registro/DEC-RES-046.json del repositorio de código",
      },
    },
    "reservas.calendario.ocupacion_de_hoy": de(USO_DEL_MODELO, "cuadro de arriba"),
    "reservas.calendario.llegadas_hoy": de(USO_DEL_MODELO, "cuadro de arriba"),
    "reservas.calendario.salidas_hoy": de(USO_DEL_MODELO, "cuadro de arriba"),
    "reservas.calendario.en_la_casa": de(
      USO_DEL_MODELO,
      "cuadro de arriba",
      "estado de una reserva",
    ),
    "reservas.calendario.noche": de(USO_DEL_MODELO, "segunda línea de la barra"),
    "reservas.calendario.noches": de(USO_DEL_MODELO, "segunda línea de la barra"),
    "reservas.calendario.estado_a_llegar": de(USO_DEL_MODELO, "estado de una reserva"),
    "reservas.calendario.finalizada": de(USO_DEL_MODELO, "estado de una reserva"),
    "reservas.calendario.bloqueo": de(USO_DEL_MODELO, "barra y título de la ventana de un bloqueo"),
    "reservas.calendario.grupo": de(USO_DEL_MODELO, "marca de una reserva con varias habitaciones"),
    "reservas.calendario.hasta_hora": deLosBloqueosConHora(
      "segunda línea de la barra de un bloqueo",
    ),
    "reservas.calendario.sin_fin": deLosBloqueosConHora("barra y ventana de un bloqueo sin fin"),
    "reservas.calendario.referencias": de("nombre de la leyenda"),
    "reservas.calendario.resumen_del_dia": de(USO_DEL_MODELO, "título de la ventana del día"),
    "reservas.calendario.todo_el_hotel": de(USO_DEL_MODELO, "total de la ventana del día"),
    "reservas.calendario.no_habilitadas": de(USO_DEL_MODELO, "cifra de la ventana del día"),
    "reservas.calendario.reservadas": de(USO_DEL_MODELO, "cifra de la ventana del día"),
    "reservas.calendario.vacio": de(USO_DEL_MODELO, "estado sin habitaciones"),
    // Los de otras pantallas que la maqueta repite y se reusan de su clave.
    "reservas.habitaciones.titulo": de(USO_DEL_MODELO, "cifra de la ventana del día"),
    "reservas.tipos.habitacion": de(USO_DEL_MODELO, "subtítulo de la franja del tipo"),
    "reservas.tipos.habitaciones": de(USO_DEL_MODELO, "subtítulo de la franja del tipo"),
    "reservas.bloqueos.titulo": de(USO_DEL_MODELO, "enlace de la ventana de un bloqueo"),
    "fiscal.pantalla.listado_periodo_hoy": de("enlace «Hoy» de la barra de navegación"),
    "fiscal.pantalla.rotulo_fecha": de("etiqueta del campo para saltar a una fecha"),
    "salon.texto.estado_libres": de(
      USO_DEL_MODELO,
      "cifra de la ventana del día",
      "libres de cada día",
    ),
    "salon.texto.escritorio_cerrar": de(USO_DE_LAS_VENTANAS, USO_DE_LA_PANTALLA),
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDePantalla;
