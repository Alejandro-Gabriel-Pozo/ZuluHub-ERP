import { err, ok, type Resultado } from "../../primitivas/resultado/resultado";
import {
  MAXIMO_DE_REFERENCIAS,
  type AporteAlCierreDelDia,
  type ControlDelDia,
  type ErrorDeAporte,
  type JornadaRef,
  type Severidad,
} from "../cierre/publico";
import {
  huellaDelDetalle,
  referenciasDelDetalle,
  type FilaDelDetalle,
} from "./dominio/detalle-del-control";
import { saldadaQueSeFactura, type SaldadoDeVentas } from "./casos-de-uso/saldado-del-ticket";
import type { RepositorioDeDocumentos } from "./persistencia/repositorio-de-documentos";
import type { LecturasDeVentas } from "./persistencia/repositorio-de-lecturas";
import type { RepositorioDeServicios } from "./persistencia/repositorio-de-servicios";

/**
 * LO QUE VENTAS REVISA AL CIERRE DEL DÍA (E4 §3.15): implementa `AporteAlCierreDelDia` de `cierre`, que la composición registra. Solo lee y
 * reporta; el reconocimiento (quién y por qué) lo guarda `cierre`. Siete controles, por jornada `(sucursal, fecha de negocio)`:
 * `cuentas_abiertas`, `tickets_por_cobrar` y `cortesias` (y `servicio_sin_cerrar` cuando hay mesas abiertas) piden reconocimiento (quién y por qué), y `anulaciones`, `correcciones`, `pendientes_de_facturar`,
 * `tickets_a_habitacion` y `tickets_a_cuenta_corriente` (los cargados a la cuenta de un cliente, CC-2) informan. Las cuentas abiertas no bloquean: el día se puede cerrar con ellas, avisa y deja
 * (dueño, DEC-CAJ-168); lo que quede abierto se cobra después y entra en la caja abierta en ese momento (DEC-CAJ-157). Determinista: la misma jornada da
 * la misma huella. `congelarEnTx` no escribe (tickets, anulaciones y correcciones ya son inmutables y con quién y cuándo). Si una lectura
 * falla, `APORTE_NO_DISPONIBLE`: el día no se cierra con un dato que no se pudo leer.
 */
export type TxDeAporteDeVentas = Readonly<{
  lecturasDeVentas: Pick<
    LecturasDeVentas,
    | "cuentasAbiertas"
    | "ticketsDeLaJornada"
    | "cortesiasDeLaJornada"
    | "anulacionesDeLaJornada"
    | "correccionesDeLaJornada"
  >;
  /** SAL-SRV: el servicio abierto de la sucursal (0119): un servicio sin cerrar impide empezar el cierre del día. */
  servicios: Pick<RepositorioDeServicios, "abiertoDeLaSucursal" | "cuentasConAnclaAbiertas">;
  saldadoDeVentas: Pick<SaldadoDeVentas, "deLosTickets">;
  /** La perilla `facturar_antes_de_cobrar` (DEC-1243): con ella un EMITIDO sin comprobante también está pendiente de facturar. */
  facturacionSinCobrar: Readonly<{ encendida(): Promise<boolean> }>;
  documentos: Pick<RepositorioDeDocumentos, "vigentesDe">;
}>;

function control(
  clave: string,
  severidad: Severidad,
  tipoDeReferencia: string,
  filas: readonly FilaDelDetalle[],
  /** A qué lleva cada uno, si no es a lo mismo que se cuenta (la huella se calcula siempre con `filas`). */
  enlaces: readonly FilaDelDetalle[] = filas,
): ControlDelDia {
  return {
    modulo: "ventas",
    clave: `ventas.${clave}`,
    severidad,
    cantidad: filas.length,
    huellaDelDetalle: huellaDelDetalle(filas),
    referencias: referenciasDelDetalle(tipoDeReferencia, enlaces, MAXIMO_DE_REFERENCIAS),
  };
}

async function leerControles(
  tx: TxDeAporteDeVentas,
  jornada: JornadaRef,
): Promise<ControlDelDia[]> {
  const l = tx.lecturasDeVentas;
  const { empresaId, sucursalId, fechaDeNegocio } = jornada;
  const [abiertas, tickets, cortesias, anulaciones, correcciones, servicio] = await Promise.all([
    l.cuentasAbiertas(empresaId, sucursalId),
    l.ticketsDeLaJornada(empresaId, sucursalId, fechaDeNegocio),
    l.cortesiasDeLaJornada(empresaId, sucursalId, fechaDeNegocio),
    l.anulacionesDeLaJornada(empresaId, sucursalId, fechaDeNegocio),
    l.correccionesDeLaJornada(empresaId, sucursalId, fechaDeNegocio),
    tx.servicios.abiertoDeLaSucursal(empresaId, sucursalId, "VER"),
  ]);
  const mesas =
    servicio === null ? [] : await tx.servicios.cuentasConAnclaAbiertas(empresaId, sucursalId);
  const saldados = await tx.saldadoDeVentas.deLosTickets(
    empresaId,
    tickets.filter((t) => t.estado === "EMITIDO").map((t) => t.ticketId),
  );
  const sinCobrar = await emitidosSinComprobante(tx, empresaId, tickets);
  return [
    // SAL-SRV: un servicio abierto de esta jornada (o de una anterior) BLOQUEA mientras se pueda cerrar. Con mesas abiertas no se puede (0119, lo exige la base) y el día se cierra igual (DEC-CAJ-168):
    // ahí solo avisa, y el servicio queda abierto hasta que se cobren o liberen. Uno de una jornada POSTERIOR no se cuenta.
    control(
      "servicio_sin_cerrar",
      mesas.length > 0 ? "RECONOCIBLE" : "BLOQUEA",
      "ventas.servicio",
      servicio !== null && servicio.fechaNegocio <= fechaDeNegocio
        ? [{ numero: servicio.numero, id: servicio.id, datos: servicio.fechaNegocio }]
        : [],
    ),
    control(
      "cuentas_abiertas",
      "RECONOCIBLE",
      "ventas.cuenta",
      abiertas.map((c) => ({ numero: null, id: c.cuentaId, datos: c.totalProvisorio })),
    ),
    control(
      "tickets_por_cobrar",
      "RECONOCIBLE",
      "ventas.ticket",
      // Un ticket cargado a la cuenta corriente de un cliente (CC-2) es una venta a crédito, no un olvido de cobrar: no se reconoce todos los días; lo cuenta el control de abajo.
      tickets
        .filter(
          (t) =>
            t.estado === "EMITIDO" && t.cargadoAParteId === null && t.cargadoAEstadiaId === null,
        )
        .map((t) => ({ numero: t.numero, id: t.ticketId, datos: t.totalVigente })),
    ),
    control(
      "tickets_a_cuenta_corriente",
      "INFORMA",
      "ventas.ticket",
      tickets
        .filter((t) => t.estado === "EMITIDO" && t.cargadoAParteId !== null)
        .map((t) => ({ numero: t.numero, id: t.ticketId, datos: t.totalVigente })),
    ),
    control(
      "tickets_a_habitacion",
      "INFORMA",
      "ventas.ticket",
      tickets
        .filter((t) => t.estado === "EMITIDO" && t.cargadoAEstadiaId !== null)
        .map((t) => ({ numero: t.numero, id: t.ticketId, datos: t.totalVigente })),
    ),
    control(
      "cortesias",
      "RECONOCIBLE",
      "ventas.ticket",
      cortesias.map((c) => ({ numero: c.numero, id: c.ticketId, datos: c.tipo })),
    ),
    control(
      "anulaciones",
      "INFORMA",
      "ventas.cuenta",
      anulaciones.map((a) => ({
        numero: null,
        id: a.lineaId ?? a.cuentaId,
        datos: `${a.tipo}:${a.importe}`,
      })),
      // Una línea anulada lleva a SU CUENTA (no hay pantalla de una línea), una sola vez por cuenta.
      [...new Set(anulaciones.map((a) => a.cuentaId))].map((id) => ({
        numero: null,
        id,
        datos: "",
      })),
    ),
    control(
      "correcciones",
      "INFORMA",
      "ventas.ticket",
      correcciones.map((c) => ({
        numero: c.numero,
        id: c.ticketId,
        datos: `${c.tipo}:${c.diferencia}`,
      })),
    ),
    control(
      "pendientes_de_facturar",
      "INFORMA",
      "ventas.ticket",
      // Cobrados en caja, las ventas a cuenta saldadas con plata o compensación y, con la perilla, los emitidos sin comprobante.
      tickets
        .filter(
          (t) =>
            t.estado === "COBRADO" ||
            saldadaQueSeFactura(saldados.get(t.ticketId)) ||
            sinCobrar.has(t.ticketId),
        )
        .map((t) => ({ numero: t.numero, id: t.ticketId, datos: t.totalVigente })),
    ),
  ];
}

/** Con «facturar antes de cobrar»: los EMITIDO que no van a una habitación y todavía no tienen comprobante. Con la perilla apagada, ninguno. */
async function emitidosSinComprobante(
  tx: TxDeAporteDeVentas,
  empresaId: JornadaRef["empresaId"],
  tickets: Awaited<ReturnType<TxDeAporteDeVentas["lecturasDeVentas"]["ticketsDeLaJornada"]>>,
): Promise<ReadonlySet<string>> {
  const emitidos = tickets.filter((t) => t.estado === "EMITIDO" && t.cargadoAEstadiaId === null);
  if (emitidos.length === 0 || !(await tx.facturacionSinCobrar.encendida())) return new Set();
  const ids = emitidos.map((t) => t.ticketId);
  const conComprobante = new Set<string>(
    (await tx.documentos.vigentesDe(empresaId, ids)).map((d) => d.ticketId),
  );
  return new Set(ids.filter((id) => !conComprobante.has(id)));
}

async function protegido<T>(leer: () => Promise<T>): Promise<Resultado<T, ErrorDeAporte>> {
  try {
    return ok(await leer());
  } catch {
    return err("APORTE_NO_DISPONIBLE");
  }
}

export const aporteDeVentas: AporteAlCierreDelDia<TxDeAporteDeVentas> = {
  modulo: "ventas",
  accionDelDetalle: "ventas.ver",
  async impedimentos(tx, jornada) {
    return protegido(async () =>
      (await leerControles(tx, jornada)).filter((c) => c.severidad === "BLOQUEA"),
    );
  },
  /**
   * ¿Hay movimiento de ventas en la jornada? (decisión 178): una cuenta abierta de la sucursal, un ticket de la jornada (por cobrar, cobrado,
   * cortesía o anulado), una anulación o una corrección. Cualquier control con filas cuenta, también el de tickets cobrados que esperan su
   * comprobante: una venta cobrada es una venta sin revisar. Sin nada de eso, desactivar la sucursal no pierde ninguna venta. Un fallo de
   * lectura es `APORTE_NO_DISPONIBLE`.
   */
  async hayMovimiento(tx, jornada) {
    return protegido(async () => (await leerControles(tx, jornada)).some((c) => c.cantidad > 0));
  },
  async controles(tx, jornada) {
    return protegido(() => leerControles(tx, jornada));
  },
  congelarEnTx() {
    return Promise.resolve(ok(null));
  },
};
