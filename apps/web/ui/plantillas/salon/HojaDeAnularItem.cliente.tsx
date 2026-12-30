"use client";

import { useId, useState } from "react";
import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { CampoNumero } from "../../componentes/CampoNumero";
import { OpcionesExcluyentes } from "../../componentes/OpcionesExcluyentes";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import { Superposicion } from "../../patrones/Superposicion";
import { limitarElTexto } from "../caja/modelo-de-la-caja";
import { Texto } from "../../primitivas/Texto";
import { REGLA_DE_MEDIDA } from "../venta/ControlDeCantidad.cliente";
import estilos from "./PantallaDeLaMesa.module.css";

/** Lo que la hoja pide anular. `destino`: qué pasó con el producto; vacío cuando no se preguntó (la parte de un plato que se sigue haciendo: el servidor lo registra como `NO_APLICA`). */
export type PedidoDeAnular = Readonly<{
  lineaId: string;
  cantidad: string;
  motivo: string;
  destino: string;
}>;

export type PropsDeHojaDeAnularItem = Readonly<{
  /** El plato que se anula: su nombre («2 × Milanesa») y su cantidad enviada, como texto decimal. */
  plato: Readonly<{ id: string; nombre: string; cantidad: string }>;
  /** La parte de un plato compartido: se anula entera (sin campo de cantidad) y se avisa (`textos.parteQuedaSinCobrar`) antes de confirmar. */
  compartida?: boolean;
  /** `false` solo con la parte de un plato que se sigue haciendo; con la última parte en pie se pregunta como con cualquier plato. */
  preguntarQuePaso?: boolean;
  textos: Readonly<{
    anular: string;
    motivo: string;
    cantidad: string;
    cancelar: string;
    cerrar: string;
    parteQuedaSinCobrar?: string;
    quePaso: string;
    volvio: string;
    sePerdio: string;
  }>;
  largoMaximoDelMotivo: number;
  /** Hay un pedido en vuelo: la hoja no se cierra ni se manda otra vez. */
  ocupado: boolean;
  /** El rechazo del servidor (el genérico, por ejemplo), dentro de la hoja: la pantalla de atrás queda inerte. */
  error: ErrorPublico | null;
  alAnular: (pedido: PedidoDeAnular) => void;
  alCancelar: () => void;
}>;

/**
 * Anular un ítem ya enviado (SAL-C, S6; maqueta `salon.html`, decisión 155): la cantidad (la enviada por defecto; menos es una anulación parcial) y el motivo, que es OBLIGATORIO. «Anular» queda apagado mientras falte el motivo o la
 * cantidad (el propio control dice qué falta; no hay un aviso aparte). La cantidad viaja como texto decimal; que no supere lo enviado, que el motivo valga y el permiso los decide el servidor, que devuelve el genérico. Qué pasó con el producto se elige siempre (plan B, 25/12/2026). Sin textos propios.
 */
export function HojaDeAnularItem({
  plato,
  compartida = false,
  preguntarQuePaso = true,
  textos,
  ocupado,
  error,
  largoMaximoDelMotivo,
  alAnular,
  alCancelar,
}: PropsDeHojaDeAnularItem) {
  const [cantidad, setCantidad] = useState(plato.cantidad);
  const [motivo, setMotivo] = useState("");
  const [destino, setDestino] = useState("");
  const idDeLaPregunta = useId();
  const falta = cantidad === "" || motivo.trim() === "" || (preguntarQuePaso && destino === "");
  return (
    <Superposicion
      abierta
      titulo={`${textos.anular}: ${plato.nombre}`}
      proposito="confirmar"
      alCerrar={alCancelar}
      cerrable={!ocupado}
      etiquetaDeCerrar={textos.cerrar}
    >
      <div className={estilos["hoja"]}>
        {compartida ? (
          <Texto>{textos.parteQuedaSinCobrar}</Texto>
        ) : (
          <CampoNumero
            dato="cantidad-de-venta"
            etiqueta={textos.cantidad}
            valor={cantidad}
            alCambiar={setCantidad}
            regla={REGLA_DE_MEDIDA}
            deshabilitado={ocupado}
          />
        )}
        <Campo
          dato="motivo-de-anulacion"
          etiqueta={textos.motivo}
          autoComplete="off"
          valor={motivo}
          alCambiar={(valor) => {
            setMotivo(limitarElTexto(valor, largoMaximoDelMotivo));
          }}
          deshabilitado={ocupado}
        />
        {!preguntarQuePaso ? null : (
          <div className={estilos["pregunta"]} role="radiogroup" aria-labelledby={idDeLaPregunta}>
            {/* El mismo aspecto de rótulo que «Cantidad» y «Motivo» (`CajaDeCampo`). */}
            <span id={idDeLaPregunta} className={estilos["rotuloDeLaPregunta"]}>
              {textos.quePaso}
            </span>
            <OpcionesExcluyentes
              dato="destino-de-lo-anulado"
              nombre={idDeLaPregunta}
              valor={destino}
              alCambiar={setDestino}
              apagado={ocupado}
              opciones={[
                { valor: "VOLVIO_O_NO_SE_PREPARO", etiqueta: textos.volvio },
                { valor: "SE_PERDIO", etiqueta: textos.sePerdio },
              ]}
            />
          </div>
        )}
        {error === null ? null : <ErrorDeRespuesta error={error} />}
        <div className={estilos["acciones"]}>
          <Boton variante="secundaria" deshabilitado={ocupado} alTocar={alCancelar}>
            {textos.cancelar}
          </Boton>
          <Boton
            variante="peligro"
            deshabilitado={falta}
            enviando={ocupado}
            alTocar={() => {
              alAnular({
                lineaId: plato.id,
                cantidad,
                motivo: motivo.trim(),
                destino: preguntarQuePaso ? destino : "",
              });
            }}
          >
            {textos.anular}
          </Boton>
        </div>
      </div>
    </Superposicion>
  );
}
