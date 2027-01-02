import { MODULO_DE_RESERVAS } from "./catalogo-reservas";
import { MODULO_DE_CONSULTAS_DE_ALOJAMIENTO } from "./catalogo-consultas_de_alojamiento";

/**
 * Turnos (dueño, 01/01/2027: una barbería activa Turnos sin ver nada de hotel). Módulo aparte, cerrado por defecto y no obligatorio; nace `en_desarrollo` (el guard rechaza todo). No requiere
 * `reservas` ni `clientes`: el turno guarda nombre y teléfono. El código vive en `modulos/reservas` (comparte el recurso). Quién tiene cada permiso: `permisos-de-turnos.ts`.
 */
export const MODULO_DE_TURNOS = {
  estado: "en_desarrollo",
  obligatorio: false,
  requiere: ["administracion"],
  usaSiExiste: [],
  datosRequeridos: [],
  implementadoPor: ["modulos/reservas"],
  acciones: {
    "agenda.ver_todas": { capacidad: null, efecto: "LECTURA" },
    "turnos.configurar": { capacidad: null, efecto: "CREA_AMPLIA" },
    "turnos.crear": { capacidad: null, efecto: "CREA_AMPLIA" },
    "turnos.cancelar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
  },
} as const;

/** Los módulos del código de `modulos/reservas`, juntos: así el catálogo central no crece (su tope solo baja). */
export const MODULOS_DE_RESERVAS_Y_TURNOS = {
  reservas: MODULO_DE_RESERVAS,
  turnos: MODULO_DE_TURNOS,
  consultas_de_alojamiento: MODULO_DE_CONSULTAS_DE_ALOJAMIENTO,
} as const;
