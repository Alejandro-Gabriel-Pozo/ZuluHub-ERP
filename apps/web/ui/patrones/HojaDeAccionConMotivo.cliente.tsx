"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import type { ErrorPublico } from "../../../../src/capacidades/experiencia/respuesta";
import { Boton } from "../componentes/Boton.cliente";
import { Pila } from "../primitivas/Pila";
import { Texto } from "../primitivas/Texto";
import { ProveedorDeEnvioDeFormulario } from "./EnvioDeFormulario.cliente";
import { ErrorDeRespuesta } from "./ErrorDeRespuesta";
import { sinReiniciar } from "./sin-reinicio";
import { Superposicion, type PropositoDeSuperposicion } from "./Superposicion";
import { useEnLinea } from "./useEnLinea";
import { useEsperaTrasElAviso } from "./useEsperaTrasElAviso";

/** Lo que devuelve la acción de una hoja con motivo: nada todavía, hecho (con la ruta que se abre) o el error ya traducido. Un resultado con más campos en el error también sirve. */
export type ResultadoDeHoja =
  | Readonly<{ estado: "INICIAL" }>
  | Readonly<{ estado: "HECHO"; ruta: string }>
  | Readonly<{ estado: "ERROR"; error: ErrorPublico }>;

type CampoDelMotivo = Readonly<{ valor: string; alCambiar: (valor: string) => void }>;

export type PropsDeHojaDeAccionConMotivo<R extends ResultadoDeHoja> = Readonly<{
  /** La acción del servidor con el recurso ya ligado (`.bind`): el id no viaja en el formulario. El campo del motivo se manda como `motivo`. */
  accion: (previo: R, datos: FormData) => Promise<R>;
  /** El resultado antes de enviar nada. */
  inicial: R;
  /** El texto del botón que abre la hoja. */
  botonDeAbrir: string;
  /** El texto del botón que confirma (el mismo verbo que el de abrir, salvo que la ficha tenga otro botón igual). */
  botonDeConfirmar: string;
  /** El título de la hoja. */
  titulo: string;
  textos: Readonly<{ cancelar: string; cerrar: string }>;
  /**
   * El campo del motivo (y lo que lo acompañe), dibujado por quien usa la hoja: el dato del campo es un literal que se registra y se
   * chequea en su archivo (`campos-con-dato`), no se pasa por una prop.
   */
  campo: (campo: CampoDelMotivo) => ReactNode;
  /** Un enlace o botón junto al error (p. ej. «Corregir»); `undefined` no lleva. */
  accionDelError?: ((resultado: Extract<R, { estado: "ERROR" }>) => ReactNode) | undefined;
  /** Lo que se muestra en lugar del error de un rechazo que la hoja sabe resolver (p. ej. elegir una caja); `undefined` muestra el error. */
  enLugarDelError?: ((resultado: ResultadoDeHoja) => ReactNode | undefined) | undefined;
  /** Como `incompleto`, pero según el resultado a la vista. */
  incompletoSegun?: ((resultado: ResultadoDeHoja) => boolean) | undefined;
  /** `peligro` (anular): abre y confirma en rojo. `neutro` (cancelar una orden): abre secundario y confirma primario. */
  tono?: "peligro" | "neutro";
  /** El botón que abre, si no va con el color del tono: en una fila de una lista abre secundario y el rojo queda en la hoja. */
  varianteDeAbrir?: "secundaria" | undefined;
  /**
   * La acción ya no se ofrece: no sale el botón, pero una hoja que está abierta sigue a la vista con su rechazo hasta que la persona la cierre. Sin esto, la relectura tras el rechazo la desmonta y
   * parece que salió bien. La hoja tiene que quedar montada aunque no se ofrezca.
   */
  sinAbrir?: boolean | undefined;
  proposito?: PropositoDeSuperposicion;
  /** Lo que se dice sin conexión; si se pasa, la confirmación sale apagada sin conexión (no hay modo sin conexión). */
  sinConexion?: string | undefined;
  /** Falta algo del campo de quien usa la hoja: la confirmación sale apagada. */
  incompleto?: boolean | undefined;
  /** Se puede confirmar sin motivo (confirmar lo que propone el sistema). El servidor decide si hacía falta. */
  motivoOpcional?: boolean | undefined;
  /**
   * El resultado que es un aviso que se confirma con el mismo botón (p. ej. «el stock queda en negativo»): al aparecer, la hoja no atiende nada durante medio segundo (tampoco «Cancelar» ni cerrar) y al cerrarla se olvida, así que reabrirla arranca sin aviso.
   */
  esUnAvisoQueConfirma?: ((resultado: Extract<R, { estado: "ERROR" }>) => boolean) | undefined;
}>;

/**
 * La hoja que pide un motivo antes de una acción que no se deshace sin rastro (anular una compra, un pago, una recepción; cancelar una orden): un botón abre la hoja, el motivo es obligatorio (la
 * confirmación queda apagada en blanco), «Cancelar» cierra y «Confirmar» envía. Mientras envía no se cierra ni se vuelve a tocar: un doble toque es UN solo envío (la acción del servidor además es idempotente
 * por estado: repetir no escribe dos veces). Si salió bien abre la ruta que devolvió la acción; si no, el error ya traducido queda en la hoja con el motivo escrito y la ficha de atrás se vuelve a leer
 * (otra persona pudo actuar antes). Al cerrar el foco vuelve al botón que la abrió y el motivo se borra. Mostrar no es autorizar: el servidor decide si se puede y revalida el motivo.
 * Una sola copia de lo que repetían `HojaDeAnularCompra`, `HojaDeAnularPago`, `HojaDeMotivo` y la hoja de `AccionesDeLaRecepcion`: un arreglo del envío o del foco se hace una vez.
 */
export function HojaDeAccionConMotivo<R extends ResultadoDeHoja>({
  accion,
  inicial,
  botonDeAbrir,
  botonDeConfirmar,
  titulo,
  textos,
  campo,
  accionDelError,
  enLugarDelError,
  incompletoSegun,
  tono = "peligro",
  varianteDeAbrir,
  sinAbrir,
  proposito = "editar",
  sinConexion,
  motivoOpcional,
  incompleto,
  esUnAvisoQueConfirma,
}: PropsDeHojaDeAccionConMotivo<R>) {
  const router = useRouter();
  const enLinea = useEnLinea();
  const [abierta, setAbierta] = useState(false);
  const [motivo, setMotivo] = useState("");
  // React tipa el estado de la acción como `Awaited<R>`, que TypeScript no iguala a un `R` genérico: se mira como el resultado común, que es todo lo que acá se usa.
  // Lo que se cerró con la hoja: ni se muestra ni se le pasa a la acción como resultado anterior.
  const olvidado = useRef<ResultadoDeHoja | null>(null);
  const [ultimo, enviar, enviando] = useActionState(
    (previo: ResultadoDeHoja, datos: FormData): Promise<ResultadoDeHoja> =>
      accion((previo === olvidado.current ? inicial : previo) as R, datos),
    inicial,
  );
  const [olvidados, setOlvidados] = useState<ResultadoDeHoja | null>(null);
  const resultado: ResultadoDeHoja = ultimo === olvidados ? inicial : ultimo;
  const esAviso =
    resultado.estado === "ERROR" &&
    esUnAvisoQueConfirma?.(resultado as Extract<R, { estado: "ERROR" }>) === true;
  const enEspera = useEsperaTrasElAviso(esAviso ? resultado : null);
  const envolturaDelBoton = useRef<HTMLSpanElement>(null);
  const estabaAbierta = useRef(false);
  const ruta = resultado.estado === "HECHO" ? resultado.ruta : null;
  const huboError = resultado.estado === "ERROR";

  useEffect(() => {
    if (ruta !== null) window.location.assign(ruta);
  }, [ruta]);
  useEffect(() => {
    // Un rechazo puede ser porque otra persona ya actuó: la ficha de atrás vuelve a leerse.
    if (huboError) router.refresh();
  }, [huboError, resultado, router]);
  // Al cerrarse la hoja el foco vuelve al botón que la abrió. `Superposicion` lo restaura al elemento activo de entonces, que en Safari no es el botón (tocar un botón no le da el foco): se fija acá.
  useEffect(() => {
    if (estabaAbierta.current && !abierta) {
      envolturaDelBoton.current?.querySelector("button")?.focus();
    }
    estabaAbierta.current = abierta;
  }, [abierta]);

  function cerrar(): void {
    if (enEspera()) return;
    if (esAviso) {
      olvidado.current = ultimo;
      setOlvidados(ultimo);
    }
    setAbierta(false);
    setMotivo("");
  }

  const apagada =
    incompleto === true ||
    incompletoSegun?.(resultado) === true ||
    (motivoOpcional !== true && motivo.trim() === "") ||
    (sinConexion !== undefined && !enLinea);
  return (
    <>
      {sinAbrir === true ? null : (
        <span ref={envolturaDelBoton}>
          <Boton
            variante={varianteDeAbrir ?? (tono === "peligro" ? "peligro" : "secundaria")}
            alTocar={() => setAbierta(true)}
          >
            {botonDeAbrir}
          </Boton>
        </span>
      )}
      <Superposicion
        abierta={abierta}
        proposito={proposito}
        titulo={titulo}
        alCerrar={cerrar}
        cerrable={!enviando}
        etiquetaDeCerrar={textos.cerrar}
      >
        <form
          action={enviar}
          onReset={sinReiniciar}
          onSubmit={(evento) => {
            if (enEspera()) evento.preventDefault();
          }}
        >
          <ProveedorDeEnvioDeFormulario value={enviando}>
            <Pila separacion={3}>
              {campo({ valor: motivo, alCambiar: setMotivo })}
              {resultado.estado === "ERROR"
                ? (enLugarDelError?.(resultado) ?? (
                    <ErrorDeRespuesta
                      error={resultado.error}
                      accion={accionDelError?.(resultado as Extract<R, { estado: "ERROR" }>)}
                    />
                  ))
                : null}
              {sinConexion === undefined || enLinea ? null : (
                <Texto variante="suave">{sinConexion}</Texto>
              )}
              <Boton variante="secundaria" alTocar={cerrar}>
                {textos.cancelar}
              </Boton>
              <Boton
                tipo="submit"
                variante={tono === "peligro" ? "peligro" : "primaria"}
                enviando={enviando || ruta !== null}
                deshabilitado={apagada}
              >
                {botonDeConfirmar}
              </Boton>
            </Pila>
          </ProveedorDeEnvioDeFormulario>
        </form>
      </Superposicion>
    </>
  );
}
