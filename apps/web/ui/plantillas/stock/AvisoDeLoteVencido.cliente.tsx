"use client";

import type { CodigoDeStock } from "../../../../../src/capacidades/experiencia/respuesta-de-stock";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { Boton } from "../../componentes/Boton.cliente";
import { BotonDeEnvio } from "../../patrones/BotonDeEnvio.cliente";
import { Superposicion } from "../../patrones/Superposicion";
import estilosDeCobrar from "../cobrar/Cobrar.module.css";

/** El título del aviso si la respuesta es la de mercadería ya vencida; `null` si no. */
export function tituloDeLoteVencido(
  error:
    Readonly<{ codigo: string; parametros?: Readonly<Record<string, string>> }> | null | undefined,
): string | null {
  return error?.codigo === ("STOCK_LOTE_VENCIDO_AVISA" satisfies CodigoDeStock)
    ? texto({}, "stock.lote_vencido.titulo", { fecha: error.parametros?.["fecha"] ?? "" })
    : null;
}

/**
 * «Este lote venció el …» (DEC-STK-036): va DENTRO del formulario de la entrada. «Cargar igual» reenvía el mismo formulario (la misma clave: no duplica) con `confirmarVencido`, que solo existe mientras
 * el aviso está abierto; «Corregir la fecha» (o Escape) lo cierra sin mandar nada.
 */
export function AvisoDeLoteVencido({
  titulo,
  alCorregir,
}: Readonly<{ titulo: string; alCorregir: () => void }>) {
  return (
    <Superposicion
      abierta
      titulo={titulo}
      proposito="confirmar"
      alCerrar={alCorregir}
      cerrable
      etiquetaDeCerrar={texto({}, "catalogo.accion.cancelar")}
    >
      <input type="hidden" name="confirmarVencido" value="1" />
      <div className={estilosDeCobrar["cuerpo"]}>
        <p>{texto({}, "stock.lote_vencido.detalle")}</p>
        <div className={estilosDeCobrar["acciones"]}>
          <Boton variante="secundaria" ancho="completo" alTocar={alCorregir}>
            {texto({}, "stock.lote_vencido.corregir")}
          </Boton>
          <BotonDeEnvio ancho="completo">{texto({}, "stock.lote_vencido.cargar")}</BotonDeEnvio>
        </div>
      </div>
    </Superposicion>
  );
}
