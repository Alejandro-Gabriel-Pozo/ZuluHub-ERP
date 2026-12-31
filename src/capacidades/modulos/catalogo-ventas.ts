/**
 * Ventas (E4; `e0-cimientos-especificacion.md` §3.1.2, tabla de `e4-venta-rapida-especificacion.md` §3.14). Nace
 * `en_desarrollo`. Las tres `ventas.configurar_*` de `ventas.md:610-611` quedan fuera hasta que haya stock
 * (PP-5, decisión 132). Anular línea, anular cuenta y corregir ticket son de los tres roles con todo auditado
 * (decisión 155). `tickets.cobrar` es la única acción para cobrar un ticket. `usaSiExiste` sin reservas ni
 * clientes porque no existen (cruce X3, SUPUESTO (DEC-0058) S-1).
 */
export const MODULO_DE_VENTAS = {
  estado: "disponible",
  obligatorio: false,
  requiere: ["administracion", "catalogo", "caja"],
  usaSiExiste: ["facturacion", "stock"],
  datosRequeridos: [],
  implementadoPor: ["modulos/ventas"],
  acciones: {
    "ventas.ver": { capacidad: null, efecto: "LECTURA" },
    // Encender o apagar las opciones de ventas que decide el negocio (DEC-FIS-156).
    "ventas.configurar": { capacidad: null, efecto: "CREA_AMPLIA" },
    // El informe de anulaciones (totales por persona): permiso aparte de `ventas.ver` (dueño, 25/12/2026).
    "informe_de_anulaciones.ver": { capacidad: null, efecto: "LECTURA" },
    // Cortesías (vender algo a $ 0): darlas y ver su reporte, cada cosa con su permiso (DEC-VEN-182 y 192).
    "cortesias.dar": { capacidad: null, efecto: "CREA_AMPLIA" },
    "informe_de_cortesias.ver": { capacidad: null, efecto: "LECTURA" },
    "cuentas.abrir": { capacidad: null, efecto: "CREA_AMPLIA" },
    "cuentas.agregar_linea": { capacidad: null, efecto: "CREA_AMPLIA" },
    "cuentas.cerrar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
    "cuentas.anular_linea": { capacidad: null, efecto: "COMPLETA_CIERRA" },
    "cuentas.anular": { capacidad: null, efecto: "COMPLETA_CIERRA" },
    // Con la cuenta ya mostrada, sacar algo pide este permiso además (DEC-CAJ-182).
    "cuentas.anular_mostrada": { capacidad: null, efecto: "COMPLETA_CIERRA" },
    "tickets.cobrar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
    "tickets.corregir": { capacidad: null, efecto: "COMPLETA_CIERRA" },
    // El servicio de la sucursal (0119; dueño 30/11/2026): abrirlo y cerrarlo lo hacen los tres roles, y los tres lo ven (SUPUESTO (DEC-VEN-009): el nombre de las acciones y que vivan en ventas).
    "servicio.ver": { capacidad: null, efecto: "LECTURA" },
    "servicio.abrir": { capacidad: null, efecto: "CREA_AMPLIA" },
    "servicio.cerrar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
  },
} as const;
