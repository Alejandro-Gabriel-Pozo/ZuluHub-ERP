/** Por qué no se emite una factura a cuenta corriente cuya deuda no se podría cargar (textos SUPUESTO: DEC-CCL-060; DEC-PAN-138: qué pasa, qué hacer y quién lo resuelve). */
export const TEXTOS_DE_FACTURA_A_CUENTA = {
  "error.fiscal_cuenta_sin_cliente": {
    porDefecto:
      "Para facturar a cuenta corriente hace falta un cliente con cuenta. Se puede elegir uno o cambiar la condición de venta.",
    largoMaximo: 200,
    usos: "pendiente",
    fuente: { decision: "DEC-CCL-060" },
  },
  "error.fiscal_cuenta_sin_habilitar": {
    porDefecto:
      "Este cliente no tiene cuenta corriente. Se puede cambiar la condición de venta o pedir que la habilite quien tenga el permiso «Administrar las cuentas corrientes».",
    largoMaximo: 200,
    usos: "pendiente",
    fuente: { decision: "DEC-CCL-060" },
  },
  "error.fiscal_cuenta_suspendida": {
    porDefecto:
      "La cuenta de este cliente está suspendida. Se puede cambiar la condición de venta o pedir que la reactive quien tenga el permiso «Administrar las cuentas corrientes».",
    largoMaximo: 200,
    usos: "pendiente",
    fuente: { decision: "DEC-CCL-060" },
  },
  "error.fiscal_cuenta_sin_permiso": {
    porDefecto:
      "Falta el permiso «Cargar una venta a la cuenta corriente de un cliente». Se puede cambiar la condición de venta o pedírselo a quien lo tenga.",
    largoMaximo: 200,
    usos: "pendiente",
    fuente: { decision: "DEC-CCL-060" },
  },
} as const;
