/** Lo que comparten el texto simple y el HTML del correo del pedido de pago: el contenido ya en palabras y las palabras fijas. */
/** Lo que dice el correo, ya en palabras: de acá salen el texto simple y el HTML. */
export type ContenidoDelPedido = Readonly<{
  proveedor: string;
  pedido: string;
  filas: readonly Readonly<{
    /** «A 0005-00001187»; para lo que no es factura, con su nombre («Nota de débito A …»). */
    corto: string;
    /** «Factura A 0005-00001187». */
    completo: string;
    /** Una sucursal: solo el nombre. Varias: una entrada por sucursal, con su importe. */
    sucursales: readonly string[];
    importe: string;
    /** «Saldo de una factura de $ X», o `null` si se pide entera. */
    saldo: string | null;
  }>[];
  total: string;
  /** `null`: «CBU pendiente», sin titular, banco ni alias. */
  cuenta: readonly string[] | null;
  /** El renglón del CBU, destacado; `null` junto con `cuenta`. */
  cbu: string | null;
  alias: string | null;
  nota: string | null;
  adjuntos: Readonly<{ frase: string; faltan: readonly string[] }> | null;
}>;

const SALUDO = "Hola. Solicitamos el pago por transferencia de estas facturas:";
const CIERRE =
  "Al pagar, respondé este correo con el comprobante de la transferencia y, si hubo, el certificado de retención.";

/** Las palabras fijas del correo, una sola vez para el texto y el HTML. */
export const PALABRAS_DEL_CORREO = {
  titulo: "Solicitud de pago",
  saludo: SALUDO,
  factura: "Factura",
  sucursal: "Sucursal",
  monto: "Monto",
  total: "Total a pagar",
  datos: "Datos para la transferencia",
  pendiente: "CBU pendiente",
  nota: "Nota:",
  cierre: CIERRE,
} as const;
