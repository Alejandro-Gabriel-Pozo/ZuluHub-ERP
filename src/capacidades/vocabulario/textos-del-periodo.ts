/**
 * Los textos del «Período» (prefijo `compras.factura.`; Compras, PERIODO-1, dueño 04/12/2026, DEC-COM-051): la etiqueta del campo en la factura de mercadería y en las notas, y el aviso que aparece cuando la fecha del comprobante
 * es de un mes anterior al actual (también lo muestra «Nuevo gasto», con los textos de la factura). Los dos los aprobó el dueño; «Período» es el mismo texto que `compras.gasto.periodo`, con clave propia para que la mercadería
 * no dependa de la del gasto. Su propio archivo para que `catalogo-compras.ts` no pase el tope de líneas; viajan con los de los rubros (`textos-de-rubros-de-gasto.ts`).
 */

const FUENTE = { decision: "DEC-COM-051" } as const;
const NUEVA_COMPRA = {
  como: "FUNCION",
  archivo: "apps/web/ui/plantillas/compras/nueva/textos-de-nueva-compra.ts",
  nombre: "textosDeNuevaCompra",
} as const;
const NOTAS = {
  como: "FUNCION",
  archivo: "apps/web/ui/plantillas/compras/notas/textos-de-notas.ts",
  nombre: "textosDeNotas",
} as const;

export const TEXTOS_DEL_PERIODO = {
  "compras.factura.periodo": {
    porDefecto: "Período",
    usos: [NUEVA_COMPRA, NOTAS],
    fuente: FUENTE,
  },
  "compras.factura.aviso_periodo_tardio": {
    porDefecto:
      "El comprobante es de un mes anterior. Entra en el período indicado arriba; podés cambiarlo.",
    usos: [NUEVA_COMPRA, NOTAS],
    fuente: FUENTE,
    largoMaximo: 120,
  },
} as const;
