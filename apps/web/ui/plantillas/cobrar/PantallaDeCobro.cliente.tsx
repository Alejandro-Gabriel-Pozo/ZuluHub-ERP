"use client";

import { SucursalDelTotal } from "../../patrones/SucursalDelArmazon.cliente";
import { useEffect, useId, useRef, useState } from "react";
import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";
import { MAXIMO_DE_COBROS_POR_TICKET } from "../../../../../src/primitivas/dinero/limites-de-cobro";
import { Aviso } from "../../componentes/Aviso";
import { Boton } from "../../componentes/Boton.cliente";
import { VolverConPalabra } from "../../componentes/VolverConPalabra";
import { AvisoDeEnvio } from "../../patrones/AvisoDeEnvio";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import { RevisarSiEntro } from "../../patrones/revisar-si-entro";
import { useEnLinea } from "../../patrones/useEnLinea";
import { FranjaSinConexion } from "../../patrones/FranjaSinConexion.cliente";
import { formatearImporte } from "../../patrones/formato-fiscal";
import estilos from "./Cobrar.module.css";
import { FilaDeCobro } from "./FilaDeCobro.cliente";
import { HojaDeDividirEnElCobro } from "./HojaDeDividirEnElCobro.cliente";
import { LineaDelEstado } from "./LineaDelEstado";
import { filasDelReparto } from "./modelo-de-reparto-en-el-cobro";
import { esElRechazoGenerico, RechazoDelCobro, ResumenDelCobro } from "./RechazoDelCobro.cliente";
import { BotonDeCobrar } from "./BotonDeCobrar.cliente";
import { esImporteEnCero } from "../venta/modelo-de-la-cuenta";
import { confirmacionesDeLaVenta } from "./confirmaciones-de-la-venta";
import { ResultadoDelCobro } from "./ResultadoDelCobro.cliente";
import {
  estadoDelCobro,
  lineaDeEstado,
  medioInicial,
  pagoAdicional,
  pagoNuevo,
  pedidoDeCobro,
  type IdsDeLaVenta,
  type PagoEnEdicion,
  type VentaCobrada,
} from "./modelo-de-cobro";
import { useEnvioDelPedido, useOlvidarElRechazo, VentaEnCurso } from "./useEnvioDelPedido.cliente";
import { useRevisarSiEntro } from "./useRevisarSiEntro.cliente";
import { useVentaSinCobro } from "./useVentaSinCobro.cliente";
import type { PropsDePantallaDeCobro } from "./props-de-la-pantalla-de-cobro";
import { olvidandoElRechazo, useOlvidarAlSalirDelResultado } from "./useCobroRegistrado.cliente";

const uuid = (): string => crypto.randomUUID();

/**
 * La vista de COBRAR (no una hoja: la maqueta la dibuja como una pantalla con «‹ Volver a la cuenta» y un pie fijo; DDD:294) (maqueta `venta-rapida-v4.html`): el total, una fila por medio de pago, «Agregar otro medio», lo que falta o el vuelto, y «Cobrar». El servidor decide todo lo que importa
 * (qué medios, cuentas y datos se ofrecen, si la caja está abierta, si el precio cambió, si los cobros cuadran): la pantalla solo ofrece lo que él ofreció y le manda el pedido. El vuelto es solo
 * presentación (`calcularVuelto`): al servidor llega lo que queda en caja. Cualquier error de negocio sale como el genérico ya aprobado.
 *
 * Idempotencia: la clave de idempotencia, el id de la cuenta, el del ejemplar y los de las líneas se generan UNA vez y se repiten en cada reintento; un doble toque es un solo envío (la guarda es
 * síncrona) y, mientras el resultado es incierto, no se puede volver ni editar: otra clave u otro pedido podría duplicar el cobro. Tras cobrar, la hoja no se cierra: solo «Nueva venta» (o
 * anular) sigue, para no cobrar dos veces la misma cuenta.
 */
export function PantallaDeCobro({
  cuenta,
  total,
  preparado,
  textos,
  cobrar,
  anular,
  imprimir,
  alVolver,
  alNuevaVenta,
  nuevoId = uuid,
  esperaEntreVerificacionesMs,
  esperaAlAbrir,
  ventaCobrada,
  confirmoCero = false,
  cuentaExistente,
  deLaDivision,
  dividirPorPorcentaje,
  aCuenta,
  aviso,
  registro,
  recuperada,
  eleccion,
}: PropsDePantallaDeCobro) {
  const medios = preparado.estado === "LISTO" ? preparado.opciones.medios : [];
  // La mesa con total $ 0 no lleva medios de pago: se cierra con el aviso (DEC-VEN-192).
  const aCero = cuentaExistente !== undefined && esImporteEnCero(total.monto);
  const [pagos, setPagos] = useState<readonly PagoEnEdicion[]>(() => {
    const inicial = medioInicial(medios);
    return inicial === null || aCero ? [] : [pagoNuevo(nuevoId(), inicial.id, total.monto)];
  });
  const ids = useRef<{
    cuentaId: string;
    ejemplarId: string;
    lineas: Map<string, string>;
  } | null>(null);

  const { envio, enviar, inesperado, resolver } = useEnvioDelPedido<VentaCobrada>({
    mandar: olvidandoElRechazo(cobrar, registro),
    textos: { sinConexion: textos.noSePuedeEnviar, verificando: textos.verificando },
    esperaEntreVerificacionesMs,
    recordar: {
      operacion: "cobro",
      rotulo: textos.cobrar,
      total: total.monto,
      llave: registro?.llave,
    },
  });

  // En la mesa salir es ir a otra página: sin conexión daría la página de error del navegador y se perdería lo sin confirmar.
  const enLinea = useEnLinea();
  const sePuedeIr = cuentaExistente === undefined || enLinea;
  const [dividiendo, setDividiendo] = useState(false);
  const idDelTitulo = useId();
  // Con el ticket del cliente a la vista, la barra es la suya (`TicketDelCliente`): esta no se dibuja.
  const [viendoElTicket, setViendoElTicket] = useState(false);
  const [rechazoYaVisto, setRechazoYaVisto] = useState<ErrorPublico | null>(null);

  const idsDeLaVenta = (): IdsDeLaVenta => {
    ids.current ??= {
      cuentaId: cuentaExistente?.cuentaId ?? nuevoId(),
      ejemplarId: nuevoId(),
      lineas: new Map(),
    };
    for (const linea of cuenta) {
      if (!ids.current.lineas.has(linea.clave)) ids.current.lineas.set(linea.clave, nuevoId());
    }
    registro?.anotar(ids.current.cuentaId, ids.current.ejemplarId, "0.00");
    return ids.current;
  };

  const estado = estadoDelCobro(total, pagos, medios);
  const aCuentaVendida = useVentaSinCobro({
    registro,
    aCuenta:
      aCuenta === undefined
        ? undefined
        : { ...aCuenta, confirmar: olvidandoElRechazo(aCuenta.confirmar, registro) },
    total,
    textosDelCobro: textos,
    cuenta,
    cuentaExistente,
    confirmoCero,
    idsDeLaVenta,
    esperaEntreVerificacionesMs,
  });
  const { revisar, encontrada } = useRevisarSiEntro(
    () =>
      ids.current === null ? null : { ...ids.current, vuelto: estado.vuelto?.vuelto ?? "0.00" },
    resolver,
  );
  // Lo registrado que se conoce por preguntar: al recargar (DEC-VEN-165) o con «Ver si entró» (DEC-VEN-170).
  const registrada = recuperada ?? encontrada;
  const ventaHecha =
    registrada?.venta ??
    ventaCobrada ??
    (envio.estado.tipo === "hecho" ? envio.estado.valor : null) ??
    aCuentaVendida.venta;
  const hecho = ventaHecha !== null;
  useOlvidarAlSalirDelResultado(hecho, registro);
  useOlvidarElRechazo(eleccion, envio);
  // Sin caja lista solo se muestra el resultado de lo que no movió la caja o de lo que ya estaba registrado.
  const sinCobroEnCaja = aCuentaVendida.venta !== null || registrada !== undefined;
  // Con un envío en curso, incierto o hecho nada se edita ni se vuelve: otro pedido con la misma clave sería un error, y con otra clave podría cobrar dos veces.
  const congelado = envio.enCurso || envio.estado.tipo === "incierto" || hecho;

  // DEC-STK-011: «Confirmar» (en `RechazoDelCobro`) reenvía el MISMO pedido confirmando que va a quedar en negativo; «Cobrar» solo no confirma.
  const cobrarConfirmando = (confirmaElNegativo: boolean) => {
    // Los primeros instantes tras abrir la vista un toque se ignora: el segundo toque de un doble toque en «Cobrar» de la venta no cobra (decisión 171).
    if (esperaAlAbrir?.current === true) return;
    if (preparado.estado !== "LISTO" || !estado.listo || estado.vuelto === null) return;
    const idsDelIntento = idsDeLaVenta();
    registro?.anotar(idsDelIntento.cuentaId, idsDelIntento.ejemplarId, estado.vuelto.vuelto);
    const pedido = pedidoDeCobro({
      ids: idsDelIntento,
      cajaId: preparado.cajaId,
      cuenta,
      total,
      pagos,
      medios: preparado.opciones.medios,
      vuelto: estado.vuelto,
      confirmaciones: confirmacionesDeLaVenta(confirmoCero || aCero, confirmaElNegativo),
      sinLineas: cuentaExistente !== undefined,
    });
    if (pedido !== null) enviar(pedido);
  };
  const alCobrar = () => {
    cobrarConfirmando(false);
  };
  // «Usar en el cobro»: una fila por parte con su importe y un medio distinto si hay (se cambia en cada fila); no cobra nada.
  const usarElReparto = (importes: readonly string[]) => {
    const filas = filasDelReparto(importes, medios, nuevoId);
    if (filas.length > 0) setPagos(filas);
    setDividiendo(false);
  };

  const cambiarPago = (clave: string, pago: PagoEnEdicion) => {
    setPagos((previos) => previos.map((p) => (p.clave === clave ? pago : p)));
  };

  const rechazoDelCobro =
    envio.estado.tipo === "rechazado" &&
    esElRechazoGenerico(envio.estado.rechazo) &&
    envio.estado.rechazo !== rechazoYaVisto
      ? envio.estado.rechazo
      : null;
  const enResultado =
    (hecho && (preparado.estado === "LISTO" || sinCobroEnCaja)) || rechazoDelCobro !== null;
  const titulo = enResultado ? textos.resultado : textos.titulo;

  // El foco va al título al abrir la vista y cada vez que cambia de «Cobro» a «Resultado» (y al revés).
  const tituloRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    tituloRef.current?.focus();
  }, [enResultado, viendoElTicket]);

  const cuerpo =
    ventaHecha !== null && (preparado.estado === "LISTO" || sinCobroEnCaja) ? (
      <ResultadoDelCobro
        venta={ventaHecha}
        medios={preparado.estado === "LISTO" ? preparado.opciones.medios : []}
        cajaId={preparado.estado === "LISTO" ? preparado.cajaId : null}
        aCuenta={registrada?.venta.aCuenta ?? aCuentaVendida.venta !== null}
        cargadoA={registrada === undefined ? aCuentaVendida.cargadoA : registrada.cargadoA}
        vuelto={registrada?.vuelto ?? estado.vuelto?.vuelto ?? "0.00"}
        textos={textos}
        anular={anular}
        imprimir={imprimir}
        alCambiarLaVista={setViendoElTicket}
        alNuevaVenta={() => {
          registro?.olvidar();
          alNuevaVenta();
        }}
        deLaMesa={cuentaExistente !== undefined}
        deLaDivision={deLaDivision}
        nuevoId={nuevoId}
        esperaEntreVerificacionesMs={esperaEntreVerificacionesMs}
      />
    ) : rechazoDelCobro !== null ? (
      <div className={estilos["cuerpo"]}>
        <Aviso tono="peligro">{textos.noSePudo}</Aviso>
        <ResumenDelCobro textos={textos} total={total} pagos={pagos} medios={medios} />
        <Boton
          ancho="completo"
          alTocar={() => {
            setRechazoYaVisto(rechazoDelCobro);
          }}
        >
          {textos.volverAlCobro}
        </Boton>
      </div>
    ) : (
      <>
        <div className={estilos["cuerpo"]}>
          <p className={estilos["total"]}>
            <span>{textos.total}</span>
            <strong data-total-del-cobro>{formatearImporte(total.monto)}</strong>
          </p>
          <SucursalDelTotal />
          {aviso}
          {preparado.estado === "LISTO"
            ? pagos.map((pago, indice) => (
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
                  opciones={preparado.opciones}
                  textos={textos}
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
              ))
            : null}
          {preparado.estado === "LISTO" && !aCero && pagos.length < MAXIMO_DE_COBROS_POR_TICKET ? (
            <Boton
              variante="secundaria"
              deshabilitado={congelado}
              alTocar={() => {
                const otro = pagoAdicional(
                  nuevoId(),
                  preparado.opciones.medios,
                  pagos,
                  estado.vuelto?.falta ?? null,
                );
                if (otro !== null) setPagos((previos) => [...previos, otro]);
              }}
            >
              {textos.agregarOtroMedio}
            </Boton>
          ) : null}
          {preparado.estado === "LISTO" &&
          !aCero &&
          dividirPorPorcentaje !== undefined &&
          cuentaExistente !== undefined ? (
            <Boton
              variante="secundaria"
              deshabilitado={congelado}
              alTocar={() => {
                setDividiendo(true);
              }}
            >
              {dividirPorPorcentaje.dividirLaCuenta}
            </Boton>
          ) : null}
          {aCuentaVendida.boton(congelado)}
          <LineaDelEstado linea={lineaDeEstado(estado.vuelto)} textos={textos} />
          {envio.estado.tipo === "rechazado" && !esElRechazoGenerico(envio.estado.rechazo) ? (
            <RechazoDelCobro
              rechazo={envio.estado.rechazo}
              textos={textos}
              puedeEnviar={envio.puedeEnviar}
              alConfirmar={() => {
                cobrarConfirmando(true);
              }}
              alCancelar={envio.reiniciar}
            />
          ) : null}
          {inesperado === null ? null : <ErrorDeRespuesta error={inesperado} />}
        </div>
        <div className={estilos["pie"]}>
          <RevisarSiEntro value={revisar}>
            <AvisoDeEnvio operacion="cobro" envio={envio} />
          </RevisarSiEntro>
          <BotonDeCobrar
            totalACero={aCero ? total.monto : null}
            textos={textos}
            deshabilitado={preparado.estado !== "LISTO" || !estado.listo || envio.apagado}
            motivo={envio.motivoDelBoton}
            enviando={envio.enCurso}
            sinConexion={envio.bloqueado ? envio.motivoQueNoPuede : undefined}
            alCobrar={alCobrar}
          />
        </div>
      </>
    );

  if (aCuentaVendida.hoja !== null && encontrada === undefined) {
    return (
      <RevisarSiEntro value={revisar}>
        <VentaEnCurso
          value={registro && { llave: registro.llave, salir: sePuedeIr ? alVolver : null }}
        >
          {aCuentaVendida.hoja}
        </VentaEnCurso>
      </RevisarSiEntro>
    );
  }

  if (dividiendo && dividirPorPorcentaje !== undefined) {
    return (
      <HojaDeDividirEnElCobro
        total={total}
        textos={textos}
        textosDeDividir={dividirPorPorcentaje}
        alUsar={usarElReparto}
        alVolver={() => {
          setDividiendo(false);
        }}
      />
    );
  }

  return (
    <section
      className={`${estilos["vista"] ?? ""} ${estilos["vistaDeCobro"] ?? ""}`}
      aria-labelledby={viendoElTicket ? undefined : idDelTitulo}
      data-resultado-de-operacion={enResultado ? "" : undefined}
    >
      <FranjaSinConexion texto={textos.sinConexion} />
      {viendoElTicket ? null : (
        <header className={estilos["encabezado"]}>
          {enResultado ? null : (
            <VolverConPalabra
              etiqueta={textos.volverALaCuenta}
              deshabilitado={
                congelado && !(envio.puedeDejarlo && registro !== undefined && sePuedeIr)
              }
              alTocar={alVolver}
            />
          )}
          <h2 id={idDelTitulo} ref={tituloRef} tabIndex={-1} className={estilos["titulo"]}>
            {titulo}
          </h2>
        </header>
      )}
      {cuerpo}
    </section>
  );
}
