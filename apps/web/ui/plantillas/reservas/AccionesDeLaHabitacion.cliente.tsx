"use client";

import { useEffect, useId, useRef } from "react";
import { Boton } from "../../componentes/Boton.cliente";
import { Casilla } from "../../componentes/Casilla";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import type {
  AccionDeLaHabitacion,
  BotonDeLaHabitacion,
  ConsumosDeLaTarjeta,
  TextosDeLaVentanaDeCancelar,
} from "./vista-de-la-reserva";
import { useCambioDeEstado } from "./useCambioDeEstado";
import { VentanaDeCancelarEstadia } from "./VentanaDeCancelarEstadia.cliente";
import estilos from "./Reserva.module.css";

/** Las acciones de servidor de una habitación, ya ligadas por la página con su estadía (repetirlas es inocuo: el caso de uso devuelve lo ya hecho). Solo vienen las que la persona puede hacer. */
export type AccionesLigadas = Readonly<Partial<Record<AccionDeLaHabitacion, AccionDeFormulario>>>;

/** Un botón que manda su acción en cuanto se lo toca, no se vuelve a mandar mientras corre y muestra el rechazo del servidor debajo (con el mensaje general de siempre). */
function BotonDeUnaAccion({
  boton,
  accion,
}: Readonly<{ boton: BotonDeLaHabitacion; accion: AccionDeFormulario }>) {
  const { error, enCurso, cambiar } = useCambioDeEstado(accion);
  return (
    <>
      <Boton
        variante={boton.accion === "no_show" ? "secundaria" : "primaria"}
        alTocar={cambiar}
        enviando={enCurso}
      >
        {boton.texto}
      </Boton>
      {error === null ? null : (
        <div className={estilos["error"]}>
          <ErrorDeRespuesta error={error} />
        </div>
      )}
    </>
  );
}

/**
 * Los botones de una habitación (maqueta v1 del dueño; DEC-RES-046): «Registrar entrada», «No se presentó», «Cancelar» (que abre su ventana con el motivo) y «Registrar salida». El modelo ya dejó
 * solo los que el estado y el permiso permiten; un botón sin su acción ligada no se dibuja (cierra, no abre). Tras ejecutar, el servidor vuelve a pedir la pantalla y la tarjeta cambia de estado.
 */
export function AccionesDeLaHabitacion({
  titulo,
  botones,
  acciones,
  ventana,
}: Readonly<{
  /** «Habitación 101»: el título de la ventana de cancelar lo lleva. */
  titulo: string;
  botones: readonly BotonDeLaHabitacion[];
  acciones: AccionesLigadas;
  ventana: TextosDeLaVentanaDeCancelar;
}>) {
  return (
    <div className={estilos["acciones"]}>
      {botones.map((boton) => {
        const accion = acciones[boton.accion];
        if (accion === undefined) return null;
        return boton.accion === "cancelar" ? (
          <VentanaDeCancelarEstadia
            key={boton.accion}
            titulo={`${boton.texto} · ${titulo}`}
            accion={accion}
            textos={ventana}
          />
        ) : (
          <BotonDeUnaAccion key={boton.accion} boton={boton} accion={accion} />
        );
      })}
    </div>
  );
}

const SIN_ACCION: AccionDeFormulario = (anterior) => Promise.resolve(anterior);

/**
 * «Permite cargar consumos a la habitación»: un «sí o no». Sin permiso para cambiarlo en ese sentido sale apagado, con `motivo` si no se puede volver a prender. `falta` dice que, aun encendido,
 * todavía no se puede cargar.
 */
export function ConsumosDeLaHabitacion({
  consumos,
  accion,
  motivo,
  motivoDeCompletar,
}: Readonly<{
  consumos: Readonly<Pick<ConsumosDeLaTarjeta, "texto" | "permite" | "falta">>;
  accion: AccionDeFormulario | undefined;
  motivo?: string | null | undefined;
  /** A quién pedir que complete el documento del cliente. */
  motivoDeCompletar?: string | null | undefined;
}>) {
  const { error, enCurso, cambiar } = useCambioDeEstado(accion ?? SIN_ACCION);
  const idDelMotivo = useId();
  const caja = useRef<HTMLDivElement>(null);
  const sePodia = useRef(accion !== undefined);
  // Quien lo apaga sin permiso para volver a prenderlo se queda con la casilla deshabilitada: el foco queda en su caja, donde se lee el motivo, y no en el principio de la página.
  useEffect(() => {
    const perdido =
      document.activeElement === document.body || caja.current?.contains(document.activeElement);
    if (sePodia.current && accion === undefined && perdido === true) caja.current?.focus();
    sePodia.current = accion !== undefined;
  }, [accion]);
  const porQue = accion === undefined && !consumos.permite ? (motivo ?? null) : null;
  const falta = consumos.permite ? consumos.falta : null;
  return (
    <div ref={caja} tabIndex={-1} className={estilos["consumos"]} aria-busy={enCurso}>
      <Casilla
        dato="estadia-permite-consumos"
        etiqueta={consumos.texto}
        marcada={consumos.permite}
        apagada={accion === undefined}
        descritaPor={porQue === null && falta === null ? undefined : idDelMotivo}
        // El estado lo manda la página: mientras viaja, otro toque no manda nada.
        alCambiar={() => {
          if (!enCurso) cambiar();
        }}
      />
      {porQue === null && falta === null ? null : (
        <div id={idDelMotivo} className={estilos["suave"]}>
          {porQue !== null || falta === null ? (
            <p className={estilos["suave"]}>{porQue}</p>
          ) : (
            <>
              <p className={estilos["suave"]}>
                {falta.href === null ? falta.texto : <a href={falta.href}>{falta.texto}</a>}
              </p>
              {falta.sinPermiso && motivoDeCompletar != null ? (
                <p className={estilos["suave"]}>{motivoDeCompletar}</p>
              ) : null}
            </>
          )}
        </div>
      )}
      {error === null ? null : (
        <div className={estilos["error"]}>
          <ErrorDeRespuesta error={error} />
        </div>
      )}
    </div>
  );
}
