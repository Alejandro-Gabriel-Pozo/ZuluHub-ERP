/**
 * `abonos`: la cuota mensual de un cliente (gimnasio, club; pieza 6 de Turnos, DEC-RES-193). Nace `en_desarrollo`, sin plan y sin pantalla (todo nace cerrado): ninguna empresa lo puede usar y no
 * hay nada visible.
 */
export const MODULO_DE_ABONOS = {
  estado: "en_desarrollo",
  obligatorio: false,
  requiere: ["clientes", "catalogo"],
  usaSiExiste: ["caja", "ventas"],
  datosRequeridos: [],
  implementadoPor: ["modulos/abonos"],
  acciones: {
    "abonos.gestionar": { capacidad: null, efecto: "CREA_AMPLIA" },
    // Ver las cuotas. Cobrar una es una venta: pide esto y los cuatro permisos de la venta (no hay una acción que «cobre»: CC-013).
    "abonos.ver": { capacidad: null, efecto: "LECTURA" },
  },
} as const;
