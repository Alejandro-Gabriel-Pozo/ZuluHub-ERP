"use client";

import { useEffect, useRef, useState, useId } from "react";
import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { MAXIMO_DE_COBROS_POR_TICKET } from "../../../../../src/primitivas/dinero/limites-de-cobro";
import { Aviso } from "../../componentes/Aviso";
import { Boton } from "../../componentes/Boton.cliente";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { Insignia } from "../../componentes/Insignia";
import { Selector } from "../../componentes/Selector";
import { formatearImporte } from "../../patrones/formato-fiscal";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import { FilaDeCobro } from "../cobrar/FilaDeCobro.cliente";
import type { PagoEnEdicion } from "../cobrar/modelo-de-cobro";
import type { TextosDeCobrar } from "../cobrar/textos-de-cobrar";
import { useEnvioDelPedido } from "../cobrar/useEnvioDelPedido.cliente";
import estilos from "./CuentaCorriente.module.css";
import { SIN_DATO } from "./modelo-de-cuenta-corriente";
import {
  cajaInicial,
  cajasParaElegir,
  estadoDeLasFilas,
  filasDelReparto,
  lineaDeLaCaja,
  lineasDelRecibo,
  otroPago,
  pagoInicial,
  pedidoDeCobranzaACuenta,
  sePuedeCobrar,
  totalDeLosPagos,
  type CobranzaRegistrada,
  type HojaDeCobranzaACuenta,
  type VistaPreviaDelReparto,
} from "./modelo-de-cobranza-a-cuenta";
import { cobrarImporte } from "./textos-de-cobrar-a-cuenta";
import type { TextosDeCobranzaACuenta } from "./textos-de-cobranza-a-cuenta";

const uuid = (): string => crypto.randomUUID();

/** Cuánto espera la vista previa después del último cambio de importe antes de preguntarle al servidor (no un pedido por tecla). */
const ESPERA_DE_LA_VISTA_PREVIA_MS = 300;

export type PropsDePantallaDeCobranzaACuenta = Readonly<{
  hoja: HojaDeCobranzaACuenta;
  textos: TextosDeCobranzaACuenta;
  /** Los del cobro del mostrador: medio, importe, cuenta, datos del medio, «Agregar otro medio», «Quitar» y los avisos de conexión. */
  textosDeCobrar: TextosDeCobrar;
  /** `cuenta_corriente.cobrar_a_cuenta`: sin él «Cobrar» sale apagado. Ayuda: el servidor decide. */
  puedeCobrar: boolean;
  /** La vista previa del reparto: una LECTURA del servidor con la misma regla que el cobro. */
  previsualizar: (pedido: unknown) => Promise<Respuesta<VistaPreviaDelReparto>>;
  /** El cobro: recibe el pedido con la clave de idempotencia; repetir con la misma clave devuelve lo hecho. */
  cobrar: (pedido: unknown) => Promise<Respuesta<CobranzaRegistrada>>;
  hrefDeLaFicha: string;
  nuevoId?: () => string;
  esperaEntreVerificacionesMs?: number | undefined;
  esperaDeLaVistaPreviaMs?: number;
}>;

/**
 * «Cobrar a cuenta» (T1b-2a; maqueta T1b-2): la cabecera del cliente (saldo, saldo a favor, crédito disponible), la caja donde entra el cobro, uno o varios medios con su importe, «Cómo se reparte» (lo
 * calcula el SERVIDOR con la misma regla que el cobro: la pantalla no reparte) y «Cobrar {total}». Con el pedido en vuelo, incierto o hecho nada se edita: la clave de idempotencia es una por intento,
 * así un doble clic o un reintento tras un corte devuelve lo hecho y no cobra dos veces. Al terminar, el recibo con cada medio y su importe. Sin caja abierta hoy avisa y «Cobrar» queda apagado.
 */
export function PantallaDeCobranzaACuenta({
  hoja,
  textos,
  textosDeCobrar,
  puedeCobrar,
  previsualizar,
  cobrar,
  hrefDeLaFicha,
  nuevoId = uuid,
  esperaEntreVerificacionesMs,
  esperaDeLaVistaPreviaMs = ESPERA_DE_LA_VISTA_PREVIA_MS,
}: PropsDePantallaDeCobranzaACuenta) {
  const idDelTitulo = useId();
  const cajas = cajasParaElegir(hoja);
  const [cajaId, setCajaId] = useState(() => cajaInicial(cajas));
  const [pagos, setPagos] = useState<readonly PagoEnEdicion[]>(() => {
    const inicial = pagoInicial(hoja, nuevoId());
    return inicial === null ? [] : [inicial];
  });
  // La clave del intento: nace con el formulario y se repite en cada reintento del mismo pedido.
  const [clave] = useState(nuevoId);
  // La última respuesta de la vista previa, con el monto que se preguntó: solo vale mientras ese siga siendo el total (cambiar el importe la deja vieja sin tocar el estado).
  const [respuestaDeLaVista, setRespuestaDeLaVista] = useState<Readonly<{
    monto: string;
    respuesta: Respuesta<VistaPreviaDelReparto> | null;
  }> | null>(null);
  const pedidoVigente = useRef(0);
  const { envio, enviar, inesperado } = useEnvioDelPedido<CobranzaRegistrada>({
    mandar: cobrar,
    textos: {
      sinConexion: textosDeCobrar.noSePuedeEnviar,
      verificando: textosDeCobrar.verificando,
    },
    esperaEntreVerificacionesMs,
  });
  const medios = hoja.opciones?.medios ?? [];
  const total = totalDeLosPagos(pagos);
  const registrada = envio.estado.tipo === "hecho" ? envio.estado.valor : null;
  const vigente =
    total !== null && respuestaDeLaVista?.monto === total ? respuestaDeLaVista.respuesta : null;
  const vista = vigente?.ok === true ? vigente.dato : null;
  const errorDeLaVista = vigente?.ok === false ? vigente.error : null;
  const congelado = envio.enCurso || envio.estado.tipo === "incierto" || registrada !== null;

  // La vista previa: cuando cambia el total, una lectura al servidor; solo cuenta la respuesta del último pedido (una vieja que llega tarde se descarta).
  useEffect(() => {
    const numero = ++pedidoVigente.current;
    if (total === null) return;
    const espera = setTimeout(() => {
      void previsualizar({ clienteId: hoja.cliente.id, monto: total }).then(
        (respuesta) => {
          if (numero === pedidoVigente.current) setRespuestaDeLaVista({ monto: total, respuesta });
        },
        () => {
          if (numero === pedidoVigente.current) {
            setRespuestaDeLaVista({ monto: total, respuesta: null });
          }
        },
      );
    }, esperaDeLaVistaPreviaMs);
    return () => {
      clearTimeout(espera);
    };
  }, [total, hoja.cliente.id, previsualizar, esperaDeLaVistaPreviaMs]);

  if (registrada !== null) {
    return (
      <div className={estilos["cuerpo"]} role="status">
        <div className={estilos["encabezado"]}>
          <Insignia tono="exito">{textos.registrado}</Insignia>
        </div>
        <ul className={estilos["ordenes"]}>
          {lineasDelRecibo(pagos, medios).map((l) => (
            <li key={l.clave}>
              {l.medio} {l.importe}
            </li>
          ))}
        </ul>
        <div className={estilos["acciones"]}>
          <EnlaceDeAccion href={hrefDeLaFicha}>{textos.verCuenta}</EnlaceDeAccion>
        </div>
      </div>
    );
  }

  const estado = estadoDeLasFilas(pagos, medios);
  const puede = sePuedeCobrar({ hoja, puedeCobrar, cajaId, pagos });
  const cambiarPago = (claveDeLaFila: string, nuevo: PagoEnEdicion) => {
    setPagos((previos) => previos.map((p) => (p.clave === claveDeLaFila ? nuevo : p)));
  };
  const alCobrar = () => {
    if (!puede) return;
    const pedido = pedidoDeCobranzaACuenta({ clave, hoja, cajaId, pagos });
    if (pedido !== null) enviar(pedido);
  };

  return (
    <div className={estilos["cuerpo"]}>
      <dl className={estilos["condiciones"]}>
        <div>
          <dt>{textos.cliente}</dt>
          <dd>{hoja.cliente.nombre ?? SIN_DATO}</dd>
        </div>
        <div>
          <dt>{textos.saldo}</dt>
          <dd>{formatearImporte(hoja.saldo.monto)}</dd>
        </div>
        <div>
          <dt>{textos.saldoAFavor}</dt>
          <dd>{formatearImporte(hoja.saldoAFavor.monto)}</dd>
        </div>
        <div>
          <dt>{textos.creditoDisponible}</dt>
          <dd>{formatearImporte(hoja.disponible.monto)}</dd>
        </div>
      </dl>
      {cajas.length === 0 ? (
        <Aviso tono="aviso">{textos.sinCaja}</Aviso>
      ) : (
        <>
          <Selector
            dato="caja-de-cobro-a-cuenta"
            etiqueta={textos.caja}
            textoDeElegir={textosDeCobrar.sinElegir}
            valor={cajaId}
            alCambiar={setCajaId}
            opciones={cajas.map((c) => ({ valor: c.cajaId, etiqueta: c.etiqueta }))}
            deshabilitado={congelado}
          />
        </>
      )}
      {hoja.opciones === null
        ? null
        : pagos.map((pago, indice) => (
            <FilaDeCobro
              key={pago.clave}
              pago={pago}
              estado={
                estado.filas[indice] ?? {
                  clave: pago.clave,
                  importeNoValido: true,
                  erroresDeDatos: {},
                }
              }
              opciones={hoja.opciones as NonNullable<typeof hoja.opciones>}
              textos={textosDeCobrar}
              alCambiar={(nuevo) => {
                cambiarPago(pago.clave, nuevo);
              }}
              alQuitar={
                indice === 0
                  ? null
                  : () => {
                      setPagos((previos) => previos.filter((p) => p.clave !== pago.clave));
                    }
              }
              deshabilitado={congelado}
            />
          ))}
      {hoja.opciones !== null && pagos.length > 0 && pagos.length < MAXIMO_DE_COBROS_POR_TICKET ? (
        <div>
          <Boton
            variante="secundaria"
            deshabilitado={congelado}
            alTocar={() => {
              const otro = otroPago(nuevoId(), medios, pagos);
              if (otro !== null) setPagos((previos) => [...previos, otro]);
            }}
          >
            {textosDeCobrar.agregarOtroMedio}
          </Boton>
        </div>
      ) : null}
      {cajas.length === 0 ? null : (
        <p className={estilos["suave"]}>{lineaDeLaCaja(cajas, cajaId)}</p>
      )}
      {vista === null || vista.imputaciones.length === 0 ? null : (
        <section>
          <h2 id={idDelTitulo}>{textos.reparto}</h2>
          {/* La tabla se desliza sola (no la página): la zona recibe el foco para moverla con el teclado y se nombra con su título. */}
          <div
            className={estilos["contenedorDeTabla"]}
            role="region"
            aria-labelledby={idDelTitulo}
            tabIndex={0}
          >
            <table className={estilos["tabla"]}>
              <thead>
                <tr>
                  <th scope="col">{textos.movimiento}</th>
                  <th scope="col">{textos.venciaEl}</th>
                  <th scope="col" className={estilos["numerica"]}>
                    {textos.pendiente}
                  </th>
                  <th scope="col" className={estilos["numerica"]}>
                    {textos.seImputa}
                  </th>
                </tr>
              </thead>
              <tbody>
                {filasDelReparto(hoja, vista, textos).map((f) => (
                  <tr key={f.cargoId}>
                    <td>{f.movimiento}</td>
                    <td>{f.venceEl}</td>
                    <td className={estilos["numerica"]}>{f.pendiente}</td>
                    <td className={estilos["numerica"]}>{f.seImputa}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {vista === null ? null : (
        <dl className={estilos["condiciones"]}>
          <div>
            <dt>{textos.quedaAFavor}</dt>
            <dd>{formatearImporte(vista.aFavor.monto)}</dd>
          </div>
        </dl>
      )}
      {errorDeLaVista === null ? null : <ErrorDeRespuesta error={errorDeLaVista} />}
      {envio.estado.tipo === "rechazado" ? <ErrorDeRespuesta error={envio.estado.rechazo} /> : null}
      {inesperado === null ? null : <ErrorDeRespuesta error={inesperado} />}
      <div className={estilos["acciones"]}>
        <a className={estilos["secundario"]} href={hrefDeLaFicha}>
          {textos.cancelar}
        </a>
        <Boton
          deshabilitado={!puede || envio.bloqueado}
          motivo={envio.motivoQueNoPuede}
          enviando={envio.enCurso}
          textoEnviando={textosDeCobrar.enviando}
          alTocar={alCobrar}
        >
          {total === null ? textos.titulo : cobrarImporte(formatearImporte(total))}
        </Boton>
      </div>
    </div>
  );
}
