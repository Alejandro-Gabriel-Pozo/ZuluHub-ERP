"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState } from "react";
import { Aviso } from "../../componentes/Aviso";
import { Boton } from "../../componentes/Boton.cliente";
import { Casilla } from "../../componentes/Casilla";
import { Selector } from "../../componentes/Selector";
import { ProveedorDeEnvioDeFormulario } from "../../patrones/EnvioDeFormulario.cliente";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import { sinReiniciar } from "../../patrones/sin-reinicio";
import { Superposicion } from "../../patrones/Superposicion";
import { Pila } from "../../primitivas/Pila";
import { Texto } from "../../primitivas/Texto";
import {
  mensajesDeImpedimento,
  opcionesDeMotivo,
  type ResultadoParaLaHoja,
} from "./modelo-de-anonimizar";
import type { TextosDeAnonimizar } from "./textos-de-anonimizar";

export type PropsDeHojaDeAnonimizarParte = Readonly<{
  /** `anonimizarParteAccion` con la persona ya ligada (`.bind`): no viaja en el formulario. El motivo se manda como `motivo` y la casilla como `conReferenciaDelPedido`. */
  accion: (previo: ResultadoParaLaHoja | null, datos: FormData) => Promise<ResultadoParaLaHoja>;
  /** Los motivos del pedido, de la lista cerrada del dominio (la página los lee de la constante: no se copian). */
  motivos: readonly string[];
  textos: TextosDeAnonimizar;
  /** El texto de «Cerrar» de la hoja. */
  etiquetaDeCerrar: string;
}>;

/**
 * «Anonimizar» a una persona desde su ficha (DEC-CLI-001, 06/12/2026; maqueta `directorio-anonimizar-una-persona.html`): un botón abre la hoja con el aviso de que no se puede deshacer, el motivo
 * (lista cerrada, sin texto libre: el texto de un pedido no se guarda en ningún lado) y la casilla «El pedido quedó documentado fuera del sistema» (lo único que se guarda del pedido). El botón se apaga
 * mientras envía, así un doble toque es UN solo pedido (el servidor además repite sin escribir). Si el servidor dice que no se puede, la hoja muestra UN mensaje por motivo, sin datos ni códigos,
 * y no cambió nada. Si salió bien, se vuelve a leer la ficha, que pasa a mostrar a la persona anonimizada. Mostrar no es autorizar: el servidor decide el permiso y revalida todo.
 */
export function HojaDeAnonimizarParte({
  accion,
  motivos,
  textos,
  etiquetaDeCerrar,
}: PropsDeHojaDeAnonimizarParte) {
  const router = useRouter();
  const opciones = opcionesDeMotivo(motivos, textos);
  const [abierta, setAbierta] = useState(false);
  const [motivo, setMotivo] = useState(opciones[0]?.valor ?? "");
  const [documentado, setDocumentado] = useState(false);
  const [resultado, enviar, enviando] = useActionState(accion, null);
  // El rechazo que ya se vio y se cerró no vuelve a mostrarse al reabrir: la persona puede reintentar (por ejemplo, cuando ya resolvió lo pendiente).
  const [descartada, setDescartada] = useState<ResultadoParaLaHoja | null>(null);
  const envolturaDelBoton = useRef<HTMLSpanElement>(null);
  const estabaAbierta = useRef(false);
  const hecha = resultado?.estado === "HECHA";
  const huboError = resultado?.estado === "ERROR";

  useEffect(() => {
    // Hecha, o rechazada porque otra persona ya actuó: la ficha de atrás se vuelve a leer.
    if (hecha || huboError) router.refresh();
  }, [hecha, huboError, resultado, router]);
  // Al cerrarse la hoja el foco vuelve al botón que la abrió.
  useEffect(() => {
    if (estabaAbierta.current && !abierta) {
      envolturaDelBoton.current?.querySelector("button")?.focus();
    }
    estabaAbierta.current = abierta;
  }, [abierta]);

  const impedida = resultado?.estado === "IMPEDIDA" && resultado !== descartada ? resultado : null;
  function cerrar(): void {
    setAbierta(false);
    setDescartada(resultado);
  }
  return (
    <>
      <span ref={envolturaDelBoton}>
        <Boton
          variante="peligro"
          alTocar={() => {
            setAbierta(true);
          }}
        >
          {textos.anonimizar}
        </Boton>
      </span>
      <Superposicion
        abierta={abierta}
        proposito="editar"
        titulo={impedida === null ? textos.anonimizar : textos.impedidaTitulo}
        alCerrar={cerrar}
        cerrable={!enviando}
        etiquetaDeCerrar={etiquetaDeCerrar}
      >
        {impedida === null ? (
          <form action={enviar} onReset={sinReiniciar}>
            <ProveedorDeEnvioDeFormulario value={enviando}>
              <Pila separacion={3}>
                <Aviso tono="aviso">{textos.aviso}</Aviso>
                <Selector
                  dato="motivo-de-anonimizacion"
                  etiqueta={textos.motivo}
                  nombre="motivo"
                  valor={motivo}
                  alCambiar={setMotivo}
                  opciones={opciones}
                />
                <Casilla
                  dato="pedido-de-anonimizacion-documentado"
                  etiqueta={textos.pedidoDocumentado}
                  nombre="conReferenciaDelPedido"
                  marcada={documentado}
                  alCambiar={setDocumentado}
                />
                {resultado?.estado === "ERROR" ? (
                  <ErrorDeRespuesta error={resultado.error} />
                ) : null}
                <Boton variante="secundaria" alTocar={cerrar}>
                  {textos.volver}
                </Boton>
                <Boton
                  tipo="submit"
                  variante="peligro"
                  enviando={enviando || hecha}
                  deshabilitado={motivo === ""}
                >
                  {textos.anonimizar}
                </Boton>
              </Pila>
            </ProveedorDeEnvioDeFormulario>
          </form>
        ) : (
          <Pila separacion={3}>
            {mensajesDeImpedimento(impedida.motivos, textos).map((mensaje) => (
              <Texto key={mensaje}>{mensaje}</Texto>
            ))}
            <Texto variante="suave">{textos.impedidaResolver}</Texto>
            <Boton variante="secundaria" alTocar={cerrar}>
              {textos.volver}
            </Boton>
          </Pila>
        )}
      </Superposicion>
    </>
  );
}
