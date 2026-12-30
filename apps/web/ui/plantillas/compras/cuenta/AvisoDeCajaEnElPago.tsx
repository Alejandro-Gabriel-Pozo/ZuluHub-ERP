import { ErrorDeRespuesta } from "../../../patrones/ErrorDeRespuesta";
import {
  CODIGO_DE_AVISO_DE_EFECTIVO,
  useAvisoDeEfectivoNegativo,
  type AvisoDeEfectivoNegativo,
} from "../../caja/efectivo-negativo";
import { ErrorDelPago } from "./ErrorDelPago";
import type { ResultadoDeCuenta } from "./resultado-de-cuenta";

/** El aviso de la caja en negativo al pagar en efectivo desde la cuenta del proveedor (DEC-CAJ-169): el de Caja, leído del resultado de esta acción. */
export function useAvisoDeCajaEnElPago(resultado: ResultadoDeCuenta, loEscrito: unknown) {
  const error = resultado.estado === "ERROR" ? resultado.error : null;
  const aviso = useAvisoDeEfectivoNegativo(error, loEscrito);
  return { aviso, esElDeCaja: error?.codigo === CODIGO_DE_AVISO_DE_EFECTIVO };
}

/** El rechazo del pago; si es el de la caja, con su indicación. */
export function RechazoDelPago({
  resultado,
  aviso,
  esElDeCaja,
}: Readonly<{
  resultado: ResultadoDeCuenta;
  aviso: AvisoDeEfectivoNegativo;
  esElDeCaja: boolean;
}>) {
  if (!esElDeCaja) return <ErrorDelPago resultado={resultado} />;
  return (
    <>
      {aviso.rechazo === null ? null : <ErrorDeRespuesta error={aviso.rechazo} />}
      {aviso.indicacion}
    </>
  );
}
