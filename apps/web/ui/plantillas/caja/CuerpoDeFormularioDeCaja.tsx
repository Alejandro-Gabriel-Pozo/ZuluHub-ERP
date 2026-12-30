import { useEffect, useRef, type ReactNode, type SyntheticEvent } from "react";
import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";
import { Boton } from "../../componentes/Boton.cliente";
import { AvisoDeCambiosSinGuardar } from "../../patrones/AvisoDeCambiosSinGuardar.cliente";
import { Pila } from "../../primitivas/Pila";
import { AvisosDelEnvio } from "../configuracion-fiscal/AvisosDelEnvio";
import estilos from "./PantallaDeCaja.module.css";

export type PropsDeCuerpoDeFormularioDeCaja = Readonly<{
  children: ReactNode;
  /** Se llama al enviar (Enter en un campo o el botón principal), solo si `puedeEnviar`. */
  alEnviar: () => void;
  textoDeEnviar: string;
  /** El botón principal sale apagado si falta algo, si la persona no puede (el servidor lo dijo) o si no se puede enviar ahora. */
  puedeEnviar: boolean;
  textoDeCancelar: string;
  alCancelar: () => void;
  /** «Cancelar» sale apagado (el servidor no deja cancelar hoy). Solo una ayuda: el guard decide. */
  cancelarApagado?: boolean;
  /** Por qué «Cancelar» está apagado. */
  motivoDeCancelar?: string | undefined;
  /** Hay un pedido en vuelo o verificándose: los dos botones ignoran el toque. */
  ocupado: boolean;
  enCurso: boolean;
  incierto: boolean;
  referenciaIncierta: string | undefined;
  rechazo: ErrorPublico | null;
  /** Lo que se puede hacer ante el rechazo, debajo de él. */
  despuesDelRechazo?: ReactNode;
  /** Por qué no se puede enviar ahora (sin conexión o verificando). */
  motivoQueNoPuede: string | undefined;
  /** Hay datos escritos sin guardar: salir de la pantalla avisa (`AvisoDeCambiosSinGuardar`). Sin decirlo, no avisa. */
  conCambiosSinGuardar?: boolean;
  /** La hoja que reemplaza a un botón toma el foco en su primer campo al abrirse. */
  enfocarAlAbrir?: boolean;
}>;

/**
 * El esqueleto de los formularios de la pantalla «Caja» (hoy abrir; después contar y cerrar): los campos, lo que dice el envío (verificando, el rechazo del servidor con su texto) y al pie
 * «Cancelar» y el botón principal. Con Enter dentro de un campo, el foco pasa al botón principal antes de que el campo se apague (`disabled`) al enviar: si no, caería al `<body>`.
 */
export function CuerpoDeFormularioDeCaja({
  children,
  alEnviar,
  textoDeEnviar,
  puedeEnviar,
  textoDeCancelar,
  alCancelar,
  cancelarApagado = false,
  motivoDeCancelar,
  ocupado,
  enCurso,
  incierto,
  referenciaIncierta,
  rechazo,
  despuesDelRechazo,
  motivoQueNoPuede,
  conCambiosSinGuardar = false,
  enfocarAlAbrir = false,
}: PropsDeCuerpoDeFormularioDeCaja) {
  const formulario = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (enfocarAlAbrir)
      formulario.current?.querySelector<HTMLElement>("input, select, textarea")?.focus();
  }, [enfocarAlAbrir]);
  function enviar(evento: SyntheticEvent): void {
    evento.preventDefault();
    if (!puedeEnviar) return;
    formulario.current?.querySelector<HTMLElement>('button[type="submit"]')?.focus();
    alEnviar();
  }
  return (
    <>
      <form ref={formulario} noValidate onSubmit={enviar}>
        <Pila separacion={4}>
          {children}
          <AvisosDelEnvio
            enCurso={enCurso}
            incierto={incierto}
            referenciaIncierta={referenciaIncierta}
            rechazo={rechazo}
          />
          {despuesDelRechazo}
          <div className={estilos["botones"]}>
            <Boton
              variante="secundaria"
              enviando={ocupado}
              deshabilitado={cancelarApagado && !ocupado}
              alTocar={alCancelar}
              motivo={motivoDeCancelar}
            >
              {textoDeCancelar}
            </Boton>
            <Boton
              tipo="submit"
              enviando={ocupado}
              deshabilitado={!puedeEnviar && !ocupado}
              motivo={motivoQueNoPuede}
            >
              {textoDeEnviar}
            </Boton>
          </div>
        </Pila>
      </form>
      <AvisoDeCambiosSinGuardar hayCambios={conCambiosSinGuardar} />
    </>
  );
}
