import { z } from "zod";
import { promocionDeLaVenta } from "./entradas-de-venta-rapida";
import type { Resultado } from "../primitivas/resultado/resultado";
import {
  decimal,
  identificador,
  leer,
  texto,
  type ErrorDeEntrada,
} from "./entradas-de-facturacion-lectura";

/**
 * La frontera de las acciones de cobrar y anular del mostrador (K3 y K5): de lo que manda el navegador a la entrada de los casos de uso de ventas.
 * Misma regla que `entradas-de-facturar-tickets.ts`: la empresa y la persona salen del contexto del servidor y LA SUCURSAL la pone el servidor (la
 * elegida en el dispositivo, validada contra el alcance): ninguno de estos esquemas la declara, así que no se puede mandar. Lista de permitidos: el
 * esquema es estricto (una clave que no declara, p. ej. el departamento o un `numeroDeTarjeta`, rechaza el pedido entero). Acá solo se dice si el dato
 * tiene la FORMA pedida; el largo, el conjunto permitido y el negocio de cada dato (cupón, últimos 4, cuotas, DNI, motivo, importes) los decide el
 * dominio, una sola vez, dentro de la transacción: no se copia ningún límite. Los ids de la venta (cuenta, ejemplar, líneas) y la clave de
 * idempotencia los genera la pantalla al agregar la primera línea (e4 §3.7) y los reutiliza en cada reintento.
 */

const importe = z.strictObject({ moneda: texto, monto: decimal });

/** Los cinco datos opcionales de un cobro. Ausente es válido; el contenido lo juzga caja (`validarDatosDelCobro`). */
export const datosDelCobro = z.strictObject({
  cupon: texto.optional(),
  ultimos4: texto.optional(),
  marcaDeTarjetaId: texto.optional(),
  cuotas: z.number().int().optional(),
  dni: texto.optional(),
  /** DEC-CAJ-124: solo con un medio QR («con qué se pagó»); el contenido y el medio los juzga caja. NO es un dato que se pida. */
  conQueSePago: texto.optional(),
});

const cobro = z.strictObject({
  medioDePagoId: identificador,
  cuentaDeCobroId: identificador.nullable(),
  importe,
  datos: datosDelCobro.optional(),
});

const lineaDeProducto = z.strictObject({
  lineaId: identificador,
  productoId: identificador,
  varianteId: identificador.optional(),
  opcionIds: z.array(identificador),
  cantidad: decimal,
  precioAbierto: decimal.optional(),
});

/** Una promoción de la venta del mostrador (E8-T10, PR-E2a): su `lineaId`, el combo y las elecciones; sin cantidad ni precio. */
const lineaDePromocion = z.strictObject({
  lineaId: identificador,
  promocion: promocionDeLaVenta.strict(),
});

const linea = z.union([lineaDeProducto, lineaDePromocion]);

const formaDeCobrarLaVenta = z.strictObject({
  claveIdempotencia: texto,
  cuentaId: identificador,
  ejemplarId: identificador,
  lineas: z.array(linea),
  totalEsperado: importe,
  confirmaciones: z.array(texto).optional(),
  cajaId: identificador,
  cobros: z.array(cobro),
});

const formaDeCobrarLaMesa = z.strictObject({
  claveIdempotencia: texto,
  cuentaId: identificador,
  ejemplarId: identificador,
  totalEsperado: importe,
  confirmaciones: z.array(texto).optional(),
  cajaId: identificador,
  cobros: z.array(cobro),
});

export type EntradaWebDeCobrarLaVenta = Readonly<{
  claveIdempotencia: string;
  cuentaId: string;
  ejemplarId: string;
  lineas: readonly (
    | Readonly<{
        lineaId: string;
        productoId: string;
        varianteId?: string | undefined;
        opcionIds: readonly string[];
        cantidad: string;
        precioAbierto?: string | undefined;
      }>
    | Readonly<{
        lineaId: string;
        promocion: Readonly<{
          productoId: string;
          elecciones: readonly Readonly<{
            posicion: number;
            unidad: number;
            productoId?: string | undefined;
            varianteOpcionId?: string | undefined;
            opcionIds: readonly string[];
          }>[];
        }>;
      }>
  )[];
  totalEsperado: Readonly<{ moneda: string; monto: string }>;
  confirmaciones?: readonly string[] | undefined;
  cajaId: string;
  cobros: readonly Readonly<{
    medioDePagoId: string;
    cuentaDeCobroId: string | null;
    importe: Readonly<{ moneda: string; monto: string }>;
    datos?:
      | Readonly<{
          cupon?: string | undefined;
          ultimos4?: string | undefined;
          marcaDeTarjetaId?: string | undefined;
          cuotas?: number | undefined;
          dni?: string | undefined;
          conQueSePago?: string | undefined;
        }>
      | undefined;
  }>[];
}>;

export function entradaDeCobrarLaVenta(
  crudo: unknown,
): Resultado<EntradaWebDeCobrarLaVenta, ErrorDeEntrada> {
  return leer(formaDeCobrarLaVenta, crudo);
}

const parDeCobro = z.strictObject({
  medioDePagoId: identificador,
  cuentaDeCobroId: identificador.nullable(),
});

const formaDeAnular = z.strictObject({
  claveIdempotencia: texto,
  ticketId: identificador,
  /** El ejemplar vigente que vio quien anula (el `ejemplarId` del resultado del cobro). */
  ejemplarBaseId: identificador,
  /** El id del ejemplar de anulación: lo genera la pantalla y lo repite en cada reintento. */
  ejemplarNuevoId: identificador,
  motivo: texto,
  /** La caja abierta de donde sale la devolución, solo con un ticket COBRADO (VFCP-9). Del navegador viaja SOLO la caja: el servidor calcula qué se devuelve y por qué medio. */
  cajaId: identificador.optional(),
  /** DEC-VEN-120: devolver por otro medio. Viaja de qué par (medio, cuenta) a cuál; nunca importes. */
  cambiosDeMedio: z
    .array(z.strictObject({ de: parDeCobro, a: parDeCobro }))
    .max(10)
    .optional(),
});

export type EntradaWebDeAnularElTicket = Readonly<z.output<typeof formaDeAnular>>;

export function entradaDeAnularElTicket(
  crudo: unknown,
): Resultado<EntradaWebDeAnularElTicket, ErrorDeEntrada> {
  return leer(formaDeAnular, crudo);
}

/** Del navegador solo viaja el ticket: el ancho del papel (80 mm) y la sucursal los decide el servidor. */
const formaDelPapel = z.strictObject({ ticketId: identificador });

export function entradaDeDocumentoDelTicket(
  crudo: unknown,
): Resultado<Readonly<{ ticketId: string }>, ErrorDeEntrada> {
  return leer(formaDelPapel, crudo);
}

const formaDeVentaDeLaCuenta = z.strictObject({ cuentaId: identificador });

export function entradaDeVentaDeLaCuenta(
  crudo: unknown,
): Resultado<Readonly<{ cuentaId: string }>, ErrorDeEntrada> {
  return leer(formaDeVentaDeLaCuenta, crudo);
}

const formaDeOpciones = z.strictObject({ cajaId: identificador });

export function entradaDeOpcionesDeCobro(
  crudo: unknown,
): Resultado<Readonly<{ cajaId: string }>, ErrorDeEntrada> {
  return leer(formaDeOpciones, crudo);
}

const formaDeFichaDelTicket = z.strictObject({ ticketId: identificador });

/** La ficha de un ticket del día: solo el id del ticket; la empresa y la persona salen del contexto del servidor. */
export function entradaDeFichaDelTicket(
  crudo: unknown,
): Resultado<Readonly<{ ticketId: string }>, ErrorDeEntrada> {
  return leer(formaDeFichaDelTicket, crudo);
}

/**
 * La frontera de «Cobrar la mesa» (SAL-D): la cuenta que ya existe (la de la mesa) y lo que se cobra; NO viajan las líneas (las lee el servidor de la cuenta) ni la sucursal (la fija el servidor). El esquema es
 * estricto: una clave de más, por ejemplo una propina o una línea, rechaza el pedido entero (sin propina, D152).
 */
export type EntradaWebDeCobrarLaMesa = Readonly<
  Omit<z.output<typeof formaDeCobrarLaMesa>, "cobros"> & {
    cobros: EntradaWebDeCobrarLaVenta["cobros"];
  }
>;

export function entradaDeCobrarLaMesa(
  crudo: unknown,
): Resultado<EntradaWebDeCobrarLaMesa, ErrorDeEntrada> {
  return leer(formaDeCobrarLaMesa, crudo);
}

/**
 * La frontera de «Vender a cuenta corriente» desde el mostrador (CC-5 B1b): lo mismo que cobrar la venta rápida (cuenta, ejemplar, líneas, total que vio quien vende) más el CLIENTE, y sin caja ni cobros (no entra
 * plata a la caja). Lista de permitidos estricta: NO hay campo de aprobación del exceso (en la primera etapa ninguna pantalla aprueba: con el límite pasado el servidor rechaza), ni sucursal, ni empresa. La
 * `claveIdempotencia` la agrega el envío de la hoja a todo pedido; se acepta y NO se usa: la identidad de la venta es su `cuentaId` con su `ejemplarId` (repetir devuelve el mismo ticket).
 */
const formaDeVenderACuenta = z.strictObject({
  claveIdempotencia: texto,
  cuentaId: identificador,
  ejemplarId: identificador,
  clienteId: identificador,
  lineas: z.array(linea),
  totalEsperado: importe,
  excesoConfirmado: importe.optional(),
  confirmaciones: z.array(texto).optional(),
});

const formaDeCerrarLaMesaACuenta = z.strictObject({
  claveIdempotencia: texto,
  cuentaId: identificador,
  ejemplarId: identificador,
  clienteId: identificador,
  totalEsperado: importe,
  excesoConfirmado: importe.optional(),
  confirmaciones: z.array(texto).optional(),
});

// Cargar a la habitación: lo mismo que a cuenta, con la ESTADÍA en vez del cliente.
// Solo acá una línea puede traer `importeCambiado` (DEC-VEN-196): en el resto de las ventas el esquema estricto rechaza la clave.
const lineaParaLaHabitacion = z.union([
  lineaDeProducto.extend({ importeCambiado: decimal.optional() }),
  lineaDePromocion,
]);
const formaDeVenderALaHabitacion = formaDeVenderACuenta
  .omit({ clienteId: true, excesoConfirmado: true })
  .extend({ estadiaId: identificador, lineas: z.array(lineaParaLaHabitacion) });
const formaDeCerrarLaMesaALaHabitacion = formaDeCerrarLaMesaACuenta
  .omit({ clienteId: true, excesoConfirmado: true })
  .extend({ estadiaId: identificador });

type LineaWebDeLaVenta = EntradaWebDeCobrarLaVenta["lineas"][number];
export type EntradaWebDeVenderALaHabitacion = Readonly<
  Omit<EntradaWebDeVenderACuenta, "clienteId" | "excesoConfirmado" | "lineas"> & {
    estadiaId: string;
    lineas: readonly (LineaWebDeLaVenta & Readonly<{ importeCambiado?: string | undefined }>)[];
  }
>;
export type EntradaWebDeCerrarLaMesaALaHabitacion = Readonly<
  Omit<EntradaWebDeCerrarLaMesaACuenta, "clienteId" | "excesoConfirmado"> & { estadiaId: string }
>;

export function entradaDeVenderALaHabitacion(
  crudo: unknown,
): Resultado<EntradaWebDeVenderALaHabitacion, ErrorDeEntrada> {
  return leer(formaDeVenderALaHabitacion, crudo);
}

export function entradaDeCerrarLaMesaALaHabitacion(
  crudo: unknown,
): Resultado<EntradaWebDeCerrarLaMesaALaHabitacion, ErrorDeEntrada> {
  return leer(formaDeCerrarLaMesaALaHabitacion, crudo);
}

/** La sucursal de trabajo (la pone el servidor): sin ninguna, el pedido no vale. */
export function entradaDeLaSucursalDeTrabajo(crudo: unknown): Resultado<string, ErrorDeEntrada> {
  return leer(identificador, crudo);
}

export type EntradaWebDeVenderACuenta = Readonly<
  Omit<EntradaWebDeCobrarLaVenta, "claveIdempotencia" | "cajaId" | "cobros"> & {
    clienteId: string;
    excesoConfirmado?: Readonly<{ moneda: string; monto: string }> | undefined;
  }
>;

export type EntradaWebDeCerrarLaMesaACuenta = Readonly<{
  cuentaId: string;
  ejemplarId: string;
  clienteId: string;
  totalEsperado: Readonly<{ moneda: string; monto: string }>;
  excesoConfirmado?: Readonly<{ moneda: string; monto: string }> | undefined;
  confirmaciones?: readonly string[] | undefined;
}>;

export function entradaDeVenderACuenta(
  crudo: unknown,
): Resultado<EntradaWebDeVenderACuenta, ErrorDeEntrada> {
  return leer(formaDeVenderACuenta, crudo);
}

export function entradaDeCerrarLaMesaACuenta(
  crudo: unknown,
): Resultado<EntradaWebDeCerrarLaMesaACuenta, ErrorDeEntrada> {
  return leer(formaDeCerrarLaMesaACuenta, crudo);
}
