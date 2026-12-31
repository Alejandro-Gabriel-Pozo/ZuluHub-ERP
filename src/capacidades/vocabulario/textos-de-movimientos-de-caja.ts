/** Los totales de la lista de movimientos de la pantalla «Caja» (DEC-CAJ-134) y el nombre del movimiento que devuelve un pago anulado (A-116; SUPUESTO DEC-CAJ-183, lo aprueba el dueño), en su archivo para que el de caja no pase de 400 líneas; el catálogo de caja los incluye. */
const USO = [
  {
    como: "FUNCION",
    archivo: "apps/web/ui/plantillas/caja/BloqueDeCaja.cliente.tsx",
    nombre: "BloqueDeCaja",
  },
] as const;

export const TEXTOS_DE_MOVIMIENTOS_DE_CAJA = {
  "caja.movimiento.anulacion_de_pago_a_proveedor": {
    porDefecto: "Anulación de pago a proveedor",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/caja/modelo-de-la-caja.ts",
        nombre: "rotuloDelMovimiento",
      },
    ],
    fuente: { decision: "DEC-CAJ-183" },
  },
  "caja.movimientos.total_por_medio": {
    porDefecto: "Total por medio",
    usos: USO,
    fuente: { decision: "DEC-CAJ-134" },
  },
  "caja.movimientos.total_por_rubro": {
    porDefecto: "Total por rubro",
    usos: USO,
    fuente: { decision: "DEC-CAJ-134" },
  },
} as const;
