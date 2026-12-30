/** El rechazo al pasar el tope de lo que se devuelve de un ticket (dueño, 28/12/2026; DEC-CAJ-151): texto literal del dueño; la pantalla pone cada importe con su formato. */
export const TEXTOS_DEL_TOPE_DE_DEVOLUCION = {
  "caja.error.devolucion_supera_el_tope": {
    porDefecto:
      "Se puede devolver hasta {importe}. De este ticket se cobraron {cobrado}, ya se devolvieron {devuelto} y {afavor} quedaron a favor del cliente.",
    marcadores: ["importe", "cobrado", "devuelto", "afavor"],
    largoMaximo: 200,
    usos: [
      {
        como: "FUNCION",
        archivo: "src/composicion/errores-de-caja.ts",
        nombre: "traducirErrorDeCaja",
      },
    ],
    fuente: { decision: "DEC-CAJ-151" },
  },
  // Devolver más de lo que queda de un medio.
  "caja.error.devolucion_supera_lo_cobrado": {
    porDefecto: "El importe supera lo que se puede devolver.",
    largoMaximo: 120,
    usos: [
      {
        como: "FUNCION",
        archivo: "src/composicion/errores-de-caja.ts",
        nombre: "traducirErrorDeCaja",
      },
    ],
    fuente: { decision: "DEC-CAJ-181" },
  },
} as const;
