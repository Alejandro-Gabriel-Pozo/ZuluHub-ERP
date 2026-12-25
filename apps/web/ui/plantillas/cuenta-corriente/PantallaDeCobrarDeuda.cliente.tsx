"use client";

import { useEffect, useState } from "react";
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
import { useEnvioDelPedido } from "../cobrar/useEnvioDelPedido.cliente";
import estilos from "./CuentaCorriente.module.css";
import { cajaInicial } from "./modelo-de-cobranza-a-cuenta";
import {
  cajasDeLaDeuda,
  cuentaDeLaDeuda,
  fechaDeLaCaja,
  lineasDeLoCobrado,
  marcadasAlAbrir,
  nombreDeLaDeuda,
  pagoInicialDeLaDeuda,
  pedidoDeCobrarDeuda,
  quedaDebiendo,
  type HojaDeCobrarDeuda,
} from "./modelo-de-cobrar-deuda";
import { SIN_DATO } from "./modelo-de-cuenta-corriente";
import { RUTA_DE_COBRAR_DEUDA } from "./rutas-de-cuenta-corriente";
import { cobrarImporte, entraEnLaCaja } from "./textos-de-cobrar-a-cuenta";
import { topeDeLaDeuda, type TextosDeCobrarDeuda } from "./textos-de-cobrar-deuda";

const uuid = (): string => crypto.randomUUID();

export type DeudaCobrada = Readonly<{
  total: Readonly<{ moneda: string; monto: string }>;
  imputaciones: readonly Readonly<{
    cargoId: string;
    importe: Readonly<{ moneda: string; monto: string }>;
  }>[];
  yaExistia: boolean;
}>;

export type PropsDePantallaDeCobrarDeuda = Readonly<{
  hoja: HojaDeCobrarDeuda;
  textos: TextosDeCobrarDeuda;
  textosDeCobrar: TextosDeCobrar;
  /** `cuenta_corriente.cobrar_a_cuenta` e `ingresos_de_dinero.registrar`: sin alguno «Cobrar» sale apagado y se dice cuál pedir. Ayuda: el servidor decide. */
  puedeCobrar: boolean;
  motivoSinPermiso: string | null;
  cobrar: (pedido: unknown) => Promise<Respuesta<DeudaCobrada>>;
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
  const [clave] = useState(nuevoId);
  // Lo que se mandó: el recibo se arma con la deuda y los importes de ESE momento, no con lo que se relea después.
  const [enviado, setEnviado] = useState<Readonly<{
    hoja: HojaDeCobrarDeuda;
    pagos: readonly PagoEnEdicion[];
  }> | null>(null);
  const { envio, enviar, inesperado } = useEnvioDelPedido<DeudaCobrada>({
    mandar: cobrar,
    textos: {
      sinConexion: textosDeCobrar.noSePuedeEnviar,
      verificando: textosDeCobrar.verificando,
    },
    esperaEntreVerificacionesMs,
  });
  const deudaCambio =
    envio.estado.tipo === "rechazado" && envio.estado.rechazo.codigo === "VENTAS_DEUDA_CAMBIO";
  useEffect(() => {
    if (deudaCambio) router.refresh();
  }, [deudaCambio, router]);

  const medios = hoja.opciones?.medios ?? [];
  const cobrado = envio.estado.tipo === "hecho" ? envio.estado.valor : null;
  const congelado = envio.enCurso || envio.estado.tipo === "incierto" || cobrado !== null;

  if (cobrado !== null && enviado !== null) {
    const recibo = cuentaDeLaDeuda(enviado.hoja, enviado.pagos);
    const deudas = new Map(enviado.hoja.deudas.map((d) => [d.cargoId, d]));
    return (
      <div className={estilos["cuerpo"]} role="status">
        <div className={estilos["encabezado"]}>
          <Insignia tono="exito">{textos.registrado}</Insignia>
        </div>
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
        <div className={estilos["acciones"]}>
          <EnlaceDeAccion href={RUTA_DE_COBRAR_DEUDA}>{textos.titulo}</EnlaceDeAccion>
        </div>
      </div>
    );
  }

  const cuenta = cuentaDeLaDeuda(hoja, pagos);
  const cajaElegida = cajas.some((c) => c.cajaId === cajaId);
  const puede = puedeCobrar && cajaElegida && cuenta.seCobra !== null;
  const hayDeuda = hoja.deudas.length > 0;
  const alCobrar = () => {
    if (!puede) return;
    const pedido = pedidoDeCobrarDeuda({ clave, hoja, cajaId, cuenta, marcadas });
    if (pedido === null) return;
    setEnviado({ hoja, pagos });
    enviar(pedido);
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
          {cajaElegida ? (
            <p className={estilos["suave"]}>{entraEnLaCaja(fechaDeLaCaja(cajas, cajaId))}</p>
          ) : null}
        </>
      )}
      {motivoSinPermiso === null ? null : <Aviso tono="aviso">{motivoSinPermiso}</Aviso>}
      {envio.estado.tipo === "rechazado" ? <ErrorDeRespuesta error={envio.estado.rechazo} /> : null}
      {inesperado === null ? null : <ErrorDeRespuesta error={inesperado} />}
      <div className={estilos["acciones"]}>
        <a className={estilos["secundario"]} href={RUTA_DE_COBRAR_DEUDA}>
          {textos.cancelar}
        </a>
        {!hayDeuda ? null : (
          <Boton
            deshabilitado={!puede || envio.bloqueado}
            motivo={envio.motivoQueNoPuede}
            enviando={envio.enCurso}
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
