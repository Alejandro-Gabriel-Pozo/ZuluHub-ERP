import { z } from "zod";
import { DENOMINACIONES_DE_BILLETES } from "../modulos/caja/publico";
import type { ImporteJson } from "../primitivas/dinero/importe";
import { ARS } from "../primitivas/dinero/moneda";
import { ok, type Resultado } from "../primitivas/resultado/resultado";
import {
  decimal,
  entero,
  identificador,
  leer,
  texto,
  type ErrorDeEntrada,
} from "./entradas-de-facturacion-lectura";

/**
 * La frontera de «Contar» y «Cerrar caja» (con el conteo ciego): lo contado, lo declarado y el cierre. Mismas reglas que el resto de la caja (`entradas-de-sesion-de-caja.ts`, que reexporta esto): la empresa, la
 * persona y la sucursal no se leen del pedido y el dinero llega como texto decimal sin signo.
 */

/** Un importe de formulario sin signo: dígitos y, si hay, un punto con decimales. El largo, el tope y los decimales válidos los decide el dominio. */
export const montoDeLaPantalla = decimal.regex(/^[0-9]+(\.[0-9]+)?$/);

/** Una línea por (medio, cuenta): el dominio rechaza la repetida y la que no es de la caja; esta cota solo evita un pedido desmesurado. */
const MAXIMO_DE_LINEAS_DECLARADAS = 100;

export const textoOpcional = texto
  .nullable()
  .optional()
  .transform((valor) =>
    valor === undefined || valor === null || valor.trim() === "" ? null : valor,
  );

const formaDeSesion = z.object({ sesionId: identificador });
const formaDeCierre = z.object({
  sesionId: identificador,
  /** `null`: no contó el efectivo (el dominio lo rechaza: el efectivo se cuenta siempre). */
  conteo: z
    .object({
      billetes: z
        .array(z.object({ denominacion: entero, cantidad: entero }))
        .max(DENOMINACIONES_DE_BILLETES.length),
      /** Vacía es «sin monedas»: la pantalla suma lo no escrito como cero (maqueta `caja.html`, `efCents`). */
      monedas: z
        .union([montoDeLaPantalla, z.literal("")])
        .transform((valor) => (valor === "" ? "0.00" : valor)),
    })
    .nullable(),
  otros: z
    .array(
      z.object({
        medioDePagoId: identificador,
        cuentaDeCobroId: identificador.nullable(),
        contado: montoDeLaPantalla,
      }),
    )
    .max(MAXIMO_DE_LINEAS_DECLARADAS),
  conformeGeneral: z.boolean(),
  observacion: textoOpcional,
});
/** «Confirmar conteo» (conteo ciego): sin «conforme» ni observación, con la clave del toque y cuántos conteos había en la pantalla. */
const formaDeDeclaracion = formaDeCierre
  .pick({ sesionId: true, conteo: true, otros: true })
  .extend({
    intento: identificador,
    declaracionesVistas: entero,
  });
/** «Volver» o «Cancelar cierre»: la sesión y, si había algo escrito, lo contado hasta ahí (queda en la auditoría; DEC-CAJ-176). */
const formaDeCancelacion = formaDeSesion.extend({
  contado: formaDeCierre.pick({ conteo: true, otros: true }).optional(),
});
/** Un importe en pesos: la moneda la fija esta capa (ARS), nunca el navegador. */
export const enPesos = (monto: string): ImporteJson => ({ moneda: ARS, monto });

export type EntradaWebDeCancelacionDeCierre = z.infer<typeof formaDeCancelacion>;
export type EntradaWebDeCierreDeCaja = Readonly<{
  sesionId: string;
  conteo: Readonly<{
    billetes: readonly Readonly<{ denominacion: number; cantidad: number }>[];
    monedas: ImporteJson;
  }> | null;
  otros: readonly Readonly<{
    medioDePagoId: string;
    cuentaDeCobroId: string | null;
    contado: ImporteJson;
  }>[];
  conformeGeneral: boolean;
  observacion: string | null;
}>;
export type EntradaWebDeDeclaracionDeConteo = Readonly<
  Pick<EntradaWebDeCierreDeCaja, "sesionId" | "conteo" | "otros"> & {
    intento: string;
    declaracionesVistas: number;
  }
>;
export function entradaDeCancelacionDeCierre(
  crudo: unknown,
): Resultado<EntradaWebDeCancelacionDeCierre, ErrorDeEntrada> {
  return leer(formaDeCancelacion, crudo);
}

export function entradaDeCierreDeCaja(
  crudo: unknown,
): Resultado<EntradaWebDeCierreDeCaja, ErrorDeEntrada> {
  const forma = leer(formaDeCierre, crudo);
  if (!forma.ok) return forma;
  const { sesionId, conteo, otros, conformeGeneral, observacion } = forma.valor;
  return ok({
    sesionId,
    conteo:
      conteo === null ? null : { billetes: conteo.billetes, monedas: enPesos(conteo.monedas) },
    otros: otros.map((o) => ({
      medioDePagoId: o.medioDePagoId,
      cuentaDeCobroId: o.cuentaDeCobroId,
      contado: enPesos(o.contado),
    })),
    conformeGeneral,
    observacion,
  });
}

export function entradaDeDeclaracionDeConteo(
  crudo: unknown,
): Resultado<EntradaWebDeDeclaracionDeConteo, ErrorDeEntrada> {
  const forma = leer(formaDeDeclaracion, crudo);
  if (!forma.ok) return forma;
  const { sesionId, conteo, otros, intento, declaracionesVistas } = forma.valor;
  return ok({
    sesionId,
    intento,
    declaracionesVistas,
    conteo:
      conteo === null ? null : { billetes: conteo.billetes, monedas: enPesos(conteo.monedas) },
    otros: otros.map((o) => ({
      medioDePagoId: o.medioDePagoId,
      cuentaDeCobroId: o.cuentaDeCobroId,
      contado: enPesos(o.contado),
    })),
  });
}
