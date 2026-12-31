import { texto } from "../../../../../../../../../src/capacidades/vocabulario/vocabulario";
import { direccionDelDetalle } from "../../../../../../../ui/plantillas/facturacion/filtros-del-listado";
import { pantallaDeOperacion } from "../../../../../../../pantallas/operacion";
import {
  errorConElPermisoQueFalta,
  ofertaConNombreDelPermiso,
  puedeLaAccion,
} from "../../../../../../../servidor/permisos-de-la-persona";
import { ProveedorDelPermisoDeDevolver } from "../../../../../../../ui/patrones/PermisoDeDevolver.cliente";
import { accesoALaNotaDeCredito } from "../../../../../../../ui/plantillas/cobrar/acceso-a-la-nota";
import { puedeCompensar } from "../../../../../../../servidor/compensacion";
import { rutaDeCompensar } from "../../../../../../../ui/plantillas/cuenta-corriente/rutas-de-cuenta-corriente";
import { textosDeCompensar } from "../../../../../../../ui/plantillas/cuenta-corriente/textos-de-compensar";
import { hojaDeDevolverDeLaPagina } from "../../../../../../../servidor/devolver";
import { fichaDelTicketDeLaPagina } from "../../../../../../../servidor/tickets-del-dia";
import { ErrorDelDetalle } from "../../../../../../../ui/patrones/ErrorDelDetalle";
import { textosDeCobrar } from "../../../../../../../ui/plantillas/cobrar/textos-de-cobrar";
import { FichaDelTicket } from "../../../../../../../ui/plantillas/tickets-del-dia/FichaDelTicket.cliente";
import { textosDeTicketsDelDia } from "../../../../../../../ui/plantillas/tickets-del-dia/textos-de-tickets-del-dia";
import { anularElTicketAccion, papelDelTicketAccion } from "../../../../acciones-de-cobrar";
import {
  anularLaDevolucionAccion,
  devolverLoCobradoAccion,
} from "../../../../acciones-de-devolver";

// `/ventas/tickets-del-dia/[ticketId]`: la ficha de un ticket (renglones, cobros, quién y cuándo) con «Imprimir ticket» y «Anular». El id es lo único que viene de la URL: la empresa, la persona y el alcance de
// sucursal los decide el servidor. Un id mal escrito, de otra empresa o de otra sucursal sale igual que uno que no existe (el genérico): no se distingue. «Anular» reutiliza la acción del cobro (`acciones-de-cobrar.ts`).
export default async function PaginaDeLaFichaDelTicket({
  params,
}: {
  params: Promise<{ ticketId: string }>;
}) {
  const { ticketId } = await params;
  return pantallaDeOperacion({ titulo: "ventas.tickets.titulo" }, async ({ contexto }) => {
    const ficha = await fichaDelTicketDeLaPagina(contexto, ticketId);
    if (!ficha.ok) {
      // Un ticket facturado pide además ver comprobantes: se nombra el permiso que falta (DEC-PAN-138).
      const error = await errorConElPermisoQueFalta(contexto, ficha.error, [
        "ventas.ver",
        "comprobantes.ver",
      ]);
      return <ErrorDelDetalle error={error} />;
    }
    // La hoja de devolver (lo cobrado por medio y las devoluciones hechas): una lectura de caja con su propio permiso; si no se puede leer, la ficha sale igual sin «Devolver» ni la sección.
    const hoja =
      ficha.dato.cobranzaId === null
        ? null
        : await hojaDeDevolverDeLaPagina(contexto, ficha.dato.cobranzaId);
    const ofreceSinNota = await puedeLaAccion(
      contexto,
      "devoluciones.registrar_sin_nota_de_credito",
    );
    const permisoDeDevolver = await ofertaConNombreDelPermiso(contexto, "devoluciones.registrar");
    // A quien puede compensar, ante una venta compensada se le ofrece ir en vez de decirle a quién pedírselo (DEC-CCL-040).
    const { clienteId } = ficha.dato;
    const accesoACompensar =
      clienteId !== undefined && (await puedeCompensar(contexto))
        ? { href: rutaDeCompensar(clienteId), texto: textosDeCompensar().titulo }
        : undefined;
    // Con la factura acreditada en parte, el acceso directo a la nota por el resto; sin permiso, a quién pedírselo (DEC-PAN-138).
    const { facturaId } = ficha.dato;
    const accesoALaNota =
      facturaId === undefined
        ? undefined
        : accesoALaNotaDeCredito(
            await ofertaConNombreDelPermiso(contexto, "notas_de_credito.emitir"),
            facturaId,
          );
    const enlaceAlComprobante =
      ficha.dato.notaDeCreditoPendiente &&
      facturaId !== undefined &&
      (await puedeLaAccion(contexto, "comprobantes.ver"))
        ? { href: direccionDelDetalle(facturaId), texto: texto({}, "fiscal.pantalla.titulo") }
        : undefined;
    return (
      <ProveedorDelPermisoDeDevolver permiso={permisoDeDevolver}>
        <FichaDelTicket
          ficha={ficha.dato}
          hojaDeDevolver={hoja !== null && hoja.ok ? hoja.dato : null}
          ofreceSinNota={ofreceSinNota}
          devolver={devolverLoCobradoAccion}
          anularDevolucion={anularLaDevolucionAccion}
          textos={textosDeTicketsDelDia()}
          textosDeCobrar={textosDeCobrar()}
          anular={anularElTicketAccion}
          accesoACompensar={accesoACompensar}
          accesoALaNota={accesoALaNota}
          enlaceAlComprobante={enlaceAlComprobante}
          imprimir={papelDelTicketAccion}
        />
      </ProveedorDelPermisoDeDevolver>
    );
  });
}
