/** Los datos del cliente del directorio y del importe a cuenta en «Emitir una factura» a cuenta corriente (0276). */
const EMITIR = ["comprobantes.emitir_manual"] as const;
const REQUIERE = { modulo: "facturacion", estadoDeEmpresa: ["ACTIVE"] } as const;
const CLIENTE = "apps/web/ui/plantillas/facturacion/ClienteDelDirectorio.cliente.tsx";
const IMPORTE = "apps/web/ui/plantillas/facturacion/useACuentaDeLaFactura.cliente.tsx";
const FUENTE =
  "arquitectura/decisiones/autorizaciones-del-dueno.md (A-115, punto 2, y A-119 (h)) y arquitectura/decisiones/registro/DEC-FIS-135.json; quién: quien emite (comprobantes.emitir_manual)";

export const DATOS_DEL_CLIENTE_DE_LA_FACTURA = {
  "busqueda-de-cliente-de-la-factura-a-mano": {
    ficha: "src/modulos/clientes/consultas/partes.ts",
    propositos: [
      {
        para: "Nombre o documento con el que se busca en el directorio al cliente de una factura a cuenta corriente.",
        fuente: FUENTE,
      },
    ],
    consumidores: [CLIENTE],
    ponerPor: EMITIR,
    requiere: REQUIERE,
  },
  "cliente-de-la-factura-a-mano": {
    ficha: "src/primitivas/identificadores/marca.ts",
    propositos: [
      {
        para: "Cliente del directorio en cuya cuenta corriente queda la deuda de la factura. El servidor comprueba que sea de la empresa y esté activo.",
        fuente: FUENTE,
      },
    ],
    consumidores: [CLIENTE],
    ponerPor: EMITIR,
    requiere: REQUIERE,
  },
  "importe-a-cuenta-de-la-factura": {
    ficha: "src/primitivas/dinero/forma-del-importe.ts",
    propositos: [
      {
        para: "Cuánto de la factura va a la cuenta corriente del cliente (más que cero y no más que el total; lo vuelven a exigir el servidor y la base).",
        fuente: FUENTE,
      },
    ],
    consumidores: [IMPORTE],
    ponerPor: EMITIR,
    requiere: REQUIERE,
  },
} as const;
