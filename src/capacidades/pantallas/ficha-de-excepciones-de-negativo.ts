import type { FichaDePantalla } from "./ficha-de-mesas";

/**
 * LA FICHA DE LA PESTAÑA «EXCEPCIONES» DE STOCK (lectura; DEC-STK-025; DDD:174: toda pantalla tiene su ficha). Declara lo que la pantalla ofrece: ruta y archivos, el acceso, los botones, los estados y cada
 * texto con SU uso y SU fuente. Misma forma que `ficha-de-diferencias-observadas.ts` y la comprueba `ficha-de-existencias-y-movimientos.test.ts` contra el catálogo.
 * Muestra, por día (fecha de negocio, Argentina) y para la sucursal elegida, cada artículo que quedó en negativo porque el control `stock.existencia_negativa` lo permitió o la persona lo confirmó al
 * cerrar: cuál, en qué depósito y cuánto existe. Es para mirar (pedido del dueño del 17/12/2026): no guarda nada, no frena ventas ni cambia el control, y no valoriza (sin `costos.ver`). La ve quien puede mirar
 * stock (`stock.ver`) y el servidor lo vuelve a exigir en la consulta. La sucursal la fija el servidor.
 * Previene: un negativo que nadie ve, o un reporte que mira otro día, otra sucursal o a quien no tiene permiso.
 */

const DEL_DUENO = {
  decidio:
    "el dueño, 17/12/2026 (respuesta «Decisiones para confirmar»: aviso al cerrar con stock insuficiente y reporte diario de excepciones; DEC-STK-025); los textos los aprobó Padre el 17/12/2026",
  donde: "arquitectura/decisiones/registro/DEC-STK-025.json",
} as const;
const MAQUETA_DE_STOCK = {
  decidio:
    "el dueño, 09/11/2026 (aprobó la tabla «Textos nuevos» de la maqueta `stock.html`; decisión D125 de Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md)",
  donde:
    "Pedernal-docs 10-ux-ui, maqueta stock.html (tabla «Textos nuevos», filas «Pantallas» y «Movimientos»)",
} as const;
const YA_APROBADOS = {
  decidio:
    "el dueño (textos ya aprobados de otras pantallas: «Fecha» y «Aplicar filtros» de fiscal, «Depósito» de compras); su reutilización la acepta Padre el 17/12/2026; DEC-STK-025",
  donde:
    "arquitectura/decisiones/registro/DEC-STK-025.json; Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md",
} as const;
const DE_PLATOS_COMPARTIDOS = {
  decidio:
    "el dueño, 26/12/2026 (acta A-79 punto 7) y 29/12 (A-118 R1: «El aviso y el listado entran ya»); DEC-STK-031. El título y la reutilización de «Ticket N.º» están por mostrarse al dueño",
  donde: "arquitectura/decisiones/registro/DEC-STK-031.json",
} as const;
const PANTALLA = "PantallaDeExcepciones.tsx";

export const FICHA_DE_EXCEPCIONES_DE_NEGATIVO = {
  archivos: [
    "apps/web/app/s/app/(operacion)/stock/excepciones/page.tsx",
    "apps/web/ui/plantillas/stock/excepciones/PantallaDeExcepciones.tsx",
    "apps/web/ui/plantillas/stock/excepciones/FormularioDeExcepciones.cliente.tsx",
    "apps/web/ui/plantillas/stock/excepciones/modelo-de-excepciones.ts",
  ],
  rutas: ["/stock/excepciones"],
  titulo: "stock.excepciones.pantalla",
  acceso: "stock.ver",
  botones: [
    {
      id: "aplicar",
      texto: "fiscal.pantalla.listado_aplicar",
      hace: { navega: "/stock/excepciones" },
      sinPermiso: "AUSENTE",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "stock.excepciones.pantalla": {
      usos: ["título de la pantalla y de la pestaña"],
      fuente: DEL_DUENO,
    },
    "stock.excepciones.vacio": {
      usos: [PANTALLA + " (el día no tiene excepciones)"],
      fuente: DEL_DUENO,
    },
    "stock.excepciones.platos_compartidos": {
      usos: [PANTALLA + " (título del listado; solo si hay casos)"],
      fuente: DE_PLATOS_COMPARTIDOS,
    },
    "ventas.ticket.numero": {
      usos: ["cada caso del listado de platos compartidos; enlaza a la ficha del ticket"],
      fuente: DE_PLATOS_COMPARTIDOS,
    },
    "stock.excepciones.aviso": {
      usos: [
        "aviso del resultado de cobrar (mostrador y mesa), solo para quien tiene stock.ver: qué artículos quedaron en negativo",
      ],
      fuente: DEL_DUENO,
    },
    "stock.accion.articulo": {
      usos: [PANTALLA + " (nombre de la lista de artículos para el lector de pantalla)"],
      fuente: MAQUETA_DE_STOCK,
    },
    "stock.pantalla.existencia": {
      usos: [PANTALLA + " (rótulo de lo que existe después de la venta)"],
      fuente: MAQUETA_DE_STOCK,
    },
    "compras.compra.deposito": {
      usos: [PANTALLA + " (rótulo del depósito de la excepción)"],
      fuente: YA_APROBADOS,
    },
    "fiscal.pantalla.rotulo_fecha": {
      usos: ["FormularioDeExcepciones.cliente.tsx (el día que se mira)"],
      fuente: YA_APROBADOS,
    },
    "fiscal.pantalla.listado_aplicar": {
      usos: ["FormularioDeExcepciones.cliente.tsx (botón que aplica el día)"],
      fuente: YA_APROBADOS,
    },
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDePantalla;
