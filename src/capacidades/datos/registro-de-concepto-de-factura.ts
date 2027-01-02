import type { DefinicionDeDato } from "./tipos-de-datos";

/** El concepto y las fechas de servicio de la factura a mano (A-111 C17), aparte por el tope de líneas de `registro-de-facturacion.ts`. */
const PANTALLA = "apps/web/ui/plantillas/facturacion/useConceptoDeLaFactura.cliente.tsx";
const FUENTE =
  "Pedernal-docs/11-especificaciones/decisiones-del-dueno-2027-01.md (A-111 C17: «Sumar servicios a la factura a mano») y arquitectura/decisiones/registro/DEC-FIS-161.json";
const dato = (para: string) =>
  ({
    ficha: "src/modulos/fiscal/dominio/comprobante-nuevo.ts",
    propositos: [{ para, fuente: FUENTE }],
    consumidores: [PANTALLA],
    ponerPor: ["comprobantes.emitir"],
    requiere: { modulo: "facturacion", estadoDeEmpresa: ["ACTIVE"] },
  }) as const satisfies DefinicionDeDato;

export const DATOS_DE_CONCEPTO_DE_FACTURA = {
  "concepto-de-factura": dato("Qué se factura: productos, servicios o las dos cosas."),
  "periodo-desde-de-factura": dato("Desde qué día se prestó el servicio facturado."),
  "periodo-hasta-de-factura": dato("Hasta qué día se prestó el servicio facturado."),
  "vencimiento-de-pago-de-factura": dato("Hasta cuándo se puede pagar un servicio facturado."),
} as const;
