/**
 * «Comprobantes de venta cargados» (módulo técnico `venta_sin_emision`, CVC-2a; brief `PR-CVC-comprobantes-de-venta-cargados-DISENO.md` §1b y §6, DEC-CVC-012): el registro de las
 * facturas y las notas que la empresa hizo afuera, para tener la documentación de la caja y alimentar el libro. No emite ni llama a ARCA (por eso NO exige `facturacion`). Lo activa la plataforma por empresa. Nació `en_desarrollo` (todo nace cerrado: el guard rechazaba todo con `MODULO_EN_DESARROLLO`) y se abrió como `disponible` el 09/12/2026 por el dueño (DEC-CVC-043); ninguna empresa
 * lo tiene activo hasta que lo active desde la consola: «disponible» NO lo enciende, y sin eso el guard sigue rechazando con `MODULO_NO_ACTIVO`. Se vuelve a cerrar cambiando `estado` a `en_desarrollo`, sin migración.
 * `requiere`: `administracion` (sucursales) y `clientes` (el receptor es una parte, `cliente_id`). Efectos: mirar y exportar son `LECTURA`; cargar, completar, vincular, corregir, importar
 * y administrar crean o amplían; anular cierra lo ya registrado. Los diez permisos son los de la tabla del brief §6 (quién tiene cada uno: `permisos-de-venta_sin_emision.ts`).
 */
export const MODULO_DE_VENTA_SIN_EMISION = {
  estado: "disponible",
  obligatorio: false,
  requiere: ["administracion", "clientes"],
  usaSiExiste: [],
  datosRequeridos: [],
  implementadoPor: ["modulos/venta_sin_emision"],
  acciones: {
    "ventas_cargadas.ver": { capacidad: null, efecto: "LECTURA" },
    "ventas_cargadas.cargar": { capacidad: null, efecto: "CREA_AMPLIA" },
    "ventas_cargadas.completar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
    "ventas_cargadas.vincular_cobros": { capacidad: null, efecto: "CREA_AMPLIA" },
    "ventas_cargadas.corregir": { capacidad: null, efecto: "CREA_AMPLIA" },
    "ventas_cargadas.anular": { capacidad: null, efecto: "COMPLETA_CIERRA" },
    "ventas_cargadas.importar": { capacidad: null, efecto: "CREA_AMPLIA" },
    "ventas_cargadas.exportar": { capacidad: null, efecto: "LECTURA" },
    "ventas_cargadas.administrar_conceptos": { capacidad: null, efecto: "CREA_AMPLIA" },
    "ventas_cargadas.administrar_puntos_de_venta": { capacidad: null, efecto: "CREA_AMPLIA" },
  },
} as const;
