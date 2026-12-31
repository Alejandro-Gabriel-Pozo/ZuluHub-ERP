"use client";

import type {
  ErrorPublico,
  CodigoPublico,
} from "../../../../../src/capacidades/experiencia/respuesta";
import { Boton } from "../../componentes/Boton.cliente";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import { formatearImporte } from "../../patrones/formato-fiscal";
import estilos from "./Cobrar.module.css";
import { pideConfirmarElNegativo } from "./confirmaciones-de-la-venta";
import { nombreDelMedio, type MedioParaCobrar, type PagoEnEdicion } from "./modelo-de-cobro";
import type { TextosDeCobrar } from "./textos-de-cobrar";

export type PropsDeRechazoDelCobro = Readonly<{
  rechazo: ErrorPublico;
  textos: Pick<TextosDeCobrar, "confirmar" | "cancelar">;
  /** Se puede mandar ahora (hay conexión y no hay un envío en curso). */
  puedeEnviar: boolean;
  /** «Confirmar»: reenvía el MISMO pedido (mismos ids de la venta) confirmando que va a quedar en negativo. */
  alConfirmar: () => void;
  /** «Cancelar»: vuelve al cobro sin cobrar. */
  alCancelar: () => void;
}>;

/**
 * Un rechazo del cobro que no es el genérico (DEC-STK-011). Si es el aviso de existencia negativa, lo muestra con «Confirmar» y «Cancelar» (textos ya aprobados de la venta a $ 0); «Cobrar» solo nunca confirma: el
 * servidor vuelve a avisar. Cualquier otro rechazo se muestra tal cual.
 */
export function RechazoDelCobro({
  rechazo,
  textos,
  puedeEnviar,
  alConfirmar,
  alCancelar,
}: PropsDeRechazoDelCobro) {
  return (
    <ErrorDeRespuesta
      error={rechazo}
      accion={
        pideConfirmarElNegativo(rechazo) ? (
          <>
            <Boton alTocar={alConfirmar} deshabilitado={!puedeEnviar}>
              {textos.confirmar}
            </Boton>
            <Boton variante="secundaria" alTocar={alCancelar}>
              {textos.cancelar}
            </Boton>
          </>
        ) : undefined
      }
    />
  );
}

/** El resumen de lo que se iba a cobrar, bajo «No se pudo cobrar»: el total y una línea por medio con su importe, tal como estaba escrito. */
export function ResumenDelCobro({
  textos,
  total,
  pagos,
  medios,
}: Readonly<{
  textos: Pick<TextosDeCobrar, "total">;
  total: Readonly<{ moneda: string; monto: string }>;
  pagos: readonly PagoEnEdicion[];
  medios: readonly MedioParaCobrar[];
}>) {
  return (
    <ul className={estilos["resumen"]}>
      <li>
        <strong>{textos.total}</strong>
        <strong>{formatearImporte(total.monto)}</strong>
      </li>
      {pagos.map((pago) => {
        const medio = medios.find((m) => m.id === pago.medioId);
        return (
          <li key={pago.clave}>
            <span>{medio === undefined ? "" : nombreDelMedio(medio)}</span>
            <span>{formatearImporte(pago.importe)}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** El genérico al que el servidor traduce todo rechazo de negocio del cobro (`errores-de-cobrar.ts`): el único que la maqueta dibuja como «No se pudo cobrar». */
export const esElRechazoGenerico = (error: ErrorPublico): boolean =>
  error.codigo === ("CAJA_ACCION_NO_PERMITIDA" satisfies CodigoPublico);
