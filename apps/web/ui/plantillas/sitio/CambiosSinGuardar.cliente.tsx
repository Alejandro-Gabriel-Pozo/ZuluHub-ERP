"use client";

import {
  createContext,
  useActionState,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";
import { Aviso } from "../../componentes/Aviso";
import { Boton } from "../../componentes/Boton.cliente";
import { BotonDeEnvio } from "../../patrones/BotonDeEnvio.cliente";
import { ProveedorDeEnvioDeFormulario } from "../../patrones/EnvioDeFormulario.cliente";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { sinReiniciar } from "../../patrones/sin-reinicio";
import { Pila } from "../../primitivas/Pila";
import { Texto } from "../../primitivas/Texto";

/**
 * Lo que se comparte entre el formulario de «Sitio» y sus botones sueltos (publicar, tipos de habitación): si hay algo escrito sin guardar, y si un botón ya está
 * avisando que otra persona cambió el sitio (entonces el formulario no repite el aviso: uno solo).
 */
type CualBoton = "publicar" | "alojamiento";
const Cambios = createContext<
  Readonly<{
    hay: boolean;
    avisar: (hay: boolean) => void;
    botonAvisa: boolean;
    avisaElBoton: (boton: CualBoton, avisa: boolean) => void;
  }>
>({ hay: false, avisar: () => undefined, botonAvisa: false, avisaElBoton: () => undefined });

export function SeguirLosCambios({ children }: Readonly<{ children: ReactNode }>) {
  const [hay, avisar] = useState(false);
  const [avisos, setAvisos] = useState({ publicar: false, alojamiento: false });
  const avisaElBoton = useCallback((boton: CualBoton, avisa: boolean) => {
    setAvisos((a) => (a[boton] === avisa ? a : { ...a, [boton]: avisa }));
  }, []);
  const botonAvisa = avisos.publicar || avisos.alojamiento;
  return <Cambios value={{ hay, avisar, botonAvisa, avisaElBoton }}>{children}</Cambios>;
}

/** El formulario dice si hay cambios pendientes y se entera de si un botón ya está avisando. */
export function useAvisarSiHayCambios(hay: boolean): boolean {
  const { avisar, botonAvisa } = useContext(Cambios);
  useEffect(() => {
    avisar(hay);
  }, [hay, avisar]);
  return botonAvisa;
}

/**
 * Publicar muestra afuera lo GUARDADO. Con algo escrito sin guardar, el botón se apaga y dice por qué: si no, se creería publicado lo que está en pantalla.
 * Dejar de publicar no pasa por acá: sacar el sitio no espera. Sin JavaScript no hay nada que seguir y los botones quedan como vienen.
 */
export function SoloSiEstaGuardado({
  rotulo,
  aviso,
  children,
}: Readonly<{ rotulo: string; aviso: string; children: ReactNode }>) {
  const { hay } = useContext(Cambios);
  if (!hay) return children;
  return (
    <>
      <Texto>{aviso}</Texto>
      <Boton deshabilitado>{rotulo}</Boton>
    </>
  );
}

const SIN_ERROR: Readonly<{ error: ErrorPublico | null }> = { error: null };

/**
 * Un botón del sitio (publicar, mostrar tipos). Si otra persona cambió el sitio antes, no se cambia nada y lo dice con su propia salida: el aviso común manda a
 * actualizar la pantalla y eso borraría lo escrito. El aviso se va en cuanto lo guardado vuelve a cambiar (`version`).
 */
export function BotonDelSitio({
  boton,
  accion,
  version,
  otroCambio,
  children,
}: Readonly<{
  boton: CualBoton;
  accion: AccionDeFormulario;
  version: number;
  otroCambio: string;
  children: ReactNode;
}>) {
  const [resultado, enviar, enviando] = useActionState(accion, SIN_ERROR);
  const [visto, setVisto] = useState({ resultado: SIN_ERROR, version });
  if (visto.resultado !== resultado) setVisto({ resultado, version });
  const { error } = resultado;
  const choco =
    error?.codigo === "FISCAL_VERSION_DESACTUALIZADA" &&
    visto.resultado === resultado &&
    visto.version === version;
  const { avisaElBoton } = useContext(Cambios);
  useEffect(() => {
    avisaElBoton(boton, choco);
    return () => {
      avisaElBoton(boton, false);
    };
  }, [boton, choco, avisaElBoton]);
  return (
    <form action={enviar} onReset={sinReiniciar}>
      <ProveedorDeEnvioDeFormulario value={enviando}>
        <Pila separacion={3}>
          <BotonDeEnvio>{children}</BotonDeEnvio>
          {choco ? (
            <Aviso tono="peligro">
              <Texto>{otroCambio}</Texto>
            </Aviso>
          ) : error === null || error.codigo === "FISCAL_VERSION_DESACTUALIZADA" ? null : (
            <ErrorDeRespuesta error={error} />
          )}
        </Pila>
      </ProveedorDeEnvioDeFormulario>
    </form>
  );
}
