/**
 * `abonos`: la cuota mensual de un cliente (gimnasio, club; pieza 6 de Turnos, DEC-RES-193). Nace `en_desarrollo`, sin acciones y sin plan (todo nace cerrado): ninguna empresa lo puede usar y no
 * hay nada visible. Las acciones llegan con sus casos de uso.
 */
export const MODULO_DE_ABONOS = {
  estado: "en_desarrollo",
  obligatorio: false,
  requiere: ["clientes", "catalogo"],
  usaSiExiste: [],
  datosRequeridos: [],
  implementadoPor: ["modulos/abonos"],
  acciones: {},
} as const;
