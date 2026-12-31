"use client";

import { useEffect, useRef, useState } from "react";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import type { DiccionarioResuelto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { Aviso } from "../../componentes/Aviso";
import { Boton } from "../../componentes/Boton.cliente";
import { Selector } from "../../componentes/Selector";
import { ErrorDelDetalle } from "../../patrones/ErrorDelDetalle";
import { SucursalDelTotal } from "../../patrones/SucursalDelArmazon.cliente";
import { Texto } from "../../primitivas/Texto";
import { CampoDeCondicionDeVenta } from "./CampoDeCondicionDeVenta";
import {
  condicionDeVentaDelPedido,
  condicionDeVentaVisible,
  vistaDeCondicionDeVenta,
} from "./condicion-de-venta";
import { ConfirmarSinCliente } from "./ConfirmarSinCliente.cliente";
import {
  camposDelClienteInvalidos,
  clienteDelPropuesto,
  clienteTrasElRechazo,
  esElAvisoDelTope,
  faltaLaCondicion,
  type ClienteEscrito,
} from "./eleccion-de-emision";
import { direccionDelDetalle } from "./filtros-del-listado";
import {
  aPuntosParaEmitir,
  puntoDeVentaElegido,
  vistaDeLosPasos,
  vistaDeLosRenglones,
  vistaDelCliente,
  type PuntoParaEmitir,
} from "./modelo-de-emision";
import { vistaDeLaRevisionDeLaSena, type SenaParaFacturar } from "./modelo-de-factura-de-sena";
import estilos from "./PantallaDeEmitirFactura.module.css";
import { PasoDeRevisar, PasoDelCliente, type CamposConError } from "./PasosDeEmision";
import { receptorDe, type PedidoDeEmision } from "./pedido-de-emision";
import { useEnvioDeLaEmision, type EmitirLaFactura } from "./useEnvioDeLaEmision.cliente";

/** Lo que viaja al facturar la seña. Ningún importe: lo pone el servidor desde el cobro. */
export type PedidoDeFacturaDeSena = Readonly<{
  estadiaId: string;
  cobroId: string;
  /** Si viene, se factura lo retenido de esa seña. */
  resolucionId?: string;
  puntoDeVentaId: string;
  receptor: PedidoDeEmision["receptor"];
  condicionDeVenta: readonly string[];
  /** Solo si el emisor discrimina IVA. */
  alicuota?: string;
}>;

export type PropsDePantallaDeFacturarSena = Readonly<{
  estadiaId: string;
  cobroId: string;
  resolucionId?: string;
  sena: SenaParaFacturar;
  discriminaIva: boolean;
  puntosDeVenta: readonly PuntoParaEmitir[];
  emitir: EmitirLaFactura;
  irA?: (ruta: string) => void;
  esperaEntreVerificacionesMs?: number;
  diccionario?: DiccionarioResuelto;
}>;

const irAPorDefecto = (ruta: string): void => {
  window.location.assign(ruta);
};

/**
 * Facturar una seña cobrada: paso 1 «Cliente» (a quién, condición de venta y, si el emisor discrimina IVA, la alícuota) y paso 2 «Revisar», que es la confirmación. El envío es idempotente por
 * intento, como las otras emisiones: un doble toque o un corte de red no facturan dos veces; y la base deja una sola factura vigente por cobro aunque sean dos personas.
 */
export function PantallaDeFacturarSena({
  estadiaId,
  cobroId,
  resolucionId,
  sena,
  discriminaIva,
  puntosDeVenta,
  emitir,
  irA = irAPorDefecto,
  esperaEntreVerificacionesMs,
  diccionario = {},
}: PropsDePantallaDeFacturarSena) {
  const puntos = aPuntosParaEmitir(puntosDeVenta);
  const [paso, setPaso] = useState<1 | 2>(1);
  const [intento, setIntento] = useState(false);
  const propuesto = sena.clientePropuesto ?? null;
  const [cliente, setCliente] = useState<ClienteEscrito>(() => clienteDelPropuesto(propuesto));
  const [preguntando, setPreguntando] = useState(false);
  const [puntoElegido, setPuntoElegido] = useState("");
  const [condicionDeVenta, setCondicionDeVenta] = useState<readonly string[]>([]);
  const [alicuota, setAlicuota] = useState("");
  const {
    envio,
    emitir: emitirFactura,
    inesperado,
  } = useEnvioDeLaEmision<PedidoDeFacturaDeSena>({
    accion: emitir,
    diccionario,
    esperaEntreVerificacionesMs,
  });

  const { estado } = envio;
  const campoRechazado = estado.tipo === "rechazado" ? (estado.rechazo.campo ?? null) : null;
  const avisoDelTope =
    estado.tipo === "rechazado" && esElAvisoDelTope(estado.rechazo) ? estado.rechazo : null;
  const clienteElegido = clienteTrasElRechazo(
    cliente,
    propuesto,
    campoRechazado,
    avisoDelTope !== null,
  );
  const invalidos = intento ? camposDelClienteInvalidos(clienteElegido) : null;
  const camposConError: CamposConError = {
    numero: campoRechazado === "receptor.documento" || invalidos?.numero === true,
    nombre: campoRechazado === "receptor.nombre" || invalidos?.nombre === true,
    domicilio: campoRechazado === "receptor.domicilio" || invalidos?.domicilio === true,
    condicion:
      campoRechazado === "receptor.condicionIva" || (intento && faltaLaCondicion(clienteElegido)),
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
  const vistaDeIva = vistaDeLosRenglones(diccionario, discriminaIva);
  const avisoDeCampo = vistaDelCliente(diccionario, clienteElegido).campoInvalido;
  const faltaAlicuota = discriminaIva && alicuota === "";

  useEffect(() => {
    if (estado.tipo !== "hecho") return;
    irA(direccionDelDetalle(estado.valor.comprobanteId));
  }, [estado, irA]);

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
    if (rechazoDelPaso1) setPaso(1);
  }

  function seguir(): void {
    if (
      faltaAlicuota ||
      condicionDeVenta.length === 0 ||
      Object.values(camposDelClienteInvalidos(clienteElegido)).some(Boolean) ||
      faltaLaCondicion(clienteElegido)
    ) {
      setIntento(true);
      return;
    }
    // Lo que se ve es lo que queda: el cliente repuesto tras un rechazo no se pierde al seguir.
    setCliente(clienteElegido);
    editado();
    setPaso(2);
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
      cobroId,
      ...(resolucionId === undefined ? {} : { resolucionId }),
      puntoDeVentaId: elegido.id,
      receptor: receptorDe(clienteElegido),
      condicionDeVenta: condicionDeVentaDelPedido(condicionDeVenta),
      ...(discriminaIva ? { alicuota } : {}),
    });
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
            {vistaDeIva.etiquetas.iva === null ? null : (
              <Selector
                dato="alicuota-de-renglon-de-factura"
                etiqueta={vistaDeIva.etiquetas.iva}
                textoDeElegir={vistaDeIva.etiquetas.iva}
                valor={alicuota}
                opciones={vistaDeIva.alicuotas}
                error={intento && faltaAlicuota ? avisoDeCampo : undefined}
                alCambiar={(valor) => {
                  setAlicuota(valor);
                  editado();
                }}
              />
            )}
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
          </>
        ) : (
          <>
            <PasoDeRevisar
              vista={vistaDeLaRevisionDeLaSena(diccionario, {
                sena,
                cliente: clienteElegido,
                alicuota: discriminaIva ? alicuota : "",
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
              <Boton ancho="completo" alTocar={seguir}>
                {pasos.botones.siguiente}
              </Boton>
            )}
          </div>
        </div>
      </section>
      {propuesto === null ? null : (
        <ConfirmarSinCliente
          abierta={preguntando}
          cliente={propuesto.nombre}
          alVolver={() => setPreguntando(false)}
          alConfirmar={enviar}
          diccionario={diccionario}
        />
      )}
    </div>
  );
}
