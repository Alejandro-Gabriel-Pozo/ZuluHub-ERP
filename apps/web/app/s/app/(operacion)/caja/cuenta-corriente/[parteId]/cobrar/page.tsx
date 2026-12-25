import { redirect } from "next/navigation";
import { pantallaDeOperacion } from "../../../../../../../../pantallas/operacion";
import {
  leerElTicketACobrar,
  PERMISOS_PARA_ABRIR_LA_HOJA,
  puedeCobrarTickets,
} from "../../../../../../../../servidor/cobrar-a-cuenta";
import { errorConElPermisoQueFalta } from "../../../../../../../../servidor/permisos-de-la-persona";
import { ErrorDelDetalle } from "../../../../../../../../ui/patrones/ErrorDelDetalle";
import { AvisoDeVentaConPagos } from "../../../../../../../../ui/plantillas/cuenta-corriente/AvisoDeVentaConPagos";
import { textosDeCobrar } from "../../../../../../../../ui/plantillas/cobrar/textos-de-cobrar";
import { PantallaDeCobrarACuenta } from "../../../../../../../../ui/plantillas/cuenta-corriente/PantallaDeCobrarACuenta.cliente";
import {
  rutaDeCobranzaACuenta,
  rutaDeCobrarACuenta,
  rutaDeLaFichaDeCuenta,
} from "../../../../../../../../ui/plantillas/cuenta-corriente/rutas-de-cuenta-corriente";
import { textosDeCobrarACuenta } from "../../../../../../../../ui/plantillas/cuenta-corriente/textos-de-cobrar-a-cuenta";
import { salidaACobrarALaCuenta } from "../../../../../../../../servidor/cobranza-a-cuenta";
import { cobrarElTicketACuentaAccion } from "../../../../../acciones-de-cobrar-a-cuenta";

type PropsDePagina = Readonly<{
  params: Promise<{ parteId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}>;

// `/caja/cuenta-corriente/[parteId]/cobrar`: «Cobrar un ticket a cuenta» (CC-5 B2b; maqueta P4), desde el botón «Cobrar un ticket» de la ficha. Cobra el cargo pendiente MÁS ANTIGUO del cliente o, con
// `?ticket=`, ese ticket. Lo único que viene del navegador son esos dos ids: el servidor los valida contra la empresa y uno ajeno, inexistente o mal escrito sale como el genérico. Sin nada para cobrar vuelve a
// la ficha. «Cobrar» sale apagado sin `tickets.cobrar` o sin caja abierta hoy (ayuda: el servidor igual decide) y el importe nunca viaja: lo pone el servidor.
export default async function PaginaDeCobrarACuenta({ params, searchParams }: PropsDePagina) {
  const { parteId } = await params;
  const { ticket } = await searchParams;
  const textos = textosDeCobrarACuenta();
  return pantallaDeOperacion({ titulo: "cuenta_corriente.cobro.titulo" }, async ({ contexto }) => {
    const respuesta = await leerElTicketACobrar({
      clienteId: parteId,
      ...(typeof ticket === "string" ? { ticketId: ticket } : {}),
    });
    const salida = () => salidaACobrarALaCuenta(contexto, rutaDeCobranzaACuenta(parteId));
    if (!respuesta.ok) {
      return respuesta.error.codigo === "VENTAS_VENTA_CON_PAGOS_EN_CUENTA" ? (
        <AvisoDeVentaConPagos
          error={respuesta.error}
          salida={await salida()}
          texto={textos.cobrarALaCuenta}
        />
      ) : (
        // Sin permiso se nombra cuál pedir (DEC-PAN-138); cualquier otro error sale como llegó.
        <ErrorDelDetalle
          error={await errorConElPermisoQueFalta(
            contexto,
            respuesta.error,
            PERMISOS_PARA_ABRIR_LA_HOJA,
          )}
        />
      );
    }
    if (respuesta.dato === null) return redirect(rutaDeLaFichaDeCuenta(parteId));
    return (
      <PantallaDeCobrarACuenta
        // Cada ticket que se abre es un intento nuevo: la clave y el ejemplar de la pantalla no se arrastran de uno al siguiente.
        key={respuesta.dato.ticket.ticketId}
        hoja={respuesta.dato}
        textos={textos}
        textosDeCobrar={textosDeCobrar()}
        puedeCobrar={await puedeCobrarTickets(contexto)}
        cobrar={cobrarElTicketACuentaAccion}
        hrefDeLaFicha={rutaDeLaFichaDeCuenta(parteId)}
        hrefDeCobrarOtro={rutaDeCobrarACuenta(parteId)}
        salidaALaCuenta={await salida()}
      />
    );
  });
}
