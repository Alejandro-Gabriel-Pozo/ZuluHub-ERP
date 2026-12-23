/**
 * Los textos del «Período» (prefijo `compras.factura.`; Compras, PERIODO-1, dueño 04/12/2026, DEC-COM-055): la etiqueta del campo en la factura de mercadería y en las notas, y el aviso que aparece cuando la fecha del comprobante
 * es de un mes anterior al actual (también lo muestra «Nuevo gasto», con los textos de la factura). Los dos los aprobó el dueño; «Período» es el mismo texto que `compras.gasto.periodo`, con clave propia para que la mercadería
 * no dependa de la del gasto. Su propio archivo para que `catalogo-compras.ts` no pase el tope de líneas; viajan con los de los rubros (`textos-de-rubros-de-gasto.ts`).
 * También van acá los dos avisos al cargar la factura sobre una compra recibida (`compras.factura.aviso_mas_cantidad` y `aviso_otro_precio`; dueño 22/12/2026, DEC-COM-212; texto aceptado en DEC-COM-220).
 */

const FUENTE = { decision: "DEC-COM-055" } as const;
const NUEVA_COMPRA = {
  como: "FUNCION",
  archivo: "apps/web/ui/plantillas/compras/nueva/textos-de-nueva-compra.ts",
  nombre: "textosDeNuevaCompra",
} as const;
const SOBRE_LA_COMPRA = {
  como: "FUNCION",
  archivo: "apps/web/ui/plantillas/compras/factura-de-la-compra/textos-de-factura-de-la-compra.ts",
  nombre: "textosDeFacturaDeLaCompra",
} as const;
const AVISOS = { decision: "DEC-COM-220" } as const;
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
  "compras.factura.aviso_mas_cantidad": {
    porDefecto: "La factura trae más cantidad que la recibida",
    usos: [SOBRE_LA_COMPRA],
    fuente: AVISOS,
  },
  "compras.factura.aviso_otro_precio": {
    porDefecto: "La factura trae otro precio que el del stock",
    usos: [SOBRE_LA_COMPRA],
    fuente: AVISOS,
  },
} as const;
