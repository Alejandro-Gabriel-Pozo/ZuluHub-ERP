import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../../src/capacidades/vocabulario/vocabulario";

/**
 * Los datos del emisor que la hoja y el ticket dibujan bajo el nombre, en su orden (DEC-FIS-052, dueño, 15/12/2026, maqueta de factura aprobada):
 * razón social, DOMICILIO UNA SOLA VEZ si el del punto de venta es el comercial (se comparan los textos congelados al emitir, sin espacios
 * de más ni sangrías; si difieren en cualquier otra cosa salen los dos, el lado seguro) y condición frente al IVA. Aparte de
 * `modelo-de-la-hoja.ts`, que está en el tope de 400 líneas.
 * Previene: la misma dirección impresa dos veces en el encabezado. Chequeo: `test/web/impresion-mapeo.test.ts` y `hoja-a4.test.tsx`.
 */

type EmisorParaLaHoja = Readonly<{
  razonSocial: string;
  domicilioFiscal: string;
  domicilioDelPuntoDeVenta: string;
}>;

const sinEspaciosDeMas = (domicilio: string): string => domicilio.trim().replace(/\s+/g, " ");

export function filasDelEmisor(
  d: DiccionarioResuelto,
  emisor: EmisorParaLaHoja,
  condicionIva: string,
): readonly Readonly<{ rotulo: string; valor: string }>[] {
  const mismoDomicilio =
    sinEspaciosDeMas(emisor.domicilioFiscal) === sinEspaciosDeMas(emisor.domicilioDelPuntoDeVenta);
  return [
    { rotulo: texto(d, "fiscal.pantalla.config_df_razon_social"), valor: emisor.razonSocial },
    {
      rotulo: texto(d, "fiscal.pantalla.imprimir_domicilio_comercial"),
      valor: emisor.domicilioFiscal,
    },
    ...(mismoDomicilio
      ? []
      : [
          {
            rotulo: texto(d, "fiscal.pantalla.config_pv_domicilio"),
            valor: emisor.domicilioDelPuntoDeVenta,
          },
        ]),
    { rotulo: texto(d, "fiscal.pantalla.config_df_condicion_iva"), valor: condicionIva },
  ];
}
