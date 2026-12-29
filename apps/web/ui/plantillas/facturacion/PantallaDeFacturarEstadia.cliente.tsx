"use client";

import { useEffect, useRef, useState } from "react";
import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { Aviso } from "../../componentes/Aviso";
import { Boton } from "../../componentes/Boton.cliente";
import { GrupoDeOpciones } from "../../componentes/GrupoDeOpciones";
import { ErrorDelDetalle } from "../../patrones/ErrorDelDetalle";
import { SucursalDelTotal } from "../../patrones/SucursalDelArmazon.cliente";
import { Superposicion } from "../../patrones/Superposicion";
import { Texto } from "../../primitivas/Texto";
import { CampoDeCondicionDeVenta } from "./CampoDeCondicionDeVenta";
import {
  condicionDeVentaDelPedido,
  condicionDeVentaVisible,
  vistaDeCondicionDeVenta,
} from "./condicion-de-venta";
import {
  camposDelClienteInvalidos,
  clienteDelPropuesto,
  clienteParaIdentificar,
  esElAvisoDelTope,
  type ClienteEscrito,
} from "./eleccion-de-emision";
import { direccionDelDetalle } from "./filtros-del-listado";
import {
  aPuntosParaEmitir,
  puntoDeVentaElegido,
  vistaDeLosPasos,
  vistaDelCliente,
  type PuntoParaEmitir,
} from "./modelo-de-emision";
import {
  idsElegidos,
  opcionesDeLaEstadia,
  seleccionDe,
  vistaDeLaRevisionDeLaEstadia,
  type EstadiaParaFacturar,
} from "./modelo-de-factura-de-estadia";
import estilos from "./PantallaDeEmitirFactura.module.css";
import { PasoDeRevisar, PasoDelCliente, type CamposConError } from "./PasosDeEmision";
import { receptorDe, type PedidoDeEmision } from "./pedido-de-emision";
import { useEnvioDeLaEmision, type EmitirLaFactura } from "./useEnvioDeLaEmision.cliente";
import { useLecturaDeLaEstadia } from "./useLecturaDeLaEstadia.cliente";

/** Lo que viaja al facturar: la selección, el punto de venta, el receptor y la condición. Ningún importe: los pone el servidor desde la cuenta. */
export type PedidoDeFacturaDeEstadia = Readonly<{
  estadiaId: string;
  puntoDeVentaId: string;
  receptor: PedidoDeEmision["receptor"];
  condicionDeVenta: readonly string[];
  noches: readonly string[];
  consumos: readonly string[];
  /** Se confirmó sacar al cliente que la factura proponía. */
  sinElClientePropuesto?: true;
}>;

export type PropsDePantallaDeFacturarEstadia = Readonly<{
  estadiaId: string;
  /** La vista previa de todo lo pendiente. */
  estadia: EstadiaParaFacturar;
  discriminaIva: boolean;
  puntosDeVenta: readonly PuntoParaEmitir[];
  /** La vista previa de lo elegido: el servidor arma los renglones y el total. */
  verVista: (entrada: unknown) => Promise<Respuesta<EstadiaParaFacturar>>;
  emitir: EmitirLaFactura;
  irA?: (ruta: string) => void;
  esperaEntreVerificacionesMs?: number;
  diccionario?: DiccionarioResuelto;
}>;

const irAPorDefecto = (ruta: string): void => {
  window.location.assign(ruta);
};

/**
 * Facturar una estadía: paso 1 «Cliente» (qué noches y consumos entran, todos marcados; a quién y la condición de venta) y paso 2 «Revisar», que es la confirmación con los renglones que armó el
 * servidor. El envío es idempotente por intento, como las otras emisiones: un doble toque o un corte de red no facturan dos veces.
 */
export function PantallaDeFacturarEstadia({
  estadiaId,
  estadia,
  discriminaIva,
  puntosDeVenta,
  verVista,
  emitir,
  irA = irAPorDefecto,
  esperaEntreVerificacionesMs,
  diccionario = {},
}: PropsDePantallaDeFacturarEstadia) {
  const puntos = aPuntosParaEmitir(puntosDeVenta);
  const [paso, setPaso] = useState<1 | 2>(1);
  const [intento, setIntento] = useState(false);
  const propuesto = estadia.clientePropuesto ?? null;
  const [cliente, setCliente] = useState<ClienteEscrito>(() => clienteDelPropuesto(propuesto));
  const [preguntando, setPreguntando] = useState(false);
  const [puntoElegido, setPuntoElegido] = useState("");
  const [condicionDeVenta, setCondicionDeVenta] = useState<readonly string[]>([]);
  const {
    envio,
    emitir: emitirFactura,
    inesperado,
  } = useEnvioDeLaEmision<PedidoDeFacturaDeEstadia>({
    accion: emitir,
    diccionario,
    esperaEntreVerificacionesMs,
  });

  const { estado } = envio;
  const lectura = useLecturaDeLaEstadia({
    estadiaId,
    estadia,
    verVista,
    rechazo: estado.tipo === "rechazado" ? estado.rechazo : null,
    alCambiarLosDatos: () => {
      envio.reiniciar();
      setPaso(1);
    },
  });
  const { leida, vista, seleccion, leyendo, error: errorDeLaVista } = lectura;
  const campoRechazado = estado.tipo === "rechazado" ? (estado.rechazo.campo ?? null) : null;
  const avisoDelTope =
    estado.tipo === "rechazado" && esElAvisoDelTope(estado.rechazo) ? estado.rechazo : null;
  const clienteElegido = avisoDelTope === null ? cliente : clienteParaIdentificar(cliente);
  const invalidos = intento ? camposDelClienteInvalidos(clienteElegido) : null;
  const camposConError: CamposConError = {
    numero: campoRechazado === "receptor.documento" || invalidos?.numero === true,
    nombre: campoRechazado === "receptor.nombre" || invalidos?.nombre === true,
    domicilio: campoRechazado === "receptor.domicilio" || invalidos?.domicilio === true,
    condicion: campoRechazado === "receptor.condicionIva",
  };
  const rechazoDelPaso1 = [
    "receptor.documento",
    "receptor.nombre",
    "receptor.domicilio",
    "receptor.condicionIva",
    "condicionDeVenta",
  ].includes(campoRechazado ?? "");
  const pasoVisible: 1 | 2 = rechazoDelPaso1 ? 1 : paso;
  const hecho = estado.tipo === "hecho";
  const incierto = estado.tipo === "incierto";
  const editable = !envio.enCurso && !incierto && !hecho;
  const elegido = puntoDeVentaElegido(puntos, puntoElegido);
  const pasos = vistaDeLosPasos(diccionario);
  const nombres = [pasos.pasos[0]?.nombre, pasos.pasos[2]?.nombre] as const;
  const vistaDeLaCondicion = vistaDeCondicionDeVenta(diccionario);
  const nadaElegido = seleccion.noches.length + seleccion.consumos.length === 0;
  const avisoDeCampo = vistaDelCliente(diccionario, clienteElegido).campoInvalido;

  const comprobanteId = estado.tipo === "hecho" ? estado.valor.comprobanteId : null;
  useEffect(() => {
    if (comprobanteId !== null) irA(direccionDelDetalle(comprobanteId));
  }, [comprobanteId, irA]);

  const seccion = useRef<HTMLElement>(null);
  const primeraVez = useRef(true);
  useEffect(() => {
    if (primeraVez.current) {
      primeraVez.current = false;
      return;
    }
    seccion.current?.focus();
  }, [pasoVisible]);

  function editado(): void {
    envio.reiniciar();
    lectura.olvidarElError();
    if (rechazoDelPaso1) setPaso(1);
  }

  async function seguir(): Promise<void> {
    if (
      nadaElegido ||
      condicionDeVenta.length === 0 ||
      Object.values(camposDelClienteInvalidos(clienteElegido)).some(Boolean)
    ) {
      setIntento(true);
      return;
    }
    editado();
    if (await lectura.previsualizar()) setPaso(2);
  }

  const sacaAlCliente = propuesto !== null && clienteElegido.documento === "SIN_IDENTIFICAR";

  function tocarEmitir(): void {
    if (!editable || elegido === null) return;
    if (sacaAlCliente) {
      setPreguntando(true);
      return;
    }
    enviar();
  }

  function enviar(): void {
    setPreguntando(false);
    if (!editable || elegido === null) return;
    emitirFactura({
      estadiaId,
      puntoDeVentaId: elegido.id,
      receptor: receptorDe(clienteElegido),
      condicionDeVenta: condicionDeVentaDelPedido(condicionDeVenta),
      noches: seleccion.noches,
      consumos: seleccion.consumos,
      ...(sacaAlCliente ? { sinElClientePropuesto: true as const } : {}),
    });
  }

  if (lectura.todoFacturado !== null) {
    return <ErrorDelDetalle error={lectura.todoFacturado} diccionario={diccionario} />;
  }

  return (
    <div className={estilos["raiz"]}>
      <ol className={estilos["pasos"]}>
        {nombres.map((nombre, i) => (
          <li
            key={nombre}
            className={estilos["etapa"]}
            data-actual={pasoVisible === i + 1}
            aria-current={pasoVisible === i + 1 ? "step" : undefined}
          >
            <span className={estilos["numero"]}>{i + 1}</span> {nombre}
          </li>
        ))}
      </ol>
      <section
        ref={seccion}
        tabIndex={-1}
        aria-label={nombres[pasoVisible - 1]}
        className={estilos["seccion"]}
      >
        {pasoVisible === 1 ? (
          <>
            <GrupoDeOpciones
              dato="cargos-a-facturar-de-estadia"
              nombre={texto(diccionario, "fiscal.pantalla.rotulo_renglones")}
              opciones={opcionesDeLaEstadia(diccionario, leida)}
              valor={idsElegidos(seleccion)}
              alCambiar={(ids) => {
                lectura.elegir(seleccionDe(ids));
                editado();
              }}
              varias
              notaDelGrupo={intento && nadaElegido ? avisoDeCampo : undefined}
              deshabilitado={!editable}
            />
            <PasoDelCliente
              vista={vistaDelCliente(diccionario, clienteElegido)}
              cliente={clienteElegido}
              conError={camposConError}
              alCambiar={(nuevo) => {
                setCliente(nuevo);
                editado();
              }}
              aviso={
                avisoDelTope === null ? null : (
                  <ErrorDelDetalle error={avisoDelTope} diccionario={diccionario} />
                )
              }
            />
            <CampoDeCondicionDeVenta
              vista={vistaDeLaCondicion}
              elegidas={condicionDeVenta}
              error={
                campoRechazado === "condicionDeVenta" || (intento && condicionDeVenta.length === 0)
                  ? avisoDeCampo
                  : undefined
              }
              alCambiar={(elegidas) => {
                setCondicionDeVenta(elegidas);
                editado();
              }}
            />
            {errorDeLaVista === null ? null : (
              <ErrorDelDetalle error={errorDeLaVista} diccionario={diccionario} />
            )}
          </>
        ) : (
          <>
            <PasoDeRevisar
              vista={vistaDeLaRevisionDeLaEstadia(diccionario, {
                estadia: vista,
                cliente: clienteElegido,
                discriminaIva,
                puntos,
                puntoElegido,
              })}
              puntoElegido={puntoElegido}
              alElegirPunto={(id) => {
                setPuntoElegido(id);
                editado();
              }}
              deshabilitado={!editable}
              condicionDeVenta={{
                rotulo: vistaDeLaCondicion.nombre,
                valor: condicionDeVentaVisible(diccionario, condicionDeVenta),
              }}
            />
            {estado.tipo === "rechazado" ? (
              <ErrorDelDetalle error={estado.rechazo} diccionario={diccionario} />
            ) : null}
            {incierto ? (
              <Aviso
                tono="aviso"
                accion={
                  envio.enCurso ? undefined : (
                    <Boton ancho="completo" variante="secundaria" alTocar={envio.enviar}>
                      {texto(diccionario, "estado.reintentar")}
                    </Boton>
                  )
                }
              >
                <Texto>{texto(diccionario, "conexion.verificando")}</Texto>
                {inesperado === null ? null : <Texto>{texto(diccionario, inesperado.clave)}</Texto>}
                {inesperado?.referencia === undefined ? null : (
                  <Texto>
                    {texto(diccionario, "error.referencia", { referencia: inesperado.referencia })}
                  </Texto>
                )}
              </Aviso>
            ) : null}
          </>
        )}
        <div className={estilos["acciones"]}>
          {pasoVisible === 1 ? null : (
            <div className={estilos["accion"]}>
              <Boton
                ancho="completo"
                variante="secundaria"
                deshabilitado={!editable}
                alTocar={() => {
                  editado();
                  setPaso(1);
                }}
              >
                {pasos.botones.volver}
              </Boton>
            </div>
          )}
          <div className={estilos["accion"]}>
            {pasoVisible === 2 ? <SucursalDelTotal /> : null}
            {pasoVisible === 2 ? (
              <Boton
                ancho="completo"
                alTocar={tocarEmitir}
                enviando={envio.enCurso || hecho}
                textoEnviando={pasos.botones.enviando}
                deshabilitado={!envio.enCurso && !hecho && (elegido === null || envio.bloqueado)}
                motivo={incierto ? undefined : envio.motivoQueNoPuede}
              >
                {pasos.botones.emitir}
              </Boton>
            ) : (
              <Boton
                ancho="completo"
                alTocar={() => {
                  void seguir();
                }}
                enviando={leyendo}
                textoEnviando={pasos.botones.enviando}
              >
                {pasos.botones.siguiente}
              </Boton>
            )}
          </div>
        </div>
      </section>
      {propuesto === null ? null : (
        <Superposicion
          abierta={preguntando}
          titulo={pasos.botones.emitir}
          proposito="confirmar"
          alCerrar={() => setPreguntando(false)}
          cerrable
          etiquetaDeCerrar={texto(diccionario, "salon.texto.escritorio_cerrar")}
        >
          <Texto>
            {texto(diccionario, "fiscal.pantalla.confirmar_sin_cliente", {
              cliente: propuesto.nombre,
            })}
          </Texto>
          <div className={estilos["acciones"]}>
            <div className={estilos["accion"]}>
              <Boton ancho="completo" variante="secundaria" alTocar={() => setPreguntando(false)}>
                {pasos.botones.volver}
              </Boton>
            </div>
            <div className={estilos["accion"]}>
              <Boton ancho="completo" alTocar={enviar}>
                {pasos.botones.emitir}
              </Boton>
            </div>
          </div>
        </Superposicion>
      )}
    </div>
  );
}
