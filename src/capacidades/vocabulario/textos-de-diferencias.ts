/** Los textos de «Diferencias de compra» (DEC-COM-224): los tipos, los estados que faltaban y qué se hace con cada una. */
const DE_LA_PANTALLA = { decision: "DEC-COM-224" } as const;
const USO = [
  {
    como: "FUNCION",
    archivo: "apps/web/ui/plantillas/compras/diferencias/textos-de-diferencias.ts",
    nombre: "textosDeDiferencias",
  },
] as const;

const DE_VINCULAR = { decision: "DEC-COM-225" } as const;

/** El aviso al pagar una factura con diferencias: el mismo en «Declarar pago» y en «Pagar a cuenta». */
const USOS_AL_PAGAR = [
  {
    como: "FUNCION",
    archivo: "apps/web/ui/plantillas/compras/textos-de-compras.ts",
    nombre: "textosDeCompras",
  },
  {
    como: "FUNCION",
    archivo: "apps/web/ui/plantillas/compras/cuenta/textos-de-cuenta.ts",
    nombre: "textosDeCuenta",
  },
] as const;

export const TEXTOS_DE_DIFERENCIAS = {
  "compras.diferencia.sin_resolver_al_pagar": {
    porDefecto: "La factura tiene diferencias sin resolver.",
    usos: USOS_AL_PAGAR,
    fuente: { decision: "DEC-COM-229" },
  },
  "compras.diferencia.esperando_documento": {
    porDefecto: "Esperando documento",
    usos: USO,
    fuente: DE_LA_PANTALLA,
  },
  "compras.diferencia.resuelta": { porDefecto: "Resuelta", usos: USO, fuente: DE_LA_PANTALLA },
  "compras.diferencia.cantidad_distinta": {
    porDefecto: "Cantidad distinta",
    usos: USO,
    fuente: DE_LA_PANTALLA,
  },
  "compras.diferencia.precio_distinto": {
    porDefecto: "Precio distinto",
    usos: USO,
    fuente: DE_LA_PANTALLA,
  },
  "compras.diferencia.se_acepta": { porDefecto: "Se acepta", usos: USO, fuente: DE_LA_PANTALLA },
  "compras.diferencia.nota_de_credito": {
    porDefecto: "Nota de crédito",
    usos: USO,
    fuente: DE_LA_PANTALLA,
  },
  "compras.diferencia.nota_de_debito": {
    porDefecto: "Nota de débito",
    usos: USO,
    fuente: DE_LA_PANTALLA,
  },
  "compras.diferencia.devolucion": { porDefecto: "Devolución", usos: USO, fuente: DE_LA_PANTALLA },
  "compras.diferencia.factura_complementaria": {
    porDefecto: "Factura complementaria",
    usos: USO,
    fuente: DE_LA_PANTALLA,
  },
  "compras.diferencia.la_corrige_el_proveedor": {
    porDefecto: "La corrige el proveedor",
    usos: USO,
    fuente: DE_LA_PANTALLA,
  },
  "compras.diferencia.vincular_documento": {
    porDefecto: "Vincular documento",
    usos: USO,
    fuente: DE_VINCULAR,
  },
  "compras.diferencia.cambiar_lo_pedido": {
    porDefecto: "Cambiar lo pedido",
    usos: USO,
    fuente: DE_VINCULAR,
  },
  "compras.diferencia.cubierto": { porDefecto: "Cubierto", usos: USO, fuente: DE_VINCULAR },
  "compras.diferencia.falta": { porDefecto: "Falta", usos: USO, fuente: DE_VINCULAR },
} as const;
