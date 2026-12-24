import "server-only";
import {
  leerLosClientesParaCargar,
  leerLosTicketsParaIncluir,
} from "../../../src/composicion/datos-para-cargar-web";
import type {
  ResultadoDeClientes,
  ResultadoDeTickets,
} from "../ui/plantillas/ventas-cargadas/modelo-de-cliente-y-tickets";
import { conLaEmpresa } from "./con-la-empresa";
import { textoDe, textosDe } from "./formularios-de-caja";
import { web } from "./composicion";
import { dependenciasDeSesion } from "./sesion";

/**
 * El campo «Cliente» de «Cargar comprobante» y los tickets sin facturar (0242): las lecturas para las acciones y lo que el formulario dice sobre los tickets. Finas, como el resto: la empresa y quién
 * actúa salen de la sesión y el servidor lo vuelve a comprobar todo.
 */
const dependencias = {
  consultas: web.consultasDeVentaSinEmision,
  respuesta: dependenciasDeSesion.respuesta,
};

/** Lo que el formulario dice sobre los tickets sin facturar: nada, deuda nueva, o los que incluye. El servidor lo vuelve a comprobar todo. */
export const eleccionDeTicketsDe = (datos: FormData) => {
  const eleccion = textoDe(datos, "eleccionDeTickets").trim();
  if (eleccion === "") return null;
  return eleccion === "INCLUYE" ? { eleccion, ticketIds: textosDe(datos, "ticket") } : { eleccion };
};

/** Los clientes con cuenta habilitada que coinciden con lo escrito. Leer NO escribe. */
export async function buscarLosClientesDeLaPantalla(escrito: string): Promise<ResultadoDeClientes> {
  const respuesta = await conLaEmpresa((contexto) =>
    leerLosClientesParaCargar(dependencias, contexto, { texto: escrito }),
  );
  return respuesta.ok
    ? { error: null, clientes: respuesta.dato }
    : { error: respuesta.error, clientes: [] };
}

/** Los tickets sin facturar del cliente para la factura de esa fecha, en la sucursal que ligó la página. Leer NO escribe. */
export async function buscarLosTicketsDeLaPantalla(
  sucursalElegida: string,
  exceptoComprobanteId: string | null,
  clienteId: string,
  fecha: string,
): Promise<ResultadoDeTickets> {
  const respuesta = await conLaEmpresa((contexto) =>
    leerLosTicketsParaIncluir(dependencias, contexto, {
      clienteId,
      sucursalElegida,
      fecha,
      ...(exceptoComprobanteId === null ? {} : { exceptoComprobanteId }),
    }),
  );
  return respuesta.ok
    ? { error: null, tickets: respuesta.dato }
    : { error: respuesta.error, tickets: [] };
}
