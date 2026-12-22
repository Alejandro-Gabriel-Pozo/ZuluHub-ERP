/**
 * `presupuestos`: el presupuesto que se le emite a un cliente ANTES de facturar (Organismos, P1; DEC-VEN-113 y DEC-VEN-114). Solo informa: no asienta, no cobra ni reserva. Nace `en_desarrollo`, sin
 * acciones y sin plan (todo nace cerrado): el guard rechaza todo, ninguna empresa lo puede usar y no hay nada visible. Las acciones y sus permisos llegan con los casos de uso (P2).
 */
export const MODULO_DE_PRESUPUESTOS = {
  estado: "en_desarrollo",
  obligatorio: false,
  requiere: ["clientes"],
  usaSiExiste: [],
  datosRequeridos: [],
  implementadoPor: ["modulos/presupuestos"],
  acciones: {},
} as const;
