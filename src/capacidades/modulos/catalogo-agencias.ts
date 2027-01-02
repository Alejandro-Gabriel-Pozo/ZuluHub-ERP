import { MODULO_DE_ABONOS } from "./catalogo-abonos";

/**
 * `agencias`: las agencias EXTERNAS que le mandan pasajeros al hotel y su comisión (extra aparte, DEC-RES-221). Nace `en_desarrollo`, sin plan y sin pantalla (todo nace cerrado): ninguna empresa lo puede usar y no hay nada visible.
 * La agencia es un cliente del directorio; por eso requiere `clientes`. Sin este módulo, Reservas no cambia en nada. Quién tiene cada permiso: `permisos-de-agencias.ts`.
 */
export const MODULO_DE_AGENCIAS = {
  estado: "en_desarrollo",
  obligatorio: false,
  requiere: ["administracion", "clientes"],
  usaSiExiste: [],
  datosRequeridos: [],
  implementadoPor: ["modulos/agencias"],
  acciones: {
    "agencias.ver": { capacidad: null, efecto: "LECTURA" },
    "agencias.gestionar": { capacidad: null, efecto: "CREA_AMPLIA" },
    "agencias.asignar": { capacidad: null, efecto: "CREA_AMPLIA" },
    "agencias.liquidar": { capacidad: null, efecto: "CREA_AMPLIA" },
    "agencias.anular_liquidacion": { capacidad: null, efecto: "COMPLETA_CIERRA" },
  },
} as const;

/** Abonos y Agencias, juntos: así el catálogo central no crece (su tope solo baja). */
export const MODULOS_DE_ABONOS_Y_AGENCIAS = {
  abonos: MODULO_DE_ABONOS,
  agencias: MODULO_DE_AGENCIAS,
} as const;
