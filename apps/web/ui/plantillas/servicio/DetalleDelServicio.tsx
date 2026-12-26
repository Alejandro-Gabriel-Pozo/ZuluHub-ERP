import { horaParaMostrar } from "../../../../../src/primitivas/tiempo/instante-para-mostrar";
import { formatearImporte } from "../../patrones/formato-fiscal";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { rotuloDelTicket } from "../cobrar/textos-de-cobrar";
import { rotuloDeCargadoALaHabitacion } from "../tickets-del-dia/modelo-de-tickets-del-dia";
import { sinCorte, textoDelSaldado } from "../tickets-del-dia/texto-del-saldado";
import { rutaDeLaFichaDelTicket } from "../venta/rutas-de-venta";
import {
  RUTA_DE_SERVICIOS,
  rutaDeMasTickets,
  type DetalleDelServicioParaLaPantalla,
} from "./modelo-del-servicio";
import estilos from "./Servicio.module.css";
import {
  fechaDelServicioParaMostrar,
  rotuloDelServicio,
  type TextosDelServicio,
} from "./textos-del-servicio";

export type PropsDeDetalleDelServicio = Readonly<{
  detalle: DetalleDelServicioParaLaPantalla;
  textos: TextosDelServicio;
}>;

/** El estado de un ticket con los textos de «Tickets del día»; uno que no se conoce lanza (nunca se muestra crudo). */
function estadoDelTicket(
  { estado, cargadoAHabitacion }: DetalleDelServicioParaLaPantalla["tickets"][number],
  textos: TextosDelServicio["ticket"],
): string {
  switch (estado) {
    case "COBRADO":
      return textos.cobrado;
    case "ANULADO":
      return textos.anulado;
    case "CORTESIA":
      return textos.cortesia;
    case "EMITIDO":
      return cargadoAHabitacion === undefined
        ? textos.porCobrar
        : rotuloDeCargadoALaHabitacion(textos.cargadoALaHabitacion, cargadoAHabitacion.habitacion);
    default:
      throw new RangeError(`servicio: estado de ticket desconocido «${estado}»`);
  }
}

/**
 * El detalle de un servicio (SAL-SRV, D9): su rótulo, el día, el estado, quién lo abrió y cerró, el TOTAL COBRADO (lo calcula el servidor: tickets no anulados, sin descontar devoluciones) y SOLO sus
 * tickets, el más reciente primero, con «Ver más» por cursor. Cada ticket es un enlace a su ficha. Sin estado ni hooks: es una página de servidor.
 */
export function DetalleDelServicio({ detalle, textos }: PropsDeDetalleDelServicio) {
  const s = detalle.servicio;
  return (
    <div className={estilos["cuerpo"]}>
      <p className={estilos["titulo"]}>
        {rotuloDelServicio(s.numero)} · {fechaDelServicioParaMostrar(s.fechaNegocio)} ·{" "}
        {s.estado === "ABIERTO" ? textos.abierto : textos.cerrado}
      </p>
      <p className={estilos["suave"]}>
        {textos.abrio} {horaParaMostrar(s.abiertoEn)}
        {s.abiertoPor === null ? "" : ` · ${s.abiertoPor}`}
        {s.cerradoEn === null
          ? ""
          : ` · ${textos.cerro} ${horaParaMostrar(s.cerradoEn)}${s.cerradoPor === null ? "" : ` · ${s.cerradoPor}`}`}
      </p>
      <p className={estilos["total"]}>
        {textos.totalCobrado} {sinCorte(formatearImporte(detalle.totalCobrado.monto))}
      </p>
      {detalle.tickets.length === 0 ? (
        <p className={estilos["vacio"]}>{textos.vacioDeTickets}</p>
      ) : (
        <ul className={estilos["lista"]}>
          {detalle.tickets.map((t) => (
            <li key={t.ticketId}>
              <a className={estilos["fila"]} href={rutaDeLaFichaDelTicket(t.ticketId)}>
                <span className={estilos["titulo"]}>{rotuloDelTicket(t.numero)}</span>
                <span className={estilos["importe"]}>
                  {t.estado === "ANULADO" ? "" : sinCorte(formatearImporte(t.totalVigente.monto))}
                </span>
                <span className={`${estilos["suave"] ?? ""} ${estilos["estadoDelTicket"] ?? ""}`}>
                  {t.saldado === undefined
                    ? estadoDelTicket(t, textos.ticket)
                    : textoDelSaldado(t.saldado)}{" "}
                  · {horaParaMostrar(t.emitidoEn)}
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
      {detalle.siguiente === null ? null : (
        <EnlaceDeAccion href={rutaDeMasTickets(s.servicioId, detalle.siguiente)}>
          {textos.verMas}
        </EnlaceDeAccion>
      )}
      <EnlaceDeAccion href={RUTA_DE_SERVICIOS}>{textos.volver}</EnlaceDeAccion>
    </div>
  );
}
