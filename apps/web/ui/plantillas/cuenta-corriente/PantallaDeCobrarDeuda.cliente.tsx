"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { MAXIMO_DE_COBROS_POR_TICKET } from "../../../../../src/primitivas/dinero/limites-de-cobro";
import { Aviso } from "../../componentes/Aviso";
import { Boton } from "../../componentes/Boton.cliente";
import { Casilla } from "../../componentes/Casilla";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { Insignia } from "../../componentes/Insignia";
import { Selector } from "../../componentes/Selector";
import { formatearImporte } from "../../patrones/formato-fiscal";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import { FilaDeCobro } from "../cobrar/FilaDeCobro.cliente";
import { pagoAdicional, type PagoEnEdicion } from "../cobrar/modelo-de-cobro";
import type { TextosDeCobrar } from "../cobrar/textos-de-cobrar";
import estilos from "./CuentaCorriente.module.css";
import { cajaInicial } from "./modelo-de-cobranza-a-cuenta";
import {
  cajasDeLaDeuda,
  cuentaDeLaDeuda,
  fechaDeLaCaja,
  lineasDeLoCobrado,
  llaveDeLaVista,
  marcadasAlAbrir,
  marcadasEnOrden,
  nombreDeLaDeuda,
  pagoInicialDeLaDeuda,
  pedidoDeCobrarDeuda,
  quedaDebiendo,
  type HojaDeCobrarDeuda,
  type RepartoMostrado,
} from "./modelo-de-cobrar-deuda";
import type { CargoDeLaHoja } from "./modelo-de-compensar";
import { formatearFecha } from "../../patrones/formato-fiscal";
import { useCobroDeDeuda } from "./useCobroDeDeuda.cliente";
import { SIN_DATO } from "./modelo-de-cuenta-corriente";
import { RUTA_DE_COBRAR_DEUDA } from "./rutas-de-cuenta-corriente";
import { cobrarImporte, entraEnLaCaja } from "./textos-de-cobrar-a-cuenta";
import { topeDeLaDeuda, type TextosDeCobrarDeuda } from "./textos-de-cobrar-deuda";

const uuid = (): string => crypto.randomUUID();

/** Cuánto espera la vista previa después del último cambio (no un pedido por tecla). */
const ESPERA_DE_LA_VISTA_PREVIA_MS = 300;

export type DeudaCobrada = Readonly<{
  total: Readonly<{ moneda: string; monto: string }>;
  imputaciones: readonly Readonly<{
    cargoId: string;
    importe: Readonly<{ moneda: string; monto: string }>;
  }>[];
  yaExistia: boolean;
}>;

/** Un cobro que había entrado y se averiguó después: trae el nombre de cada deuda, porque la hoja ya puede no tenerla. */
export type CobroEncontrado = Readonly<{
  total: Readonly<{ moneda: string; monto: string }>;
  imputaciones: readonly Readonly<{
    cargoId: string;
    documento: CargoDeLaHoja["documento"];
    fecha: string | null;
    importe: Readonly<{ moneda: string; monto: string }>;
  }>[];
}>;

export type ElCobro = Readonly<{ entro: false }> | (Readonly<{ entro: true }> & CobroEncontrado);

export type PropsDePantallaDeCobrarDeuda = Readonly<{
  hoja: HojaDeCobrarDeuda;
  textos: TextosDeCobrarDeuda;
  textosDeCobrar: TextosDeCobrar;
  /** `cuenta_corriente.cobrar_a_cuenta` e `ingresos_de_dinero.registrar`: sin alguno «Cobrar» sale apagado y se dice cuál pedir. Ayuda: el servidor decide. */
  puedeCobrar: boolean;
  motivoSinPermiso: string | null;
  cobrar: (pedido: unknown) => Promise<Respuesta<DeudaCobrada>>;
  /** Cuánto va a cada deuda antes de confirmar: lo calcula el SERVIDOR con la misma función que el cobro. */
  previsualizar: (pedido: unknown) => Promise<Respuesta<RepartoMostrado>>;
  /** «¿Entró el cobro de este intento?»: lo que se pregunta tras un corte o una recarga. */
  buscarElCobro: (pedido: unknown) => Promise<Respuesta<ElCobro>>;
  /** De qué es el intento (empresa y cliente), para conservar su clave hasta saber la respuesta. */
  intentoDe: string;
  esperaDeLaVistaPreviaMs?: number;
  /** El ticket por el que se llegó: su deuda arranca marcada. */
  ticketId?: string | undefined;
  nuevoId?: () => string;
  esperaEntreVerificacionesMs?: number | undefined;
}>;

/**
 * «Cobrar deuda» (DEC-CCL-030 a 032): el cliente y lo que debe en las sucursales de quien cobra, qué está pagando, la caja, uno o varios medios y «Cobrar». El cliente puede pagar una parte; de más
 * solo en efectivo, y la diferencia es vuelto. El servidor reparte, valida el tope y decide todo. Con el pedido en vuelo, incierto o hecho nada se edita y la clave es una por intento: un doble clic
 * o un reintento tras un corte no cobra dos veces. Si la deuda cambió, se vuelve a leer y se dice.
 */
export function PantallaDeCobrarDeuda({
  hoja,
  textos,
  textosDeCobrar,
  puedeCobrar,
  motivoSinPermiso,
  cobrar,
  previsualizar,
  buscarElCobro,
  intentoDe,
  esperaDeLaVistaPreviaMs = ESPERA_DE_LA_VISTA_PREVIA_MS,
  ticketId,
  nuevoId = uuid,
  esperaEntreVerificacionesMs,
}: PropsDePantallaDeCobrarDeuda) {
  const router = useRouter();
  const cajas = cajasDeLaDeuda(hoja);
  const [cajaId, setCajaId] = useState(() => cajaInicial(cajas));
  const [marcadas, setMarcadas] = useState(() => marcadasAlAbrir(hoja, ticketId));
  const [pagos, setPagos] = useState<readonly PagoEnEdicion[]>(() => {
    const inicial = pagoInicialDeLaDeuda(hoja, nuevoId());
    return inicial === null ? [] : [inicial];
  });
  // Lo que se mandó: el recibo se arma con la deuda y los importes de ESE momento, no con lo que se relea después.
  const [enviado, setEnviado] = useState<Readonly<{
    hoja: HojaDeCobrarDeuda;
    pagos: readonly PagoEnEdicion[];
  }> | null>(null);
  const { envio, deudaCambio } = useEnvio({
    intentoDe,
    clienteId: hoja.cliente.id,
    cobrar,
    buscarElCobro,
    esperaEntreVerificacionesMs,
  });
  useEffect(() => {
    if (deudaCambio) router.refresh();
  }, [deudaCambio, router]);

  const cuenta = cuentaDeLaDeuda(hoja, pagos);
  const primero = marcadasEnOrden(hoja, marcadas);
  const llave = cuenta.seCobra === null ? null : llaveDeLaVista(hoja, cuenta.seCobra, primero);
  const [respuestaDeLaVista, setRespuestaDeLaVista] = useState<Readonly<{
    llave: string;
    respuesta: Respuesta<RepartoMostrado> | null;
  }> | null>(null);
  const pedidoDeVista = useRef(0);
  const laVista = useRef({ previsualizar, seCobra: cuenta.seCobra, primero });
  useEffect(() => {
    laVista.current = { previsualizar, seCobra: cuenta.seCobra, primero };
  });
  // La vista previa: al cambiar la llave, una lectura al servidor; solo cuenta la respuesta del último pedido.
  useEffect(() => {
    const numero = ++pedidoDeVista.current;
    if (llave === null) return;
    const espera = setTimeout(() => {
      const { previsualizar: leer, seCobra, primero: marcadasAhora } = laVista.current;
      const anotar = (respuesta: Respuesta<RepartoMostrado> | null) => {
        if (numero === pedidoDeVista.current) setRespuestaDeLaVista({ llave, respuesta });
      };
      void leer({
        clienteId: hoja.cliente.id,
        monto: seCobra,
        ...(marcadasAhora.length === 0 ? {} : { primero: marcadasAhora }),
      }).then(anotar, () => {
        anotar(null);
      });
    }, esperaDeLaVistaPreviaMs);
    return () => {
      clearTimeout(espera);
    };
  }, [llave, hoja.cliente.id, esperaDeLaVistaPreviaMs]);
  const vigente =
    llave !== null && respuestaDeLaVista?.llave === llave ? respuestaDeLaVista.respuesta : null;
  const vista = vigente?.ok === true ? vigente.dato : null;

  const medios = hoja.opciones?.medios ?? [];
  const hecho = envio.estado.tipo === "hecho" ? envio.estado : null;
  const verificando = envio.estado.tipo === "averiguando";
  const congelado = envio.estado.tipo === "enviando" || verificando || hecho !== null;

  if (hecho !== null && hecho.yaEstaba) {
    // Un cobro que había entrado: lo que se aplicó, según el servidor.
    const encontrado = hecho.valor as CobroEncontrado;
    return (
      <Recibo textos={textos}>
        <ul className={estilos["ordenes"]}>
          {encontrado.imputaciones.map((i) => (
            <li key={i.cargoId}>
              {i.fecha === null
                ? SIN_DATO
                : i.documento === null
                  ? formatearFecha(i.fecha)
                  : nombreDeLaDeuda(
                      {
                        cargoId: i.cargoId,
                        documento: i.documento,
                        fecha: i.fecha,
                        falta: i.importe,
                        ticketId: null,
                      },
                      textos,
                    )}{" "}
              {formatearImporte(i.importe.monto)}
            </li>
          ))}
        </ul>
      </Recibo>
    );
  }
  const cobrado = hecho === null ? null : (hecho.valor as DeudaCobrada);

  if (cobrado !== null && enviado !== null) {
    const recibo = cuentaDeLaDeuda(enviado.hoja, enviado.pagos);
    const deudas = new Map(enviado.hoja.deudas.map((d) => [d.cargoId, d]));
    return (
      <Recibo textos={textos}>
        <ul className={estilos["ordenes"]}>
          {lineasDeLoCobrado(recibo).map((l) => (
            <li key={l.clave}>
              {l.medio} {l.importe}
            </li>
          ))}
        </ul>
        <h2>{textos.quePaga}</h2>
        <ul className={estilos["ordenes"]}>
          {cobrado.imputaciones.map((i) => {
            const deuda = deudas.get(i.cargoId);
            return (
              <li key={i.cargoId}>
                {deuda === undefined ? SIN_DATO : nombreDeLaDeuda(deuda, textos)}{" "}
                {formatearImporte(i.importe.monto)}
              </li>
            );
          })}
        </ul>
        <dl className={estilos["condiciones"]}>
          {recibo.vuelto === null ? null : (
            <div>
              <dt>{textos.vuelto}</dt>
              <dd>{formatearImporte(recibo.vuelto)}</dd>
            </div>
          )}
          <div>
            <dt>{textos.total}</dt>
            <dd>{formatearImporte(quedaDebiendo(enviado.hoja, cobrado.total))}</dd>
          </div>
        </dl>
      </Recibo>
    );
  }

  const cajaElegida = cajas.some((c) => c.cajaId === cajaId);
  const puede = puedeCobrar && cajaElegida && cuenta.seCobra !== null && vista !== null;
  const hayDeuda = hoja.deudas.length > 0;
  const alCobrar = () => {
    if (!puede || congelado) return;
    const pedido = pedidoDeCobrarDeuda({ hoja, cajaId, cuenta, marcadas, vista });
    if (pedido === null) return;
    setEnviado({ hoja, pagos });
    envio.enviar(pedido);
  };
  const cambiarPago = (claveDeLaFila: string, nuevo: PagoEnEdicion) => {
    setPagos((previos) => previos.map((p) => (p.clave === claveDeLaFila ? nuevo : p)));
  };

  return (
    <div className={estilos["cuerpo"]}>
      <dl className={estilos["condiciones"]}>
        <div>
          <dt>{textos.cliente}</dt>
          <dd>{hoja.cliente.nombre ?? SIN_DATO}</dd>
        </div>
        <div>
          <dt>{textos.total}</dt>
          <dd>{formatearImporte(hoja.total.monto)}</dd>
        </div>
      </dl>
      {hoja.hayDeudaEnOtraSucursal ? <Aviso tono="aviso">{textos.otraSucursal}</Aviso> : null}
      {hoja.tieneSaldoAFavor ? <Aviso tono="aviso">{textos.saldoAFavor}</Aviso> : null}
      {!hayDeuda ? null : (
        <fieldset className={estilos["ordenes"]} disabled={congelado}>
          <legend>{textos.quePaga}</legend>
          {hoja.deudas.map((d) => (
            <Casilla
              key={d.cargoId}
              dato="deuda-que-se-paga"
              etiqueta={`${nombreDeLaDeuda(d, textos)} · ${textos.falta} ${formatearImporte(d.falta.monto)}`}
              marcada={marcadas.includes(d.cargoId)}
              alCambiar={(marcada) => {
                setMarcadas((previas) =>
                  marcada ? [...previas, d.cargoId] : previas.filter((id) => id !== d.cargoId),
                );
              }}
              apagada={congelado}
            />
          ))}
        </fieldset>
      )}
      {!hayDeuda ? null : (
        <>
          {cajas.length === 0 ? (
            <Aviso tono="aviso">{textos.sinCaja}</Aviso>
          ) : (
            <Selector
              dato="caja-de-cobro-a-cuenta"
              etiqueta={textos.caja}
              textoDeElegir={textosDeCobrar.sinElegir}
              valor={cajaId}
              alCambiar={setCajaId}
              opciones={cajas.map((c) => ({ valor: c.cajaId, etiqueta: c.etiqueta }))}
              deshabilitado={congelado}
            />
          )}
          {hoja.opciones === null
            ? null
            : pagos.map((pago, indice) => (
                <FilaDeCobro
                  key={pago.clave}
                  pago={pago}
                  estado={
                    cuenta.filas[indice] ?? {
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
          {hoja.opciones !== null &&
          pagos.length > 0 &&
          pagos.length < MAXIMO_DE_COBROS_POR_TICKET ? (
            <div>
              <Boton
                variante="secundaria"
                deshabilitado={congelado}
                alTocar={() => {
                  const otro = pagoAdicional(nuevoId(), medios, pagos, null);
                  if (otro !== null) setPagos((previos) => [...previos, otro]);
                }}
              >
                {textosDeCobrar.agregarOtroMedio}
              </Boton>
            </div>
          ) : null}
          {cuenta.vuelto === null ? null : (
            <dl className={estilos["condiciones"]}>
              <div>
                <dt>{textos.vuelto}</dt>
                <dd>{formatearImporte(cuenta.vuelto)}</dd>
              </div>
            </dl>
          )}
          {cuenta.superaLaDeuda ? (
            <Aviso tono="aviso">{topeDeLaDeuda(formatearImporte(hoja.total.monto))}</Aviso>
          ) : null}
          {vista === null ? null : <VistaDelReparto hoja={hoja} vista={vista} textos={textos} />}
          {vigente?.ok === false && !cuenta.superaLaDeuda ? (
            <ErrorDeRespuesta error={vigente.error} />
          ) : null}
          {cajaElegida ? (
            <p className={estilos["suave"]}>{entraEnLaCaja(fechaDeLaCaja(cajas, cajaId))}</p>
          ) : null}
        </>
      )}
      {motivoSinPermiso === null ? null : <Aviso tono="aviso">{motivoSinPermiso}</Aviso>}
      {envio.estado.tipo === "rechazado" ? <ErrorDeRespuesta error={envio.estado.rechazo} /> : null}
      <div className={estilos["acciones"]}>
        <a className={estilos["secundario"]} href={RUTA_DE_COBRAR_DEUDA}>
          {textos.cancelar}
        </a>
        {!hayDeuda ? null : (
          <Boton
            deshabilitado={!puede || verificando || !envio.enLinea}
            motivo={
              !envio.enLinea
                ? textosDeCobrar.noSePuedeEnviar
                : verificando
                  ? textosDeCobrar.verificando
                  : undefined
            }
            enviando={envio.estado.tipo === "enviando"}
            textoEnviando={textosDeCobrar.enviando}
            alTocar={alCobrar}
          >
            {cuenta.seCobra === null
              ? textos.titulo
              : cobrarImporte(formatearImporte(cuenta.seCobra))}
          </Boton>
        )}
      </div>
    </div>
  );
}

/** El envío de la pantalla: el cobro y la pregunta «¿entró?», con la clave que se conserva. */
function useEnvio(p: {
  intentoDe: string;
  clienteId: string;
  cobrar: PropsDePantallaDeCobrarDeuda["cobrar"];
  buscarElCobro: PropsDePantallaDeCobrarDeuda["buscarElCobro"];
  esperaEntreVerificacionesMs: number | undefined;
}) {
  const envio = useCobroDeDeuda<DeudaCobrada | CobroEncontrado>({
    intentoDe: p.intentoDe,
    mandar: p.cobrar,
    preguntar: async (claveIdempotencia) => {
      const r = await p.buscarElCobro({ claveIdempotencia, clienteId: p.clienteId });
      if (!r.ok) return r;
      return {
        ok: true,
        dato: r.dato.entro ? { entro: true, valor: r.dato } : { entro: false },
      };
    },
    esperaEntreVerificacionesMs: p.esperaEntreVerificacionesMs,
  });
  const deudaCambio =
    envio.estado.tipo === "rechazado" && envio.estado.rechazo.codigo === "VENTAS_DEUDA_CAMBIO";
  return { envio, deudaCambio };
}

function Recibo({
  textos,
  children,
}: Readonly<{ textos: TextosDeCobrarDeuda; children: ReactNode }>) {
  return (
    <div className={estilos["cuerpo"]} role="status">
      <div className={estilos["encabezado"]}>
        <Insignia tono="exito">{textos.registrado}</Insignia>
      </div>
      {children}
      <div className={estilos["acciones"]}>
        <EnlaceDeAccion href={RUTA_DE_COBRAR_DEUDA}>{textos.titulo}</EnlaceDeAccion>
      </div>
    </div>
  );
}

/** «Cómo se reparte»: lo que el servidor dijo que irá a cada deuda, antes de confirmar. */
function VistaDelReparto({
  hoja,
  vista,
  textos,
}: Readonly<{ hoja: HojaDeCobrarDeuda; vista: RepartoMostrado; textos: TextosDeCobrarDeuda }>) {
  const idDelTitulo = useId();
  const deudas = new Map(hoja.deudas.map((d) => [d.cargoId, d]));
  return (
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
              <th scope="col" className={estilos["numerica"]}>
                {textos.falta}
              </th>
              <th scope="col" className={estilos["numerica"]}>
                {textos.seImputa}
              </th>
            </tr>
          </thead>
          <tbody>
            {vista.imputaciones.map((i) => {
              const deuda = deudas.get(i.cargoId);
              return (
                <tr key={i.cargoId}>
                  <td>{deuda === undefined ? SIN_DATO : nombreDeLaDeuda(deuda, textos)}</td>
                  <td className={estilos["numerica"]}>
                    {deuda === undefined ? SIN_DATO : formatearImporte(deuda.falta.monto)}
                  </td>
                  <td className={estilos["numerica"]}>{formatearImporte(i.importe.monto)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
