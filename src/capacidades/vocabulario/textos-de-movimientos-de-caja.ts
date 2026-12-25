/** Los totales de la lista de movimientos de la pantalla «Caja» (DEC-CAJ-134), en su archivo para que el de caja no pase de 400 líneas; el catálogo de caja los incluye. */
const USO = [
  {
    como: "FUNCION",
    archivo: "apps/web/ui/plantillas/caja/BloqueDeCaja.cliente.tsx",
    nombre: "BloqueDeCaja",
  },
] as const;

export const TEXTOS_DE_MOVIMIENTOS_DE_CAJA = {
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
