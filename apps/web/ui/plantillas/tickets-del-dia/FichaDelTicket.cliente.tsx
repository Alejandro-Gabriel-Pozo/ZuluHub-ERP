"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useId } from "react";
import type { ErrorPublico, Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { fechaYHoraParaMostrar } from "../../../../../src/primitivas/tiempo/instante-para-mostrar";
import { EstadoDeLaFicha } from "./EstadoDeLaFicha";
import { Aviso } from "../../componentes/Aviso";
import { Boton } from "../../componentes/Boton.cliente";
import { VolverConPalabra } from "../../componentes/VolverConPalabra";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import { formatearImporte } from "../../patrones/formato-fiscal";
import type { AccesoALaNota } from "../cobrar/acceso-a-la-nota";
import { AnularElTicket } from "../cobrar/AnularElTicket.cliente";
import { usePermisoDeDevolver } from "../../patrones/PermisoDeDevolver.cliente";
import { useSinConfirmar } from "../../patrones/pendientes-de-confirmar";
import { rotuloDeSinConfirmar } from "../../patrones/rotulo-de-sin-confirmar";
import estilosDeCobrar from "../cobrar/Cobrar.module.css";
import type { PapelDeTicket } from "../cobrar/PapelDelTicket.cliente";
import { TicketDelCliente } from "../cobrar/TicketDelCliente.cliente";
import { nombreDelTipo } from "../caja/modelo-de-medios-de-pago";
import type { TicketAnulado } from "../cobrar/modelo-de-cobro";
import { avisoDeStockAOcultos } from "../cobrar/textos-de-cobrar";
import { rotuloDelTicket, type TextosDeCobrar } from "../cobrar/textos-de-cobrar";
import { AvisoDeNotaPendiente } from "./AvisoDeNotaPendiente";
import { RUTA_DE_TICKETS_DEL_DIA } from "../venta/rutas-de-venta";
import {
  estadoEscrito,
  lineaDeLaFicha,
  textoDelEstado,
  type FichaDelTicketParaLaPantalla,
} from "./modelo-de-tickets-del-dia";
import { HojaDeAnularDevolucion } from "./HojaDeAnularDevolucion.cliente";
import { HojaDeDevolver } from "./HojaDeDevolver.cliente";
import { MediosDeUnaDevolucion } from "./MediosDeUnaDevolucion";
import {
  devolucionAlAnularDeLaHoja,
  sePuedeDevolver,
  type DevolucionAnulada,
  type DevolucionHecha,
  type HojaDeDevolver as DatosDeLaHoja,
} from "./modelo-de-devolver";
import { jornadaParaMostrar, type TextosDeTicketsDelDia } from "./textos-de-tickets-del-dia";
import estilos from "./TicketsDelDia.module.css";

export type PropsDeFichaDelTicket = Readonly<{
  ficha: FichaDelTicketParaLaPantalla;
  textos: TextosDeTicketsDelDia;
  /** Los textos de la hoja de anular y del «Ticket del cliente» (los mismos de la venta rápida: una sola hoja, un solo papel). */
  textosDeCobrar: TextosDeCobrar;
  anular: (pedido: unknown) => Promise<Respuesta<TicketAnulado>>;
  /** Solo si quien mira puede compensar (lo decide la página): ver `AnularElTicket`. */
  accesoALaNota?: AccesoALaNota | undefined;
  /** Con la nota de crédito pendiente, adónde ir a hacerla; falta si la persona no puede ver comprobantes. */
  enlaceAlComprobante?: Readonly<{ href: string; texto: string }> | undefined;
  accesoACompensar?: Readonly<{ href: string; texto: string }> | undefined;
  /** El papel del ticket (lectura: repetirla no cambia nada ni deja registro). */
  imprimir: (pedido: unknown) => Promise<Respuesta<PapelDeTicket>>;
  /** Lo cobrado por medio y las devoluciones hechas (SUPUESTO (DEC-VEN-005) de Padre del 30/11/2026); `null` si no se pudo leer (sin «Devolver» ni la sección). */
  hojaDeDevolver: DatosDeLaHoja | null;
  /** Se ofrece «Devolver sin nota de crédito» (permiso leído por el servidor). */
  ofreceSinNota?: boolean | undefined;
  devolver: (pedido: unknown) => Promise<Respuesta<DevolucionHecha>>;
  anularDevolucion: (pedido: unknown) => Promise<Respuesta<DevolucionAnulada>>;
  /** Genera el id del ejemplar de anulación (una vez por intento). Sin decirlo, un UUID del navegador: la página de servidor no puede pasar funciones. */
  nuevoId?: (() => string) | undefined;
  esperaEntreVerificacionesMs?: number | undefined;
}>;

/**
 * La ficha de un ticket de la jornada (maqueta `tickets-del-dia.html`, `vFicha`): la franja de estado, la jornada, cuándo y quién (el correo; si falta, no se dibuja la línea), los renglones tal como los entrega el servidor (el anulado, los del original), el «Total» (el original), los «Cobros» con su medio, su cuenta y el nombre de la caja, y el pie: «Imprimir ticket» solo si el servidor dice que se puede y «Anular» en todo lo que no está anulado. La pantalla NO esconde «Anular» por permiso, factura ni día cerrado (Interfaz sobria): el servidor responde y la respuesta se muestra dentro de la hoja.
 *  - «Imprimir ticket»: pide el papel y muestra «Ticket del cliente» (la vista de la venta rápida) con su «Volver» a la ficha. Guarda síncrona: un doble toque pide el papel una sola vez.
 *  - «Anular»: abre la hoja compartida con el ejemplar VIGENTE como base (idempotente por intento, como en el resultado del cobro). Anulado, la hoja se cierra y la ficha se vuelve a leer del servidor.
 *  - Ante CUALQUIER rechazo se vuelve a leer la ficha (no se adivina el motivo): si volvió anulada (otra persona ya lo anuló), la hoja se cierra y arriba queda el aviso genérico; si no, la hoja sigue abierta con su error.
 */
export function FichaDelTicket({
  ficha,
  textos,
  textosDeCobrar,
  anular,
  accesoACompensar,
  accesoALaNota,
  enlaceAlComprobante,
  imprimir,
  hojaDeDevolver,
  ofreceSinNota,
  devolver,
  anularDevolucion,
  nuevoId = () => crypto.randomUUID(),
  esperaEntreVerificacionesMs,
}: PropsDeFichaDelTicket) {
  const router = useRouter();
  const [anulando, setAnulando] = useState(false);
  const sinConfirmar = useSinConfirmar(`anulacion:${ficha.ticketId}`);
  const [devolviendo, setDevolviendo] = useState(false);
  const [anulandoLaDevolucion, setAnulandoLaDevolucion] = useState<string | null>(null);
  const [huboRechazo, setHuboRechazo] = useState(false);
  const [aOcultos, setAOcultos] = useState<readonly string[]>([]);
  const [papel, setPapel] = useState<PapelDeTicket | null>(null);
  const [pidiendoElPapel, setPidiendoElPapel] = useState(false);
  const [errorDelPapel, setErrorDelPapel] = useState<ErrorPublico | null>(null);
  const yaPidiendo = useRef(false);

  const permisoDeDevolver = usePermisoDeDevolver();
  const idDelMotivo = useId();
  const estaAnulado = ficha.estado === "ANULADO";
  // Releída la ficha y anulada (por esta persona o por otra): la hoja ya no tiene nada que hacer, aunque el estado local siga en «anulando».
  const hojaAbierta = anulando && !estaAnulado;

  const alImprimirTicket = async () => {
    if (yaPidiendo.current) return;
    yaPidiendo.current = true;
    setPidiendoElPapel(true);
    setErrorDelPapel(null);
    try {
      const respuesta = await imprimir({ ticketId: ficha.ticketId });
      if (respuesta.ok) setPapel(respuesta.dato);
      else setErrorDelPapel(respuesta.error);
    } finally {
      yaPidiendo.current = false;
      setPidiendoElPapel(false);
    }
  };

  if (papel !== null) {
    return (
      <TicketDelCliente
        papel={papel}
        textos={textosDeCobrar}
        alVolver={() => {
          setPapel(null);
        }}
      />
    );
  }
  const estado = estadoEscrito(ficha);
  const textoDelEstadoEscrito = textoDelEstado(ficha, textos);
  // Sin permiso para devolver (DEC-PAN-138), el motivo se escribe UNA vez, en el primer botón apagado que haya, y los demás se describen con él.
  const sinPermiso = !permisoDeDevolver.permitida && !estaAnulado;
  const dondeVaElMotivo = !sinPermiso
    ? null
    : sePuedeDevolver(ficha.estado, ficha.cobranzaId, hojaDeDevolver)
      ? "devolver"
      : ficha.estado === "COBRADO"
        ? "anular"
        : (hojaDeDevolver?.devoluciones.find((d) => !d.anulada)?.devolucionId ?? null);
  const motivoEn = (lugar: string) =>
    lugar === dondeVaElMotivo
      ? { motivo: permisoDeDevolver.motivo ?? undefined, idDelMotivo }
      : {
          descritoPor:
            dondeVaElMotivo === null || permisoDeDevolver.motivo === null ? undefined : idDelMotivo,
        };

  // Sin permiso el pie lleva el motivo y crece con la letra: va en el flujo (pegado abajo), así nunca tapa el final de la ficha.
  return (
    <section
      className={
        sinPermiso
          ? `${estilosDeCobrar["vista"] ?? ""} ${estilos["pieEnElFlujo"] ?? ""}`
          : estilosDeCobrar["vista"]
      }
      aria-labelledby="titulo-de-la-ficha"
    >
      <header className={estilosDeCobrar["encabezado"]}>
        <VolverConPalabra
          alTocar={() => {
            router.push(RUTA_DE_TICKETS_DEL_DIA);
          }}
        />
        <h2 id="titulo-de-la-ficha" className={estilosDeCobrar["titulo"]}>
          {rotuloDelTicket(ficha.numero)}
        </h2>
      </header>
      <div
        className={
          !sinPermiso && sePuedeDevolver(ficha.estado, ficha.cobranzaId, hojaDeDevolver)
            ? `${estilos["cuerpo"] ?? ""} ${estilos["reservaDelPie"] ?? ""}`
            : estilos["cuerpo"]
        }
      >
        {huboRechazo && estaAnulado ? <Aviso tono="peligro">{textos.noPermitido}</Aviso> : null}
        {ficha.notaDeCreditoPendiente && (
          <AvisoDeNotaPendiente
            texto={textos.notaDeCreditoPendiente}
            enlace={enlaceAlComprobante}
          />
        )}
        {aOcultos.length === 0 ? null : (
          <Aviso tono="aviso">{avisoDeStockAOcultos(aOcultos)}</Aviso>
        )}
        <EstadoDeLaFicha
          anulacion={estaAnulado ? ficha.anulacion : null}
          estado={estado}
          titulo={textoDelEstadoEscrito}
        />
        <div>
          <p className={estilos["jornada"]}>{jornadaParaMostrar(ficha.fechaNegocio)}</p>
          <p className={estilos["suave"]}>{fechaYHoraParaMostrar(ficha.emitidoEn)}</p>
          {ficha.emitidoPor === null ? null : (
            <p className={estilos["suave"]}>{ficha.emitidoPor}</p>
          )}
        </div>
        <div className={estilos["lista"]}>
          {ficha.renglones.map((r) => {
            const linea = lineaDeLaFicha(r);
            return (
              <div key={linea.clave} className={estilos["renglon"]}>
                <span>{linea.titulo}</span>
                <span>{linea.importe}</span>
                {linea.detalle === "" ? null : (
                  <span className={estilos["detalle"]}>{linea.detalle}</span>
                )}
              </div>
            );
          })}
          <p className={estilosDeCobrar["total"]}>
            <strong>{textos.total}</strong>
            <strong>{formatearImporte(ficha.totalOriginal.monto)}</strong>
          </p>
        </div>
        {ficha.cobros.length === 0 ? null : (
          <div className={estilos["lista"]}>
            <h3 className={estilos["seccion"]}>{textos.cobros}</h3>
            {ficha.cobros.map((c) => (
              <div key={c.orden} className={estilos["renglon"]}>
                <span>{nombreDelTipo(c.medioTipo)}</span>
                <span>{formatearImporte(c.importe.monto)}</span>
                {c.cuentaDeCobro === null ? null : (
                  <span className={estilos["detalle"]}>{c.cuentaDeCobro.nombre}</span>
                )}
              </div>
            ))}
            {ficha.caja === null ? null : <p className={estilos["suave"]}>{ficha.caja.nombre}</p>}
          </div>
        )}
        {hojaDeDevolver === null || hojaDeDevolver.devoluciones.length === 0 ? null : (
          <div className={estilos["lista"]}>
            <h3 className={estilos["seccion"]}>{textos.devoluciones}</h3>
            {hojaDeDevolver.devoluciones.map((d) => (
              <div key={d.devolucionId} className={estilos["renglon"]} data-devolucion>
                <span>{formatearImporte(d.importe.monto)}</span>
                {d.anulada ? (
                  <span>{textos.anulado}</span>
                ) : estaAnulado ? null : (
                  <Boton
                    variante="secundaria"
                    // Anular una devolución pide el mismo permiso que hacerla.
                    deshabilitado={sinPermiso}
                    {...motivoEn(d.devolucionId)}
                    alTocar={() => {
                      setAnulandoLaDevolucion(d.devolucionId);
                    }}
                  >
                    {textos.anular}
                  </Boton>
                )}
                <MediosDeUnaDevolucion porMedio={d.porMedio} />
                <span className={estilos["detalle"]}>
                  {[d.motivo, d.registradaPor, fechaYHoraParaMostrar(d.registradaEn)]
                    .filter((x): x is string => x !== null && x !== "")
                    .join(" · ")}
                </span>
              </div>
            ))}
          </div>
        )}
        {errorDelPapel === null ? null : <ErrorDeRespuesta error={errorDelPapel} />}
      </div>
      {estaAnulado ? null : (
        <div
          className={
            sinPermiso
              ? `${estilosDeCobrar["pie"] ?? ""} ${estilos["pie"] ?? ""}`
              : estilosDeCobrar["pie"]
          }
        >
          <div className={estilosDeCobrar["acciones"]}>
            {ficha.imprimible ? (
              <Boton
                variante="secundaria"
                ancho="completo"
                enviando={pidiendoElPapel}
                alTocar={() => {
                  void alImprimirTicket();
                }}
              >
                {textos.imprimirTicket}
              </Boton>
            ) : null}
            {sePuedeDevolver(ficha.estado, ficha.cobranzaId, hojaDeDevolver) ? (
              <Boton
                variante="secundaria"
                ancho="completo"
                deshabilitado={!permisoDeDevolver.permitida}
                {...motivoEn("devolver")}
                alTocar={() => {
                  setDevolviendo(true);
                }}
              >
                {textos.devolver}
              </Boton>
            ) : null}
            <Boton
              variante="secundaria"
              ancho="completo"
              // Anular un ticket COBRADO devuelve la plata: pide el mismo permiso.
              deshabilitado={ficha.estado === "COBRADO" && !permisoDeDevolver.permitida}
              {...(ficha.estado === "COBRADO" ? motivoEn("anular") : {})}
              alTocar={() => {
                setAnulando(true);
              }}
            >
              {sinConfirmar ? rotuloDeSinConfirmar() : textos.anular}
            </Boton>
          </div>
        </div>
      )}
      {hojaAbierta ? (
        <AnularElTicket
          venta={{
            ticketId: ficha.ticketId,
            ejemplarId: ficha.ejemplarVigenteId,
            numero: ficha.numero,
          }}
          textos={textosDeCobrar}
          deLaMesa={ficha.deLaMesa}
          quedaAFavor={ficha.quedaAFavorAlAnular}
          yaPagado={ficha.yaPagadoAlAnular}
          accesoACompensar={accesoACompensar}
          accesoALaNota={accesoALaNota}
          devolucion={
            // Lo que ya quedó a favor por una nota de crédito no se devuelve otra vez por la caja.
            ficha.estado === "COBRADO" &&
            ficha.sinDevolucionAlAnular === undefined &&
            hojaDeDevolver !== null
              ? devolucionAlAnularDeLaHoja(hojaDeDevolver)
              : null
          }
          anular={anular}
          alCancelar={() => {
            setAnulando(false);
          }}
          alAnulado={(ticket) => {
            setAOcultos(ticket.productosOcultos ?? []);
            setHuboRechazo(false);
            setAnulando(false);
            router.refresh();
          }}
          alRechazado={() => {
            setHuboRechazo(true);
            router.refresh();
          }}
          nuevoId={nuevoId}
          esperaEntreVerificacionesMs={esperaEntreVerificacionesMs}
        />
      ) : null}
      {devolviendo && hojaDeDevolver !== null ? (
        <HojaDeDevolver
          hoja={hojaDeDevolver}
          ofreceSinNota={ofreceSinNota}
          textos={textos}
          textosDeCobrar={textosDeCobrar}
          devolver={devolver}
          esperaEntreVerificacionesMs={esperaEntreVerificacionesMs}
          alCancelar={() => {
            setDevolviendo(false);
          }}
          alDevuelto={() => {
            setDevolviendo(false);
            router.refresh();
          }}
          alRechazado={() => {
            router.refresh();
          }}
        />
      ) : null}
      {anulandoLaDevolucion === null ? null : (
        <HojaDeAnularDevolucion
          devolucionId={anulandoLaDevolucion}
          textosDeCobrar={textosDeCobrar}
          anular={anularDevolucion}
          esperaEntreVerificacionesMs={esperaEntreVerificacionesMs}
          alCancelar={() => {
            setAnulandoLaDevolucion(null);
          }}
          alAnulada={() => {
            setAnulandoLaDevolucion(null);
            router.refresh();
          }}
          alRechazada={() => {
            router.refresh();
          }}
        />
      )}
    </section>
  );
}
