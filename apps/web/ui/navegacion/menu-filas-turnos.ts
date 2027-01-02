import { RUTA_DE_PROFESIONALES } from "../plantillas/turnos/rutas-de-turnos";

/** Las filas del grupo Turnos del área Ventas. El módulo está en desarrollo: no se muestran a ninguna empresa. */
export const FILAS_DE_TURNOS = [
  {
    tipo: "pantalla",
    clave: "profesionales",
    area: "ventas",
    grupo: "turnos",
    modulo: "turnos",
    accion: "turnos.configurar",
    perilla: null,
    href: RUTA_DE_PROFESIONALES,
    etiqueta: "turnos.profesionales.titulo",
    departamento: null,
  },
] as const;
