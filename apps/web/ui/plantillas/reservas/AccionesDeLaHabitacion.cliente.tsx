"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Boton } from "../../componentes/Boton.cliente";
import { Aviso } from "../../componentes/Aviso";
import { Campo } from "../../componentes/Campo";
import { Casilla } from "../../componentes/Casilla";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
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
import { VentanaDeReservas } from "./VentanaDeReservas.cliente";
import estilos from "./Reserva.module.css";

/** Las acciones de servidor de una habitación, ya ligadas por la página con su estadía (repetirlas es inocuo: el caso de uso devuelve lo ya hecho). Solo vienen las que la persona puede hacer. */
export type AccionesLigadas = Readonly<Partial<Record<AccionDeLaHabitacion, AccionDeFormulario>>>;

/**
 * Los botones de una habitación (maqueta v1 del dueño; DEC-RES-046 y 162): «Registrar entrada», «No se presentó» y «Registrar salida» preguntan antes; «Cancelar» abre su ventana con el motivo y
 * «Deshacer», la suya. El modelo ya dejó solo los que el estado y el permiso permiten; un botón sin su acción ligada no se dibuja (cierra, no abre). Tras ejecutar, el servidor vuelve a pedir la
 * pantalla y la tarjeta cambia de estado.
 */
export function AccionesDeLaHabitacion({
  titulo,
  botones,
  acciones,
  ventana,
}: Readonly<{
  /** «Habitación 101»: el título de cada ventana lo lleva. */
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
        const tituloDeLaVentana = `${boton.texto} · ${titulo}`;
        if (boton.accion === "cancelar") {
          return (
            <VentanaDeCancelarEstadia
              key={boton.accion}
              titulo={tituloDeLaVentana}
              accion={accion}
              textos={ventana}
            />
          );
        }
        return boton.accion === "deshacer" ? (
          <VentanaDeDeshacer
            key={boton.accion}
            abrir={boton.texto}
            titulo={tituloDeLaVentana}
            boton={boton}
            accion={accion}
            textos={ventana}
          />
        ) : (
          <VentanaDeReservas
            key={boton.accion}
            abrir={boton.texto}
            varianteDeAbrir={boton.accion === "no_show" ? "secundaria" : "primaria"}
            titulo={tituloDeLaVentana}
            accion={accion}
            confirmar={boton.saldo?.confirmar ?? boton.texto}
            cancelar={ventana.volver}
            cerrar={ventana.cerrar}
            completo
            proposito="confirmar"
            esperarAntesDeConfirmar
          >
            {(rechazo) => (
              <>
                <p>{boton.pregunta}</p>
                {boton.avisosEnCurso?.map((aviso, i) => {
                  // Con el rechazo a la vista, que ya dice la frase, queda solo lo demás.
                  const yaDicho = rechazo === (aviso.rechazo ?? "RESERVAS_HABITACION_BLOQUEADA");
                  const lectura = yaDicho ? aviso.resto : `${aviso.frase} ${aviso.resto}`.trim();
                  return lectura === "" ? null : (
                    <Aviso key={`en-curso-${String(i)}`} tono="aviso">
                      {lectura}
                    </Aviso>
                  );
                })}
                {boton.avisos?.map((aviso, i) => (
                  <Aviso key={i} tono="aviso">
                    {aviso}
                  </Aviso>
                ))}
                {boton.cargar === undefined ? null : (
                  <>
                    {boton.cargar.href === null ? (
                      <>
                        <Boton
                          variante="secundaria"
                          deshabilitado
                          motivo={boton.cargar.motivo ?? undefined}
                        >
                          {boton.cargar.texto}
                        </Boton>
                      </>
                    ) : (
                      <EnlaceDeAccion variante="secundaria" href={boton.cargar.href}>
                        {boton.cargar.texto}
                      </EnlaceDeAccion>
                    )}
                    {boton.cargar.cuenta === null ? null : (
                      <EnlaceDeAccion variante="secundaria" href={boton.cargar.cuenta.href}>
                        {boton.cargar.cuenta.texto}
                      </EnlaceDeAccion>
                    )}
                  </>
                )}
                {boton.saldo === undefined ? null : (
                  <>
                    <Aviso tono="aviso">{boton.saldo.aviso}</Aviso>
                    {boton.saldo.cobrar === null ? null : (
                      <EnlaceDeAccion variante="secundaria" href={boton.saldo.cobrar.href}>
                        {boton.saldo.cobrar.texto}
                      </EnlaceDeAccion>
                    )}
                    {boton.saldo.motivo === null ? null : (
                      <p className={estilos["suave"]}>{boton.saldo.motivo}</p>
                    )}
                  </>
                )}
                {boton.aCuenta === undefined ? null : (
                  <p className={estilos["aCuenta"]}>
                    <span>{boton.aCuenta.texto}</span>
                    {boton.aCuenta.importe === null ? null : (
                      <span className={estilos["importe"]}>{boton.aCuenta.importe}</span>
                    )}
                  </p>
                )}
              </>
            )}
          </VentanaDeReservas>
        );
      })}
    </div>
  );
}

/** Lo que hay que anular antes está en la cuenta: la seña, la factura, los consumos o los cobros. */
const RECHAZOS_QUE_SE_RESUELVEN_EN_LA_CUENTA: ReadonlySet<string> = new Set([
  "RESERVAS_DESHACER_SENA",
  "RESERVAS_DESHACER_CON_FACTURA",
  "RESERVAS_DESHACER_CON_COBRO",
  "RESERVAS_DESHACER_CON_CONSUMOS",
  "RESERVAS_DESHACER_CON_PAGOS",
]);

/** «Deshacer · Habitación 101»: dice qué se deshace; el motivo se ofrece siempre y el servidor lo exige cuando lo deshecho no es propio (lo escrito se conserva). */
function VentanaDeDeshacer({
  abrir,
  titulo,
  boton,
  accion,
  textos,
}: Readonly<{
  abrir: string;
  titulo: string;
  boton: BotonDeLaHabitacion;
  accion: AccionDeFormulario;
  textos: TextosDeLaVentanaDeCancelar;
}>) {
  const [motivo, setMotivo] = useState("");
  const { cuenta } = boton;
  return (
    <VentanaDeReservas
      abrir={abrir}
      titulo={titulo}
      accion={accion}
      confirmar={abrir}
      cancelar={textos.volver}
      cerrar={textos.cerrar}
      completo
      proposito="confirmar"
      esperarAntesDeConfirmar
      salidaDelRechazo={(codigo) =>
        RECHAZOS_QUE_SE_RESUELVEN_EN_LA_CUENTA.has(codigo) && cuenta !== undefined ? (
          <EnlaceDeAccion variante="secundaria" href={cuenta.href}>
            {cuenta.texto}
          </EnlaceDeAccion>
        ) : null
      }
    >
      <p>{boton.pregunta}</p>
      <Campo
        dato="motivo-de-deshacer-de-la-estadia"
        etiqueta={textos.motivo}
        nombre="motivo"
        valor={motivo}
        alCambiar={setMotivo}
        autoComplete="off"
      />
    </VentanaDeReservas>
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
