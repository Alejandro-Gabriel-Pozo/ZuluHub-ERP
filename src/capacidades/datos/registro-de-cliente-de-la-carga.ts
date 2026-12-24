/** Los datos del campo «Cliente» y de la pregunta de los tickets en «Cargar comprobante» (0242); se suman a los de venta sin emisión. */
const CARGAR = ["ventas_cargadas.cargar"] as const;
const REQUIERE = { modulo: "venta_sin_emision", estadoDeEmpresa: ["ACTIVE"] } as const;
const CLIENTE_Y_TICKETS = "apps/web/ui/plantillas/ventas-cargadas/ClienteYTickets.cliente.tsx";
const FUENTE_DEL_CLIENTE =
  "arquitectura/decisiones/autorizaciones-del-dueno.md (A-64: «1 A» y «Sí, construilo ahora») y arquitectura/decisiones/registro/DEC-VEN-131.json; quién: quien carga (ventas_cargadas.cargar)";

export const DATOS_DEL_CLIENTE_DE_LA_CARGA = {
  "busqueda-de-cliente-de-la-carga-de-comprobante": {
    ficha: "src/modulos/venta_sin_emision/consultas/datos-para-cargar.ts",
    propositos: [
      {
        para: "Nombre o documento con el que se busca al cliente de una factura «Pendiente de cobro» (solo los que tienen cuenta habilitada; el servidor limita los resultados).",
        fuente: FUENTE_DEL_CLIENTE,
      },
    ],
    consumidores: [CLIENTE_Y_TICKETS],
    ponerPor: CARGAR,
    requiere: REQUIERE,
  },
  "cliente-de-la-carga-de-comprobante": {
    ficha: "src/primitivas/identificadores/marca.ts",
    propositos: [
      {
        para: "Cliente al que corresponde la factura: queda registrado en el comprobante y, si la empresa carga a cuenta, recibe la deuda. El servidor comprueba que sea de la empresa y tenga la cuenta habilitada.",
        fuente: FUENTE_DEL_CLIENTE,
      },
    ],
    consumidores: [CLIENTE_Y_TICKETS],
    ponerPor: CARGAR,
    requiere: REQUIERE,
  },
  "eleccion-de-tickets-de-la-factura": {
    ficha: "src/primitivas/cuentas/eleccion-de-tickets.ts",
    propositos: [
      {
        para: "Si el cliente tiene tickets sin facturar: la factura los incluye o es deuda nueva. Queda registrado quién lo eligió y cuándo.",
        fuente: FUENTE_DEL_CLIENTE,
      },
    ],
    consumidores: [CLIENTE_Y_TICKETS],
    ponerPor: CARGAR,
    requiere: REQUIERE,
  },
  "ticket-incluido-en-la-factura": {
    ficha: "src/primitivas/cuentas/eleccion-de-tickets.ts",
    propositos: [
      {
        para: "Ticket a cuenta que la factura incluye, para no sumar dos veces su deuda.",
        fuente: FUENTE_DEL_CLIENTE,
      },
    ],
    consumidores: [CLIENTE_Y_TICKETS],
    ponerPor: CARGAR,
    requiere: REQUIERE,
  },
} as const;
