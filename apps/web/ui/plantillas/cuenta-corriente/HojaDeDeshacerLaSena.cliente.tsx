"use client";

import { useRef } from "react";
import {
  errorDeCodigo,
  type ErrorPublico,
  type Respuesta,
} from "../../../../../src/capacidades/experiencia/respuesta";
import { Aviso } from "../../componentes/Aviso";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import {
  HojaDeAccionConMotivo,
  type ResultadoDeHoja,
} from "../../patrones/HojaDeAccionConMotivo.cliente";
import { formatearImporte } from "../../patrones/formato-fiscal";
import { Texto } from "../../primitivas/Texto";
import { nombreDeLaSena, pedidoDeDeshacerSena, type SenaAplicada } from "./modelo-de-saldo-a-favor";
import type { TextosDeSaldoAFavor } from "./textos-de-saldo-a-favor";

type Hecho = Readonly<{ yaExistia: boolean }>;

/**
 * «Deshacer» una seña aplicada: dice cuál y cuánto, avisa que no tiene vuelta, pide el motivo y no se vuelve a tocar mientras envía. La clave del intento se fija al montar el renglón: un doble toque o
 * un reintento deshace UNA sola vez. Sin permiso, o con una nota de crédito en la factura, el botón sale apagado diciendo por qué. El servidor decide siempre.
 */
export function HojaDeDeshacerLaSena({
  sena,
  textos,
  puede,
  motivoSinPermiso,
  sinConexion,
  deshacer,
  alCambiarPorOtro,
}: Readonly<{
  sena: SenaAplicada;
  textos: TextosDeSaldoAFavor;
  puede: boolean;
  motivoSinPermiso: string | null;
  sinConexion: string;
  deshacer: (pedido: unknown) => Promise<Respuesta<Hecho>>;
  /** Otra persona ya cambió la seña: el aviso queda arriba de la tabla, aunque este renglón desaparezca. */
  alCambiarPorOtro: (error: ErrorPublico) => void;
}>) {
  const clave = useRef<string | null>(null);

  if (!puede || sena.conNotaDeCredito) {
    return (
      <Boton
        variante="secundaria"
        deshabilitado
        motivo={puede ? textos.conNota : (motivoSinPermiso ?? undefined)}
      >
        {textos.deshacer}
      </Boton>
    );
  }

  async function accion(_previo: ResultadoDeHoja, datos: FormData): Promise<ResultadoDeHoja> {
    clave.current ??= crypto.randomUUID();
    const motivo = datos.get("motivo");
    let r: Respuesta<Hecho>;
    try {
      r = await deshacer({
        claveIdempotencia: clave.current,
        ...pedidoDeDeshacerSena(sena, typeof motivo === "string" ? motivo : ""),
      });
    } catch {
      // Sin respuesta (se cortó la red) no se sabe si entró: la ventana queda con lo escrito y el reintento lleva la misma clave, que no deshace dos veces.
      return { estado: "ERROR", error: errorDeCodigo("NO_DISPONIBLE") };
    }
    if (r.ok) return { estado: "HECHO", ruta: window.location.href };
    if (r.error.codigo === "RESERVAS_SENA_APLICADA_CAMBIO") alCambiarPorOtro(r.error);
    return { estado: "ERROR", error: r.error };
  }

  return (
    <HojaDeAccionConMotivo
      accion={accion}
      inicial={{ estado: "INICIAL" }}
      botonDeAbrir={textos.deshacer}
      botonDeConfirmar={textos.deshacer}
      varianteDeAbrir="secundaria"
      titulo={textos.deshacer}
      textos={{ cancelar: textos.cancelar, cerrar: textos.cerrar }}
      sinConexion={sinConexion}
      campo={({ valor, alCambiar }) => (
        <>
          <Texto>{`${nombreDeLaSena(sena, textos)} · ${formatearImporte(sena.importe.monto)}`}</Texto>
          <Aviso tono="aviso">{textos.sinVuelta}</Aviso>
          <Campo
            dato="motivo-de-sena-deshecha"
            etiqueta={textos.motivoDeLaSena}
            nombre="motivo"
            valor={valor}
            alCambiar={alCambiar}
          />
        </>
      )}
    />
  );
}
