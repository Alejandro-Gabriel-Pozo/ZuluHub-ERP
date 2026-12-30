import {
  RUTA_DE_ARMADOS,
  RUTA_DE_BLOQUEOS,
  RUTA_DE_CALENDARIO,
  RUTA_DE_CAMAS,
  RUTA_DE_CORTESIAS,
  RUTA_DE_LA_POLITICA_DE_CANCELACION,
  RUTA_DE_SIN_PRECIO,
  RUTA_DE_TARIFAS,
  RUTA_DE_CARGAR_RESERVA,
  RUTA_DE_HABITACIONES,
  RUTA_DE_TIPOS_DE_HABITACION,
} from "../plantillas/reservas/rutas-de-reservas";

/**
 * Las filas del grupo Reservas del área Ventas del menú. Son parte de `FILAS_DE_VENTAS` (que las compone en su lugar): sumar una pantalla de Reservas es sumar UNA fila acá. Los tipos y las reglas viven en `menu.ts`. Previene: que
 * las filas de Ventas pasen el tope de largo de archivo (deuda `archivo-grande`).
 */
export const FILAS_DE_RESERVAS = [
  // «Calendario» (maqueta v8 del dueño, 12/12/2026; DEC-RES-041): el calendario de habitaciones, primero del grupo Reservas del área Ventas. Lo que lee es la disponibilidad, así que su acción es la de ver
  // habitaciones; cada parte (estadías, bloqueos) vuelve a exigir la suya.
  {
    tipo: "pantalla",
    clave: "calendario",
    area: "ventas",
    grupo: "reservas",
    modulo: "reservas",
    accion: "habitaciones.ver",
    perilla: null,
    href: RUTA_DE_CALENDARIO,
    etiqueta: "reservas.calendario.titulo",
    departamento: null,
  },
  // «Cargar reserva» (maqueta v1, DEC-RES-043): carga una reserva con varias habitaciones. Su acción es la del caso de uso (`estadias.crear`; DEC-RES-039: sin permiso nuevo); las lecturas que arman el
  // formulario (habitaciones, tipos, armados) vuelven a exigir las suyas.
  {
    tipo: "pantalla",
    clave: "cargar-reserva",
    area: "ventas",
    grupo: "reservas",
    modulo: "reservas",
    accion: "estadias.crear",
    perilla: null,
    href: RUTA_DE_CARGAR_RESERVA,
    etiqueta: "reservas.cargar_reserva.titulo",
    departamento: null,
  },
  // «Habitaciones» y «Tipos de habitación» (PR-RES-1; maqueta aprobada por el dueño el 11/12/2026, DEC-RES-030): grupo Reservas del área Ventas. Módulo `reservas` (hoy en desarrollo: no se
  // muestran) y la acción de lectura de cada lista; sin perilla.
  {
    tipo: "pantalla",
    clave: "habitaciones",
    area: "ventas",
    grupo: "reservas",
    modulo: "reservas",
    accion: "habitaciones.ver",
    perilla: null,
    href: RUTA_DE_HABITACIONES,
    etiqueta: "reservas.habitaciones.titulo",
    departamento: null,
  },
  {
    tipo: "pantalla",
    clave: "tipos-de-habitacion",
    area: "ventas",
    grupo: "reservas",
    modulo: "reservas",
    accion: "tipos_de_habitacion.ver",
    perilla: null,
    href: RUTA_DE_TIPOS_DE_HABITACION,
    etiqueta: "reservas.tipos.titulo",
    departamento: null,
  },
  // «Bloqueos» (maqueta v6/v7 del dueño, 12/12/2026; DEC-RES-032): misma área y grupo que las otras dos; la acción de lectura de su lista.
  {
    tipo: "pantalla",
    clave: "bloqueos",
    area: "ventas",
    grupo: "reservas",
    modulo: "reservas",
    accion: "bloqueos.ver",
    perilla: null,
    href: RUTA_DE_BLOQUEOS,
    etiqueta: "reservas.bloqueos.titulo",
    departamento: null,
  },
  // «Armados» y «Camas» (maqueta v3 del dueño, 12/12/2026; DEC-RES-040): misma área y grupo; la acción de lectura de su lista.
  {
    tipo: "pantalla",
    clave: "armados",
    area: "ventas",
    grupo: "reservas",
    modulo: "reservas",
    accion: "armados.ver",
    perilla: null,
    href: RUTA_DE_ARMADOS,
    etiqueta: "reservas.armados.titulo",
    departamento: null,
  },
  {
    tipo: "pantalla",
    clave: "camas",
    area: "ventas",
    grupo: "reservas",
    modulo: "reservas",
    accion: "camas.ver",
    perilla: null,
    href: RUTA_DE_CAMAS,
    etiqueta: "reservas.camas.titulo",
    departamento: null,
  },
  // «Tarifas» (maqueta aprobada por el dueño, DEC-RES-077): misma área y grupo; la acción de lectura de la lista.
  {
    tipo: "pantalla",
    clave: "tarifas",
    area: "ventas",
    grupo: "reservas",
    modulo: "reservas",
    accion: "tarifas.ver",
    perilla: null,
    href: RUTA_DE_TARIFAS,
    etiqueta: "reservas.tarifas.titulo",
    departamento: null,
  },
  // «Sin precio»: las reservas a las que les falta precio (DEC-RES-094); las ve quien puede pactar.
  {
    tipo: "pantalla",
    clave: "sin-precio",
    area: "ventas",
    grupo: "reservas",
    modulo: "reservas",
    accion: "estadias.pactar_precio",
    perilla: null,
    href: RUTA_DE_SIN_PRECIO,
    etiqueta: "catalogo.precio.sin_precio",
    departamento: null,
  },
  // «Cortesías»: el reporte de noches sin cargo (DEC-RES-058 y 065); lo ve quien puede darlas.
  {
    tipo: "pantalla",
    clave: "cortesias",
    area: "ventas",
    grupo: "reservas",
    modulo: "reservas",
    accion: "estadias.dar_cortesia",
    perilla: null,
    href: RUTA_DE_CORTESIAS,
    etiqueta: "cierre.control.cortesias",
    departamento: null,
  },
  // «Política de cancelación» (DEC-RES-130; acta A-104 punto 2): de fábrica la carga gerencia o administración.
  {
    tipo: "pantalla",
    clave: "politica-de-cancelacion",
    area: "ventas",
    grupo: "reservas",
    modulo: "reservas",
    accion: "estadias.configurar_cancelacion",
    perilla: null,
    href: RUTA_DE_LA_POLITICA_DE_CANCELACION,
    etiqueta: "reservas.politica.titulo",
    departamento: null,
  },
] as const;
