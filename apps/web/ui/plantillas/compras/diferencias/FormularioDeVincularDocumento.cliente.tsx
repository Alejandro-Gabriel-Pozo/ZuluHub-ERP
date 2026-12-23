"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Selector } from "../../../componentes/Selector";
import { BotonDeEnvio } from "../../../patrones/BotonDeEnvio.cliente";
import { ProveedorDeEnvioDeFormulario } from "../../../patrones/EnvioDeFormulario.cliente";
import { ErrorDeRespuesta } from "../../../patrones/ErrorDeRespuesta";
import { sinReiniciar } from "../../../patrones/sin-reinicio";
import { Pila } from "../../../primitivas/Pila";
import type { ResultadoDeResolver } from "./HojaDeResolverDiferencia.cliente";

type Props = Readonly<{
  /** La acción con la diferencia ya ligada (`.bind`). */
  accion: (previo: ResultadoDeResolver, datos: FormData) => Promise<ResultadoDeResolver>;
  opciones: readonly Readonly<{ valor: string; etiqueta: string }>[];
  textos: Readonly<{ vincular: string; sinElegir: string }>;
}>;

const INICIAL: ResultadoDeResolver = { estado: "INICIAL" };

/**
 * «Vincular documento»: se elige uno y se vincula; el importe lo calcula el servidor. La clave nace una vez por formulario abierto, así que un doble toque o un reintento es el MISMO vínculo. Sin nada elegido el navegador no lo envía.
 */
export function FormularioDeVincularDocumento({ accion, opciones, textos }: Props) {
  const [documento, setDocumento] = useState("");
  const [clave, setClave] = useState("");
  const [resultado, enviar, enviando] = useActionState(accion, INICIAL);
  const router = useRouter();
  const ruta = resultado.estado === "HECHO" ? resultado.ruta : null;
  const huboError = resultado.estado === "ERROR";
  useEffect(() => {
    setClave(crypto.randomUUID());
  }, []);
  useEffect(() => {
    // Con lo vinculado cambia lo que falta: la página se carga de nuevo (y con ella la clave).
    if (ruta !== null) window.location.assign(ruta);
  }, [ruta]);
  useEffect(() => {
    if (huboError) router.refresh();
  }, [huboError, resultado, router]);
  return (
    <form action={enviar} onReset={sinReiniciar}>
      <ProveedorDeEnvioDeFormulario value={enviando || ruta !== null}>
        <Pila separacion={3}>
          <input type="hidden" name="clave" value={clave} />
          <Selector
            dato="documento-de-la-diferencia"
            etiqueta={textos.vincular}
            nombre="documento"
            valor={documento}
            alCambiar={setDocumento}
            textoDeElegir={textos.sinElegir}
            opciones={opciones}
            requerido
          />
          {resultado.estado === "ERROR" ? <ErrorDeRespuesta error={resultado.error} /> : null}
          <BotonDeEnvio>{textos.vincular}</BotonDeEnvio>
        </Pila>
      </ProveedorDeEnvioDeFormulario>
    </form>
  );
}
