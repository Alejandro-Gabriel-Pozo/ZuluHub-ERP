/**
 * Los textos del módulo `venta_sin_emision` («Comprobantes de venta cargados»; prefijo `ventas_cargadas.`). Nace con los tres que necesita la frontera del servidor de CVC-3a-1: el genérico y los dos avisos que
 * la maqueta aprobada (v14) redacta para los puntos de venta externos y los conceptos. Cada pantalla de CVC-3 suma acá los suyos, cada uno con su fuente verificable (DEC-CVC-012: la maqueta v14 y su inventario; los tres de CVC-3a-1, DEC-CVC-027).
 */
export const TEXTOS_DE_VENTA_SIN_EMISION = {
  // El genérico aprobado por el dueño el 30/10/2026 («Interfaz sobria»: mensaje genérico antes que uno por acción; `CLAUDE.md`): el mismo texto ya aprobado de `caja.error.accion_no_permitida`. Todo lo que
  // el dominio rechaza y la maqueta no redacta sale con este.
  "ventas_cargadas.error.accion_no_permitida": { porDefecto: "Esta acción no está permitida" },
  // F8, lado de CVC: el número del punto externo ya es el de un punto del sistema ACTIVO de la empresa (DEC-CVC-012, brief F8; control «emitido o externo, nunca los dos», DEC-CVC-014).
  "ventas_cargadas.error.punto_del_sistema": {
    porDefecto: "Ese número ya es un punto de venta del sistema de tu empresa; usá otro.",
  },
  // Alta de un concepto con un nombre que la empresa ya tiene (maqueta v14, fila 33 del inventario; DEC-CVC-012).
  "ventas_cargadas.error.concepto_ya_existe": {
    porDefecto: "Ya existe un concepto con ese nombre.",
  },
} as const;
