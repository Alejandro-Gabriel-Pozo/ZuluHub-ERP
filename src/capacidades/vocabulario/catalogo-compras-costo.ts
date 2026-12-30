import { TEXTOS_DE_TOLERANCIAS_DE_COMPRAS } from "./textos-de-tolerancias-de-compras";
import { TEXTOS_DE_DIFERENCIAS } from "./textos-de-diferencias";
import { TEXTOS_DE_CUENTAS_BANCARIAS } from "./textos-de-cuentas-bancarias";
import { TEXTOS_DE_RESPUESTAS_DE_PEDIDOS } from "./textos-de-respuestas-de-pedidos";

const USO_DE_NUEVA_COMPRA = [
  {
    como: "FUNCION",
    archivo: "apps/web/ui/plantillas/compras/nueva/textos-de-nueva-compra.ts",
    nombre: "textosDeNuevaCompra",
  },
] as const;

const USO_DEL_REEMPLAZO = [
  {
    como: "FUNCION",
    archivo: "apps/web/ui/plantillas/compras/reemplazo/textos-de-reemplazo.ts",
    nombre: "textosDeReemplazo",
  },
] as const;

const USO_DE_LAS_NOTAS = [
  {
    como: "FUNCION",
    archivo: "apps/web/ui/plantillas/compras/notas/textos-de-notas.ts",
    nombre: "textosDeNotas",
  },
] as const;

const USO_DE_LAS_DEVOLUCIONES = [
  {
    como: "FUNCION",
    archivo: "apps/web/ui/plantillas/compras/devoluciones/textos-de-devoluciones.ts",
    nombre: "textosDeDevoluciones",
  },
] as const;

/**
 * El texto de «Tomar el costo de la factura» (prefijo `compras.`, Compras 4, PR C). Es el botón y el título de la hoja que toma el costo de una línea recibida de la factura que la cubre; lo aprobó el dueño
 * el 25/11/2026 (pregunta 2 de Compras 4, «b chica»; DEC-0903). Va en su archivo porque `catalogo-compras.ts` está en el tope de 400 líneas (hallazgo: ese tope obliga a abrir una parte nueva por cada
 * texto que se agregue al módulo). Sus demás textos («Precio neto», «Cancelar», «Cerrar») ya existen y se reutilizan. También lleva los textos de las notas del proveedor (NOTAS-2c-1), porque `catalogo.ts` está en su tope de líneas y no admite otra parte.
 */
export const TEXTOS_DE_COMPRAS_COSTO = {
  ...TEXTOS_DE_RESPUESTAS_DE_PEDIDOS,
  ...TEXTOS_DE_CUENTAS_BANCARIAS,
  ...TEXTOS_DE_DIFERENCIAS,
  ...TEXTOS_DE_TOLERANCIAS_DE_COMPRAS,
  "compras.factura.tomar_costo": {
    porDefecto: "Tomar el costo de la factura",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/compras/facturas/textos-de-facturas.ts",
        nombre: "textosDeFacturas",
      },
    ],
    fuente: { decision: "DEC-0903" },
  },
  // Las pantallas de notas del proveedor (NOTAS-2c-1): títulos y rótulos de las pantallas 9 y 10 de la maqueta de Diseño 2; DEC-COM-012 (etiquetas simples, aceptadas por el orquestador), DEC-COM-013 (rótulos de dinero, aprobados por el dueño el 26/11/2026) y DEC-COM-014 (textos confirmados por el dueño el 26/11/2026).
  "compras.notas.titulo": {
    porDefecto: "Notas de la factura",
    usos: USO_DE_LAS_NOTAS,
    fuente: { decision: "DEC-COM-012" },
  },
  "compras.notas.cargar_titulo": {
    porDefecto: "Cargar una nota del proveedor",
    usos: USO_DE_LAS_NOTAS,
    fuente: { decision: "DEC-COM-012" },
  },
  "compras.notas.total_de_la_factura": {
    porDefecto: "Total de la factura",
    usos: USO_DE_LAS_NOTAS,
    fuente: { decision: "DEC-COM-012" },
  },
  "compras.notas.creditos_vigentes": {
    porDefecto: "Notas de crédito vigentes",
    usos: USO_DE_LAS_NOTAS,
    fuente: { decision: "DEC-COM-012" },
  },
  "compras.notas.debitos_vinculados": {
    porDefecto: "Notas de débito vinculadas",
    usos: USO_DE_LAS_NOTAS,
    fuente: { decision: "DEC-COM-012" },
  },
  "compras.notas.cargar_nota_de_debito": {
    porDefecto: "Cargar nota de débito",
    usos: USO_DE_LAS_NOTAS,
    fuente: { decision: "DEC-COM-012" },
  },
  "compras.notas.vigente": {
    porDefecto: "Vigente",
    usos: USO_DE_LAS_NOTAS,
    fuente: { decision: "DEC-COM-012" },
  },
  "compras.notas.total_de_la_nota": {
    porDefecto: "Total de la nota",
    usos: USO_DE_LAS_NOTAS,
    fuente: { decision: "DEC-COM-012" },
  },
  "compras.notas.importe_a_pagar": {
    porDefecto: "Importe a pagar",
    usos: USO_DE_LAS_NOTAS,
    fuente: { decision: "DEC-COM-013" },
  },
  "compras.notas.todavia_se_puede_acreditar": {
    porDefecto: "Todavía se puede acreditar",
    usos: USO_DE_LAS_NOTAS,
    fuente: { decision: "DEC-COM-013" },
  },
  "compras.notas.saldada_por_notas": {
    porDefecto: "Saldada por notas",
    usos: [
      ...USO_DE_LAS_NOTAS,
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/compras/textos-de-compras.ts",
        nombre: "textosDeCompras",
      },
    ],
    fuente: { decision: "DEC-COM-014" },
  },
  "compras.notas.saldo_a_favor": {
    porDefecto: "Saldo a favor",
    usos: USO_DE_LAS_NOTAS,
    fuente: { decision: "DEC-COM-014" },
  },
  "compras.error.nota_con_pago": {
    porDefecto: "Primero anulá el pago: se pagó con esta nota descontada",
    usos: [
      {
        como: "FUNCION",
        archivo: "src/capacidades/experiencia/respuesta-de-compras.ts",
        nombre: "CLAVES_DE_ERRORES_DE_COMPRAS",
      },
    ],
    fuente: { decision: "DEC-COM-014" },
  },
  // Crédito fiscal con la condición a la fecha del comprobante (COM-03b): el texto lo aprobó el dueño el 05/12/2026 (DEC-COM-136).
  "compras.error.motivo_de_condicion_requerido": {
    porDefecto:
      "La condición de IVA de la empresa a la fecha del comprobante es distinta de la del período elegido. Escribí el motivo.",
    largoMaximo: 120,
    usos: [
      {
        como: "FUNCION",
        archivo: "src/capacidades/experiencia/respuesta-de-compras.ts",
        nombre: "CLAVES_DE_ERRORES_DE_COMPRAS",
      },
    ],
    fuente: { decision: "DEC-COM-136" },
  },
  // Aviso de la diferencia con el total del papel fuera del tope (dueño, 29/12, DEC-COM-287): muestra la diferencia; el motivo es opcional. La diferencia la arma el servidor.
  "compras.error.diferencia_a_revisar": {
    porDefecto:
      "La diferencia con el total de la factura es de $\u00a0{importe}. Podés escribir el motivo. Si está bien, volvé a tocar el botón.",
    marcadores: ["importe"],
    largoMaximo: 200,
    usos: [
      {
        como: "FUNCION",
        archivo: "src/capacidades/experiencia/respuesta-de-compras.ts",
        nombre: "CLAVES_DE_ERRORES_DE_COMPRAS",
      },
    ],
    fuente: { decision: "DEC-COM-287" },
  },
  // El IVA impreso en el papel fuera de la tolerancia (A-68, DEC-COM-290): qué pasó, qué puede hacer la persona.
  "compras.error.iva_impreso_sin_motivo": {
    porDefecto:
      "El IVA del papel no coincide con el neto y la alícuota. Revisalo; si está así, escribí el motivo.",
    largoMaximo: 200,
    usos: [
      {
        como: "FUNCION",
        archivo: "src/capacidades/experiencia/respuesta-de-compras.ts",
        nombre: "CLAVES_DE_ERRORES_DE_COMPRAS",
      },
    ],
    fuente: { decision: "DEC-COM-290" },
  },
  // El rótulo del IVA impreso de cada alícuota (A-68).
  "compras.factura.iva_impreso": {
    porDefecto: "IVA {alicuota} según la factura",
    marcadores: ["alicuota"],
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/compras/nueva/textos-de-nueva-compra.ts",
        nombre: "textosDeNuevaCompra",
      },
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/compras/notas/textos-de-notas.ts",
        nombre: "textosDeNotas",
      },
    ],
    fuente: { decision: "DEC-COM-290" },
  },
  // Una factura en dólares (dueño, 29/12, DEC-COM-274).
  "compras.factura.total_en_dolares": {
    porDefecto: "Total en dólares",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/compras/nueva/textos-de-nueva-compra.ts",
        nombre: "textosDeNuevaCompra",
      },
    ],
    fuente: { decision: "DEC-COM-274" },
  },
  "compras.factura.cotizacion": {
    porDefecto: "Cotización",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/compras/nueva/textos-de-nueva-compra.ts",
        nombre: "textosDeNuevaCompra",
      },
    ],
    fuente: { decision: "DEC-COM-274" },
  },
  // El selector de punto de venta (dueño, 29/12: «elegir o dar de alta»).
  "compras.factura.dar_de_alta_otro_punto_de_venta": {
    porDefecto: "+ Dar de alta otro",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/compras/nueva/textos-de-nueva-compra.ts",
        nombre: "textosDeNuevaCompra",
      },
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/compras/notas/textos-de-notas.ts",
        nombre: "textosDeNotas",
      },
    ],
    fuente: { decision: "DEC-COM-289" },
  },
  // Campo del motivo de la diferencia con el total del papel (COM-02b): la etiqueta la aprobó el dueño el 07/12/2026 (DEC-COM-175); es el único texto nuevo de ese cambio.
  "compras.factura.motivo_de_la_diferencia": {
    porDefecto: "Motivo de la diferencia",
    usos: [{ como: "DATO", dato: "motivo-de-la-diferencia" }],
    fuente: { decision: "DEC-COM-175" },
  },
  // Datos fiscales y fecha del comprobante (COM-03b): los dos textos los aprobó el dueño el 06/12/2026 (DEC-COM-140 y DEC-COM-141). La fecha la arma el servidor.
  "compras.error.fecha_anterior_a_los_datos_fiscales": {
    porDefecto:
      "La fecha es anterior al {fecha}, desde cuando rigen los datos fiscales cargados. Cambiá la fecha o pedile a un administrador que cargue los datos de ese período.",
    marcadores: ["fecha"],
    largoMaximo: 200,
    usos: [
      {
        como: "FUNCION",
        archivo: "src/capacidades/experiencia/respuesta-de-compras.ts",
        nombre: "CLAVES_DE_ERRORES_DE_COMPRAS",
      },
    ],
    fuente: { decision: "DEC-COM-140" },
  },
  "compras.error.datos_fiscales_sin_cargar": {
    porDefecto:
      "La empresa todavía no tiene datos fiscales cargados. Pedile a un administrador que los cargue.",
    largoMaximo: 120,
    usos: [
      {
        como: "FUNCION",
        archivo: "src/capacidades/experiencia/respuesta-de-compras.ts",
        nombre: "CLAVES_DE_ERRORES_DE_COMPRAS",
      },
    ],
    fuente: { decision: "DEC-COM-141" },
  },
  // «Reemplazar el comprobante» (NOTAS-2c-2, pantalla 11): títulos y rótulos aceptados por el orquestador (DEC-COM-015, fila 173); el motivo precargado y el aviso del costo del stock son del dueño (DEC-COM-016, P-1 del 26/11/2026).
  "compras.reemplazo.titulo": {
    porDefecto: "Reemplazar el comprobante",
    usos: USO_DEL_REEMPLAZO,
    fuente: { decision: "DEC-COM-015" },
  },
  "compras.reemplazo.que_deshacer_antes": {
    porDefecto: "Qué hay que deshacer antes",
    usos: USO_DEL_REEMPLAZO,
    fuente: { decision: "DEC-COM-015" },
  },
  "compras.reemplazo.comprobante_nuevo": {
    porDefecto: "Comprobante nuevo",
    usos: USO_DEL_REEMPLAZO,
    fuente: { decision: "DEC-COM-015" },
  },
  "compras.reemplazo.cambiar_comprobante": {
    porDefecto: "Cambiar el comprobante de la compra",
    usos: [
      ...USO_DEL_REEMPLAZO,
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/compras/textos-de-compras.ts",
        nombre: "textosDeCompras",
      },
    ],
    fuente: { decision: "DEC-COM-015" },
  },
  "compras.reemplazo.pago": {
    porDefecto: "Pago",
    usos: USO_DEL_REEMPLAZO,
    fuente: { decision: "DEC-COM-015" },
  },
  "compras.reemplazo.motivo_por_defecto": {
    porDefecto: "Reemplazada por la factura {numero}",
    marcadores: ["numero"],
    usos: USO_DEL_REEMPLAZO,
    fuente: { decision: "DEC-COM-016" },
  },
  "compras.reemplazo.costo_no_cambia": {
    porDefecto: "El costo del stock no cambia",
    usos: USO_DEL_REEMPLAZO,
    fuente: { decision: "DEC-COM-236" },
  },
  // «Órdenes de compra» (N4, pantallas): `orden.html`, tabla «Textos nuevos» (aprobados por el dueño el 09/11/2026, ajustada el 18/11/2026, fila 285): «Pedido» y «Recibido» (columnas del detalle). «Orden» es la palabra del
  // título «Orden 12» de la lista y del detalle (aceptada por delegación de textos, DDD:173).
  "compras.orden.orden": { porDefecto: "Orden" },
  "compras.orden.pedido": { porDefecto: "Pedido" },
  // «Cargada por» (dueño, 18/12/2026: «Cargada por: sí»; DEC-COM-202): la etiqueta de quién cargó la factura, en el historial.
  "compras.factura.costo_no_cambia_al_anular": {
    porDefecto: "El costo del stock no cambia. Tomaron el costo de esta factura: {productos}",
    marcadores: ["productos"],
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/compras/facturas/textos-de-facturas.ts",
        nombre: "textosDeFacturas",
      },
    ],
    fuente: { decision: "DEC-COM-236" },
  },
  "compras.factura.cargada_por": { porDefecto: "Cargada por", fuente: { decision: "DEC-COM-202" } },
  "compras.orden.recibido": { porDefecto: "Recibido" },
  // «Devoluciones al proveedor» (Compras N4): los tres textos nuevos de la pantalla; los demás («Devolver al proveedor», «Cantidad a devolver», «Motivo de la devolución», «Anulada», «Sin resultados»…) ya existen y se reutilizan.
  "compras.devolucion_proveedor.titulo_lista": {
    porDefecto: "Devoluciones al proveedor",
    usos: [
      ...USO_DE_LAS_DEVOLUCIONES,
      { como: "FUNCION", archivo: "apps/web/ui/navegacion/menu.ts", nombre: "FILAS_DEL_MENU" },
    ],
    fuente: { decision: "DEC-COM-020" },
  },
  "compras.devolucion_proveedor.devolucion": {
    porDefecto: "Devolución",
    usos: USO_DE_LAS_DEVOLUCIONES,
    fuente: { decision: "DEC-COM-020" },
  },
  // «Nota de crédito pendiente» (DEC-COM-222): la marca de la devolución y, al cargar la nota, lo que se tilda.
  "compras.devolucion_proveedor.nota_pendiente": {
    porDefecto: "Nota de crédito pendiente",
    usos: USO_DE_LAS_DEVOLUCIONES,
    fuente: { decision: "DEC-COM-222" },
  },
  "compras.notas.devoluciones_que_cubre": {
    porDefecto: "Devoluciones que cubre",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/compras/notas/textos-de-notas.ts",
        nombre: "textosDeNotas",
      },
    ],
    fuente: { decision: "DEC-COM-222" },
  },
  "compras.devolucion_proveedor.anular_devolucion": {
    porDefecto: "Anular devolución",
    usos: USO_DE_LAS_DEVOLUCIONES,
    fuente: { decision: "DEC-COM-020" },
  },
  // E1-03 (dueño, 05/12/2026): dónde se corrige «Falta declarar los puntos de venta». Va acá porque `catalogo-compras.ts` está en el tope de 400 líneas.
  "compras.error.puntos_de_venta_donde": {
    porDefecto: "Declaralos en la ficha del proveedor",
    usos: USO_DE_NUEVA_COMPRA,
    fuente: { decision: "DEC-COM-156" },
  },
} as const;
