"use client";

import { useContext, useEffect, useId, useRef, useState } from "react";
import {
  errorDeCodigo,
  type ErrorPublico,
} from "../../../../../src/capacidades/experiencia/respuesta";
import { Aviso } from "../../componentes/Aviso";
import { Boton } from "../../componentes/Boton.cliente";
import { VolverConPalabra } from "../../componentes/VolverConPalabra";
import { Selector } from "../../componentes/Selector";
import { AvisoDeEnvio } from "../../patrones/AvisoDeEnvio";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import { useEsperaTrasElAviso } from "../../patrones/useEsperaTrasElAviso";
import { formatearImporte } from "../../patrones/formato-fiscal";
import estilos from "./Cobrar.module.css";
import { pideConfirmarElNegativo } from "./confirmaciones-de-la-venta";
import {
  superaElLimite,
  type ClienteElegidoAlVender,
  type ClienteParaElegirAlVender,
  type TextosDeVenderACuenta,
  type VentaACuentaDelCobro,
  type VentaACuenta,
} from "./modelo-de-vender-a-cuenta";
import type { TextosDeCobrar } from "./textos-de-cobrar";
import { rotuloDelCuit, rotuloDelPlazo } from "./textos-de-vender-a-cuenta";
import { useEnvioDelPedido, VentaEnCurso } from "./useEnvioDelPedido.cliente";

export type PropsDeHojaDeVenderACuenta = Readonly<{
  /** El total de la venta: el que cotizó el servidor y vio quien vende (es el `totalEsperado`). */
  total: Readonly<{ moneda: string; monto: string }>;
  /** Los clientes, el saldo de uno y la confirmación (acciones de servidor). */
  aCuenta: VentaACuentaDelCobro;
  textos: TextosDeVenderACuenta;
  textosDelCobro: TextosDeCobrar;
  /** El pedido de confirmar con los ids de la venta (los mismos del intento de cobro) y el cliente elegido. */
  pedidoDeLaVenta: (
    clienteId: string,
    confirmaElNegativo: boolean,
    excesoVisto: Readonly<{ moneda: string; monto: string }> | undefined,
  ) => Readonly<Record<string, unknown>> | null;
  /** Solo la mesa: la cuenta de consumo ABIERTA donde se vende (la venta rápida no tiene cuenta hasta confirmar). */
  cuentaDeConsumoId?: string | undefined;
  /** La venta quedó cargada a la cuenta del cliente: el cobro muestra su resultado. */
  alVendida: (venta: VentaACuenta) => void;
  alVolver: () => void;
  esperaEntreVerificacionesMs?: number | undefined;
}>;

type Vista =
  | Readonly<{ tipo: "sin_elegir" }>
  | Readonly<{ tipo: "cargando" }>
  | Readonly<{ tipo: "listo"; cliente: ClienteElegidoAlVender }>
  | Readonly<{ tipo: "error"; error: ErrorPublico }>;

const etiquetaDelCliente = (c: ClienteParaElegirAlVender, cuit: (c: string) => string): string =>
  [c.nombre ?? "", c.cuit === null ? "" : cuit(c.cuit), rotuloDelPlazo(c.plazoDias)]
    .filter((parte) => parte !== "")
    .join(" · ");

/**
 * La hoja «Vender a cuenta corriente» (CC-5 B1b; maquetas `cuenta-corriente-elegir-cliente` y `cuenta-corriente-aprobar-exceso`): se elige el cliente, se ve su saldo, su crédito disponible y lo que pasaría con ESTA
 * venta (todo calculado por el servidor: la pantalla no suma dinero) y se confirma. El servidor decide todo lo que importa (permiso, cliente de la empresa y con cuenta habilitada, límite, total que cambió, stock):
 * la pantalla solo ofrece lo que él ofreció.
 *
 * Pasar el límite AVISA cuánto se pasa y deja confirmar (A-112 p.26, DEC-CCL-048): el aviso está a la vista antes de «Confirmar», y ese toque lleva la confirmación. Con límite CERO sigue como antes (DEC-1221):
 * «Confirmar» queda apagado y solo se puede elegir otro cliente; quien NO tiene `aprobar_exceso` ve además que no puede aprobar (lo dice el servidor). El pedido nunca lleva aprobación del exceso.
 *
 * Idempotencia: la cuenta, el ejemplar y las líneas son los del intento de cobro y el envío se fija una vez; un doble toque en «Confirmar» es UN envío (la guarda es síncrona) y, mientras el resultado es incierto, no se
 * puede cambiar de cliente ni volver: otro pedido podría cargar la venta a dos cuentas. Elegir un cliente deja su constancia de consulta; las respuestas viejas (se eligió otro después) se descartan.
 */
export function HojaDeVenderACuenta({
  total,
  aCuenta,
  textos,
  textosDelCobro,
  pedidoDeLaVenta,
  cuentaDeConsumoId,
  alVendida,
  alVolver,
  esperaEntreVerificacionesMs,
}: PropsDeHojaDeVenderACuenta) {
  const [clienteId, setClienteId] = useState("");
  const [vista, setVista] = useState<Vista>({ tipo: "sin_elegir" });
  const consulta = useRef(0);
  const clienteIdActual = useRef("");
  const idDelTitulo = useId();
  const tituloRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    tituloRef.current?.focus();
  }, []);

  const { envio, enviar, inesperado } = useEnvioDelPedido<VentaACuenta>({
    mandar: aCuenta.confirmar,
    textos: {
      sinConexion: textosDelCobro.noSePuedeEnviar,
      verificando: textosDelCobro.verificando,
    },
    esperaEntreVerificacionesMs,
    recordar: { operacion: "venta_a_cuenta", rotulo: textos.confirmar, total: total.monto },
  });
  const venta = useContext(VentaEnCurso);
  // Sin confirmar y ya sin reintentos: se puede salir de la venta sin perderlo (DEC-VEN-171).
  const salir = envio.puedeDejarlo && venta !== undefined ? venta.salir : null;
  const congelado =
    envio.enCurso || envio.estado.tipo === "incierto" || envio.estado.tipo === "hecho";

  const vendida = envio.estado.tipo === "hecho" ? envio.estado.valor : null;
  useEffect(() => {
    if (vendida !== null) alVendida(vendida);
  }, [vendida, alVendida]);

  const elegir = (id: string) => {
    setClienteId(id);
    clienteIdActual.current = id;
    consulta.current += 1;
    const esta = consulta.current;
    if (id === "") {
      setVista({ tipo: "sin_elegir" });
      return;
    }
    setVista({ tipo: "cargando" });
    void aCuenta
      .verCliente({
        clienteId: id,
        totalDeLaVenta: total.monto,
        ...(cuentaDeConsumoId === undefined ? {} : { cuentaDeConsumoId }),
      })
      .then((respuesta) => {
        if (consulta.current !== esta) return;
        setVista(
          respuesta.ok
            ? { tipo: "listo", cliente: respuesta.dato }
            : { tipo: "error", error: respuesta.error },
        );
      })
      .catch(() => {
        if (consulta.current !== esta) return;
        setVista({ tipo: "error", error: errorDeCodigo("NO_DISPONIBLE") });
      });
  };

  // Si el servidor rechazó la venta, lo que se ve del cliente puede haber cambiado (otra venta lo acercó al límite): se vuelve a pedir.
  const rechazo = envio.estado.tipo === "rechazado" ? envio.estado.rechazo : null;
  const volverAVer = useRef(elegir);
  useEffect(() => {
    volverAVer.current = elegir;
  });
  useEffect(() => {
    if (rechazo !== null && !pideConfirmarElNegativo(rechazo))
      volverAVer.current(clienteIdActual.current);
  }, [rechazo]);

  // Pasar el límite sin haberlo confirmado no es un error aparte: lo dice el aviso, con el importe nuevo, y un toque seguido no lo confirma sin leerlo.
  const porElLimite = rechazo?.codigo === "VENTAS_SUPERA_EL_LIMITE" ? rechazo : null;
  const recienRechazada = useEsperaTrasElAviso(porElLimite);
  const otroRechazo = porElLimite === null ? rechazo : null;

  const cliente = vista.tipo === "listo" ? vista.cliente : null;
  const excede = cliente !== null && superaElLimite(cliente);
  const pideAprobacion = excede && cliente.pideAprobacion;
  const suspendida = cliente?.estado === "SUSPENDIDA";
  const puedeConfirmar = cliente !== null && !pideAprobacion && !suspendida && clienteId !== "";

  const alConfirmar = () => {
    // Recién aparecido el aviso nuevo, un segundo toque no confirma lo que todavía no se leyó.
    if (!puedeConfirmar || recienRechazada()) return;
    // DEC-STK-011: tras el aviso «Va a quedar en negativo. ¿Confirmás?» (la venta no escribió nada), «Confirmar» reenvía la venta confirmando ese aviso.
    const pedido = pedidoDeLaVenta(
      clienteId,
      pideConfirmarElNegativo(envio.estado.tipo === "rechazado" ? envio.estado.rechazo : null),
      excede ? (cliente.excedeEn ?? undefined) : undefined,
    );
    if (pedido !== null) enviar(pedido);
  };

  return (
    <section className={estilos["vista"]} data-pie-que-crece="" aria-labelledby={idDelTitulo}>
      <header className={estilos["encabezado"]}>
        <VolverConPalabra
          etiqueta={salir === null ? textosDelCobro.volverAlCobro : textosDelCobro.volver}
          deshabilitado={congelado && salir === null}
          alTocar={salir ?? alVolver}
        />
        <h2 id={idDelTitulo} ref={tituloRef} tabIndex={-1} className={estilos["titulo"]}>
          {textos.titulo}
        </h2>
      </header>
      <div className={estilos["cuerpo"]}>
        <p className={estilos["total"]}>
          <span>{textosDelCobro.total}</span>
          <strong>{formatearImporte(total.monto)}</strong>
        </p>
        <Selector
          dato="cliente-a-cuenta-de-la-venta"
          etiqueta={textos.cliente}
          valor={clienteId}
          alCambiar={elegir}
          deshabilitado={congelado}
          textoDeElegir={textosDelCobro.sinElegir}
          opciones={aCuenta.clientes.map((c) => ({
            valor: c.parteId,
            etiqueta: etiquetaDelCliente(c, rotuloDelCuit),
          }))}
        />
        {vista.tipo === "error" ? <ErrorDeRespuesta error={vista.error} /> : null}
        {cliente === null ? null : (
          <>
            {suspendida ? (
              <p className={estilos["estado"]}>
                {textos.estado}: {textos.suspendida}
              </p>
            ) : null}
            <ul className={estilos["resumen"]}>
              <li>
                <span>{textos.saldoActual}</span>
                <span>{formatearImporte(cliente.saldo.monto)}</span>
              </li>
              <li>
                <span>{textos.creditoDisponible}</span>
                <span>{formatearImporte(cliente.disponible.monto)}</span>
              </li>
              <li>
                <span>{textos.estaVenta}</span>
                <span>{formatearImporte(total.monto)}</span>
              </li>
              {cliente.saldoDespues === null ? null : (
                <li>
                  <strong>{textos.saldoDespues}</strong>
                  <strong>{formatearImporte(cliente.saldoDespues.monto)}</strong>
                </li>
              )}
            </ul>
          </>
        )}
        {otroRechazo === null ? null : <ErrorDeRespuesta error={otroRechazo} />}
        {inesperado === null ? null : <ErrorDeRespuesta error={inesperado} />}
        {excede && !congelado ? (
          <Boton
            variante="secundaria"
            ancho="completo"
            alTocar={() => {
              elegir("");
            }}
          >
            {textos.elegirOtroCliente}
          </Boton>
        ) : null}
      </div>
      {/* El aviso va en el pie, arriba del botón: en un teléfono, al final del contenido quedaba tapado. */}
      <div className={estilos["pie"]}>
        {envio.estado.tipo !== "incierto" ? null : (
          // Con letra grande puede no entrar: se desplaza él, y con el teclado se llega a todo.
          <div
            className={estilos["avisoDelPie"]}
            role="region"
            aria-label={textos.confirmar}
            tabIndex={0}
          >
            <AvisoDeEnvio operacion="venta_a_cuenta" envio={envio} />
          </div>
        )}
        {/* El límite pasado va en el pie, pegado al botón: en el cuerpo, en un teléfono, quedaba tapado. */}
        {!excede || envio.estado.tipo === "incierto" ? null : (
          <div
            className={estilos["avisoDelPie"]}
            role="region"
            aria-label={textos.confirmar}
            tabIndex={0}
          >
            <Aviso tono="peligro">
              {/* El importe va primero: con letra grande el pie se desliza, y es lo que no puede quedar sin ver. */}
              {pideAprobacion
                ? `${textos.superaElLimite}${cliente.puedeAprobarElExceso ? "" : ` ${textos.sinPermisoParaAprobar}`}`
                : `${textos.sePasaEn.replace("{importe}", formatearImporte(cliente.excedeEn?.monto ?? ""))} ${textos.superaElLimite}`}
            </Aviso>
          </div>
        )}
        <Boton
          ancho="completo"
          deshabilitado={!puedeConfirmar || envio.apagado}
          motivo={envio.motivoDelBoton}
          enviando={envio.enCurso}
          textoEnviando={textosDelCobro.enviando}
          alTocar={alConfirmar}
        >
          {textos.confirmar}
        </Boton>
      </div>
    </section>
  );
}
