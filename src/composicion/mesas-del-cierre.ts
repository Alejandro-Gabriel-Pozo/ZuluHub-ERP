import type { ContextoOperativo } from "../contexto/contexto";
import type { Resultado } from "../primitivas/resultado/resultado";
import type { Web } from "./web";

/**
 * Los nombres que la pantalla del cierre agrega a sus controles: el número de cada ticket de «Cobrado contra el ticket», la mesa de un ticket anulado (SAL-F) y las mesas con cuenta abierta, que
 * son las que impiden cerrar (DEC-PAN-138: decir cuáles). El número de mesa es un dato de MÁS: si salón no lo da (sin permiso de ver mesas, módulo apagado, una cuenta sin mesa) no se muestra y
 * NADA falla: un rótulo no hace caer el cierre del día.
 */
type DependenciasDeLasMesas = Readonly<{
  consultasDeVentas: () => Pick<ReturnType<Web["consultasDeVentas"]>, "listarTickets">;
  consultasDeSalon: () => Pick<ReturnType<Web["consultasDeSalon"]>, "numerosDeMesaDeCuentas">;
}>;

const CONTROL_DE_CUENTAS_ABIERTAS = "ventas.cuentas_abiertas";
const REFERENCIA_DE_CUENTA = "ventas.cuenta:";

export async function mesasDelCierre(
  d: DependenciasDeLasMesas,
  contexto: ContextoOperativo,
  entrada: Readonly<{
    sucursalId: string;
    fechaDeNegocio: string;
    cobradoContraTicket: readonly Readonly<{ ticketId: string }>[];
    controles: readonly Readonly<{ clave: string; referencias: readonly string[] }>[];
    /** El desenvoltorio de quien lee: un rechazo corta la carga entera. */
    exigir: <T>(resultado: Resultado<T, unknown>) => T;
  }>,
) {
  const { sucursalId, fechaDeNegocio, cobradoContraTicket, exigir } = entrada;
  const numerosDeTicket = new Map<string, number>();
  const mesasDeTicket = new Map<string, number>();
  if (cobradoContraTicket.length > 0) {
    const tickets = exigir(
      await d
        .consultasDeVentas()
        .listarTickets(contexto, { sucursalId, fechaNegocio: fechaDeNegocio }),
    );
    for (const ticket of tickets) numerosDeTicket.set(ticket.ticketId, ticket.numero);
    const conDiferencia = new Set(cobradoContraTicket.map((t) => t.ticketId));
    const anulados = tickets.filter((t) => t.estado === "ANULADO" && conDiferencia.has(t.ticketId));
    if (anulados.length > 0) {
      const mesas = await d.consultasDeSalon().numerosDeMesaDeCuentas(contexto, {
        sucursalId,
        cuentaIds: anulados.map((t) => t.cuentaId),
      });
      if (mesas.ok) {
        const porCuenta = new Map(mesas.valor.map((m) => [m.cuentaId, m.numero]));
        for (const t of anulados) {
          const numero = porCuenta.get(t.cuentaId);
          if (numero !== undefined) mesasDeTicket.set(t.ticketId, numero);
        }
      }
    }
  }

  const abiertas = entrada.controles
    .filter((c) => c.clave === CONTROL_DE_CUENTAS_ABIERTAS)
    .flatMap((c) => c.referencias)
    .filter((referencia) => referencia.startsWith(REFERENCIA_DE_CUENTA))
    .map((referencia) => referencia.slice(REFERENCIA_DE_CUENTA.length));
  let mesasAbiertas: readonly number[] = [];
  if (abiertas.length > 0) {
    const mesas = await d
      .consultasDeSalon()
      .numerosDeMesaDeCuentas(contexto, { sucursalId, cuentaIds: abiertas });
    if (mesas.ok) {
      mesasAbiertas = [...new Set(mesas.valor.map((m) => m.numero))].sort((a, b) => a - b);
    }
  }
  return { numerosDeTicket, mesasDeTicket, mesasAbiertas };
}
