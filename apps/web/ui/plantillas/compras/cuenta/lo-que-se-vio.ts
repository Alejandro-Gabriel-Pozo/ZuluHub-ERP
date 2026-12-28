import { formatearImporte } from "../../../patrones/formato-fiscal";
import type { ResultadoDeCuenta } from "./resultado-de-cuenta";
import type { FacturaAbiertaParaElegir } from "./modelo-de-cuenta";

const AVISO_DE_OTRO_PAGO = "COMPRAS_OTRO_PAGO_REGISTRADO";

export const esElAvisoDeOtroPago = (resultado: ResultadoDeCuenta): boolean =>
  resultado.estado === "ERROR" && resultado.error.codigo === AVISO_DE_OTRO_PAGO;

type ErrorDeCuenta = Extract<ResultadoDeCuenta, { estado: "ERROR" }>["error"];

/** El importe del aviso llega como texto decimal («1000.00») y se muestra como el resto de la pantalla («1.000,00»). */
export const conImporteLegible = (error: ErrorDeCuenta): ErrorDeCuenta =>
  error.codigo === AVISO_DE_OTRO_PAGO
    ? {
        ...error,
        // El texto aprobado ya trae el «$».
        parametros: {
          importe: formatearImporte(String(error.parametros?.["importe"])).replace("$ ", ""),
        },
      }
    : error;

/**
 * Suma al envío de «Pagar a cuenta» qué mostraba la pantalla de cada factura. Después del aviso de otro pago, el mismo «Guardar» registra igual.
 * No pisa lo que ya viaja: un reintento manda exactamente lo mismo que el primer envío.
 */
export const conLoQueSeVio =
  (
    accion: (previo: ResultadoDeCuenta, datos: FormData) => Promise<ResultadoDeCuenta>,
    facturas: readonly FacturaAbiertaParaElegir[],
  ) =>
  (previo: ResultadoDeCuenta, datos: FormData): Promise<ResultadoDeCuenta> => {
    for (const f of facturas) {
      const campo = `visto:${f.comprobanteId}`;
      if (!datos.has(campo))
        datos.set(campo, `${f.pendiente}|${(f.pagosImputados ?? []).join(",")}`);
    }
    if (esElAvisoDeOtroPago(previo)) datos.set("registrarIgual", "SI");
    return accion(previo, datos);
  };
