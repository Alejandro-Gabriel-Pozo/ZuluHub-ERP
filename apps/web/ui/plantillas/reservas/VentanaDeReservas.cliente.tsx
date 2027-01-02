"use client";

import { useRouter } from "next/navigation";
import {
  useContext,
  useActionState,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { ContextoDeAlcance } from "./AvisoDeAlcance.cliente";
import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";
import { Aviso } from "../../componentes/Aviso";
import { Boton } from "../../componentes/Boton.cliente";
import { BotonDeEnvio } from "../../patrones/BotonDeEnvio.cliente";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import { ProveedorDeEnvioDeFormulario } from "../../patrones/EnvioDeFormulario.cliente";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { Superposicion } from "../../patrones/Superposicion";
import { sinReiniciar } from "../../patrones/sin-reinicio";
import { useEsperaDeConfirmacion, useEsperaTrasElAviso } from "../../patrones/useEsperaTrasElAviso";
import { conImportesDeLaPantalla } from "../../patrones/importes-del-rechazo";
import { Pila } from "../../primitivas/Pila";
import estilos from "./Reservas.module.css";

type Resultado = Readonly<{ error: ErrorPublico | null }>;
const SIN_ERROR: Resultado = { error: null };

export type PropsDeVentanaDeReservas = Readonly<{
  /** El texto del botón que abre la ventana («Agregar habitación», «Editar tipo»…). */
  abrir: string;
  /** De qué es el botón, cuando hay varios iguales a la vista (la sucursal de cada «Desvincular»): se suma al nombre que escucha el lector de pantalla; no se ve. */
  abrirDe?: string;
  /** El botón que abre: primario solo para «Agregar…». */
  varianteDeAbrir?: "primaria" | "secundaria" | "peligro";
  /** El título de la ventana («Cambiar de tipo · Doble 3»). */
  titulo: string;
  /** La acción de servidor ya ligada (clave de creación, o id y versión). */
  accion: AccionDeFormulario;
  /** El botón que envía («Guardar», «Dar de baja», «Reactivar») y su aspecto. */
  confirmar: string;
  varianteDeConfirmar?: "primaria" | "peligro";
  cancelar: string;
  cerrar: string;
  /** Si ya están los datos para enviar; si no, el botón que envía sale apagado (el servidor vuelve a decidir). */
  completo: boolean;
  /** «confirmar» para lo que solo se confirma: el foco inicial va al título y no al botón que actúa (dos Enter seguidos no alcanzan). Por defecto, «editar». */
  proposito?: "editar" | "confirmar" | undefined;
  /**
   * Para lo que no se deshace (vincular un cliente, DEC-RES-049): el botón que envía primero pide confirmar en la misma ventana, con `texto`, el botón `confirmar` (que envía) y «Volver» (`cancelar`, que
   * vuelve al paso anterior sin cerrar). Sin esto, envía directo.
   */
  confirmacion?: Readonly<{ texto: string; confirmar: string }> | undefined;
  /** Recién abierta, no confirma (la espera de la decisión 171): el segundo toque de quien tocó dos veces no hace lo que no leyó. */
  esperarAntesDeConfirmar?: boolean | undefined;
  /** Lo que se ofrece junto a un rechazo (adónde ir a resolverlo), según su código. */
  salidaDelRechazo?: ((codigo: string) => ReactNode) | undefined;
  /** Al volver a abrir no se ve el rechazo de la vez anterior (para la ventana que también olvida lo escrito). */
  olvidarElRechazoAlAbrir?: boolean | undefined;
  /** Si al tocar el botón hay que abrir; sin dato, siempre. */
  puedeAbrir?: (() => boolean) | undefined;
  /** Como función, recibe el código del rechazo a la vista (o `null`): para no repetir lo que ese rechazo ya dice. */
  children: ReactNode | ((rechazo: string | null) => ReactNode);
}>;

/**
 * Una ventana de las pantallas de Reservas (maqueta aprobada, DEC-RES-030): un botón que abre una `Superposicion` con el formulario, «Cancelar» y el botón que envía. Mientras corre no se
 * cierra ni se vuelve a enviar (un doble clic es un envío; y, aunque llegara el segundo, la clave de creación o la versión ligadas por la página lo vuelven inocuo). Si el servidor rechaza,
 * el error sale dentro y la ventana sigue abierta con lo escrito (la página no se vuelve a pedir hasta cerrarla). Si sale bien, se cierra: la página vuelve a pedir la lista (el servidor revalida) con las versiones nuevas.
 */
export function VentanaDeReservas({
  abrir,
  abrirDe,
  varianteDeAbrir = "secundaria",
  titulo,
  accion,
  confirmar,
  varianteDeConfirmar = "primaria",
  cancelar,
  cerrar,
  completo,
  proposito = "editar",
  confirmacion,
  puedeAbrir,
  esperarAntesDeConfirmar = false,
  salidaDelRechazo,
  olvidarElRechazoAlAbrir = false,
  children,
}: PropsDeVentanaDeReservas) {
  const alcance = useContext(ContextoDeAlcance);
  const router = useRouter();
  const [confirmando, setConfirmando] = useState(false);
  const [resultado, enviar, enviando] = useActionState(accion, SIN_ERROR);
  // El resultado que había al abrir: la ventana queda abierta hasta que llega OTRO resultado sin error (el envío salió bien). Se deriva en vez de cerrarla desde un efecto.
  const [abiertaCon, setAbiertaCon] = useState<Resultado | null>(null);
  const abierta = abiertaCon !== null && (resultado === abiertaCon || resultado.error !== null);
  // El rechazo a la vista: el de un envío hecho con la ventana abierta si se pidió olvidar el anterior.
  const rechazo = olvidarElRechazoAlAbrir && resultado === abiertaCon ? null : resultado.error;
  const recienAbierta = useEsperaTrasElAviso(
    esperarAntesDeConfirmar && abierta ? abiertaCon : null,
  );
  // Tras un rechazo vuelve la espera, y cada toque antes de tiempo la reinicia: quien sigue tocando no confirma lo que acaba de cambiar (un importe, por ejemplo) sin haberlo leído.
  const trasElRechazo = useEsperaDeConfirmacion();
  const { empezar: empezarTrasElRechazo } = trasElRechazo;
  useLayoutEffect(() => {
    if (esperarAntesDeConfirmar && resultado.error !== null) empezarTrasElRechazo();
  }, [resultado, esperarAntesDeConfirmar, empezarTrasElRechazo]);
  // Con un rechazo, el foco va al aviso y lo trae a la vista: con el formulario largo quedaba arriba, fuera de la pantalla, y parecía que el botón no había hecho nada.
  const aviso = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (resultado.error !== null) aviso.current?.focus();
  }, [resultado]);
  const setAbierta = (abrirla: boolean): void => {
    // «Otra persona cambió esta tarifa. Volvé a abrirla.»: al cerrar se piden de nuevo los datos, o al reabrir vería lo viejo y volvería a ser rechazado.
    // Y «ya está ocupada o bloqueada» puede ser una reserva que entró después de abrir la página: se piden de nuevo para que se vea cuál.
    const vieja = [
      "RESERVAS_TARIFA_CAMBIO",
      "RESERVAS_GRUPO_CAMBIO",
      "RESERVAS_GRUPO_SUCURSAL_CERRADA",
      "RESERVAS_HABITACION_OCUPADA",
      "RESERVAS_BLOQUEO_RESERVAS_CAMBIARON",
      "RESERVAS_BLOQUEO_TERMINADO",
      "FISCAL_VERSION_DESACTUALIZADA",
    ];
    if (!abrirla && vieja.includes(resultado.error?.codigo ?? "")) router.refresh();
    setConfirmando(false);
    setAbiertaCon(abrirla ? resultado : null);
  };
  // Confirmando solo mientras los datos siguen completos (si se vació la elección, vuelve al primer paso).
  const enConfirmacion = confirmacion !== undefined && completo && confirmando;
  const pideConfirmar = confirmacion !== undefined && completo && !confirmando;
  return (
    <>
      <Boton
        variante={varianteDeAbrir}
        alTocar={() => {
          if (puedeAbrir?.() !== false) setAbierta(true);
        }}
      >
        {abrir}
        {abrirDe === undefined ? null : <span className={estilos["soloLector"]}> {abrirDe}</span>}
      </Boton>
      <Superposicion
        abierta={abierta}
        titulo={titulo}
        proposito={proposito}
        alCerrar={() => setAbierta(false)}
        cerrable={!enviando}
        etiquetaDeCerrar={cerrar}
      >
        <form
          action={enviar}
          onReset={sinReiniciar}
          onSubmit={(evento) => {
            if (trasElRechazo.enEspera.current) {
              evento.preventDefault();
              empezarTrasElRechazo();
            } else if (recienAbierta()) evento.preventDefault();
          }}
        >
          <ProveedorDeEnvioDeFormulario value={enviando}>
            <Pila separacion={3}>
              {rechazo === null ? null : (
                <div ref={aviso} tabIndex={-1}>
                  <ErrorDeRespuesta error={conImportesDeLaPantalla(rechazo)} />
                  {salidaDelRechazo?.(rechazo.codigo)}
                </div>
              )}
              {typeof children === "function" ? children(rechazo?.codigo ?? null) : children}
              {alcance === null ? null : (
                <p>
                  <b>{alcance}</b>
                </p>
              )}
              {enConfirmacion ? <Aviso tono="aviso">{confirmacion.texto}</Aviso> : null}
              <div className={estilos["acciones"]}>
                {pideConfirmar ? (
                  <Boton variante={varianteDeConfirmar} alTocar={() => setConfirmando(true)}>
                    {confirmar}
                  </Boton>
                ) : completo ? (
                  <BotonDeEnvio variante={varianteDeConfirmar}>
                    {enConfirmacion ? confirmacion.confirmar : confirmar}
                  </BotonDeEnvio>
                ) : (
                  <Boton variante={varianteDeConfirmar} deshabilitado>
                    {confirmar}
                  </Boton>
                )}
                <Boton
                  variante="secundaria"
                  deshabilitado={enviando}
                  alTocar={() => (enConfirmacion ? setConfirmando(false) : setAbierta(false))}
                >
                  {cancelar}
                </Boton>
              </div>
            </Pila>
          </ProveedorDeEnvioDeFormulario>
        </form>
      </Superposicion>
    </>
  );
}
