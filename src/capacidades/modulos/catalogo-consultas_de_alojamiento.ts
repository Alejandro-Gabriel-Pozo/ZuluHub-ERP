/**
 * `consultas_de_alojamiento`: quién preguntó por lugar y en qué quedó (DEC-RES-223). Nace `en_desarrollo` (todo nace cerrado): el guard rechaza sus acciones y no hay pantalla ni entrada de menú; se abre cuando se
 * pueda reservar desde la consulta. Quién tiene cada permiso: `permisos-de-consultas_de_alojamiento.ts`.
 */
export const MODULO_DE_CONSULTAS_DE_ALOJAMIENTO = {
  estado: "en_desarrollo",
  obligatorio: false,
  requiere: ["administracion", "reservas"],
  usaSiExiste: [],
  datosRequeridos: [],
  implementadoPor: ["modulos/reservas"],
  acciones: {
    "consultas.ver": { capacidad: null, efecto: "LECTURA" },
    "consultas.atender": { capacidad: null, efecto: "CREA_AMPLIA" },
  },
} as const;
