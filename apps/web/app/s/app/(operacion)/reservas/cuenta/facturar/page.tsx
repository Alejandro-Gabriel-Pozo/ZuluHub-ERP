import { redirect } from "next/navigation";
import { texto } from "../../../../../../../../../src/capacidades/vocabulario/vocabulario";
import { puedeAdministrarCuentas } from "../../../../../../../servidor/cuenta-corriente-escritura";
import { pantallaDeOperacion } from "../../../../../../../pantallas/operacion";
import {
  discriminaIvaParaEmitir,
  puntosDeVentaParaEmitirDe,
  seCarganLasFacturasACuenta,
} from "../../../../../../../servidor/facturacion";
import {
  cargarLaFacturaDeLaEstadia,
  sinPendientes,
} from "../../../../../../../servidor/factura-de-estadia";
import { clientesParaVenderDeLaPagina } from "../../../../../../../servidor/vender-a-cuenta";
import { sucursalDeTrabajo } from "../../../../../../../servidor/reservas";
import { ErrorDelDetalle } from "../../../../../../../ui/patrones/ErrorDelDetalle";
import { PantallaDeFacturarEstadia } from "../../../../../../../ui/plantillas/facturacion/PantallaDeFacturarEstadia.cliente";
import { RUTA_DE_HABILITAR_CUENTA } from "../../../../../../../ui/plantillas/cuenta-corriente/rutas-de-cuenta-corriente";
import { ReleerAlVolver } from "../../../../../../../ui/plantillas/facturacion/ReleerAlVolver.cliente";
import { rutaDeLaCuenta } from "../../../../../../../ui/plantillas/reservas/rutas-de-reservas";
import { VolverALaReserva } from "../../../../../../../ui/plantillas/reservas/VolverALaReserva.cliente";
import {
  emitirFacturaDeEstadiaAccion,
  verFacturaDeEstadiaAccion,
} from "../../../../acciones-de-factura-de-estadia";
import { buscarClientesParaFacturarAccion } from "../../../../acciones-de-facturacion";

// La misma espera a ARCA que las otras emisiones (ver `emitir/page.tsx`).
export const maxDuration = 90;

const unico = (v: string | string[] | undefined): string => (typeof v === "string" ? v : "");

// `/reservas/cuenta/facturar?estadia=<id>`: emitir la factura de una estadía. Pide «Emitir comprobantes»: lo vuelve a decidir el servidor en cada paso.
export default async function PaginaDeFacturarLaEstadia({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const consulta = await searchParams;
  const estadiaId = unico(consulta["estadia"]);
  const volver = rutaDeLaCuenta(estadiaId, unico(consulta["reserva"]));
  return pantallaDeOperacion({ titulo: "fiscal.pantalla.emitir_titulo" }, async ({ contexto }) => {
    const sucursal = await sucursalDeTrabajo(contexto);
    if (!sucursal.ok) return <ErrorDelDetalle error={sucursal.error} />;
    const vista = await cargarLaFacturaDeLaEstadia(contexto, { estadiaId });
    if (!vista.ok) return <ErrorDelDetalle error={vista.error} />;
    if (sinPendientes(vista.dato)) redirect(volver);
    const discrimina = await discriminaIvaParaEmitir(contexto);
    if (!discrimina.ok) return <ErrorDelDetalle error={discrimina.error} />;
    const puntos = await puntosDeVentaParaEmitirDe(contexto, sucursal.dato);
    if (!puntos.ok) return <ErrorDelDetalle error={puntos.error} />;
    const cuentas = await clientesParaVenderDeLaPagina(contexto);
    const seCargan = await seCarganLasFacturasACuenta(contexto);
    return (
      <>
        <VolverALaReserva href={volver} />
        {seCargan ? <ReleerAlVolver /> : null}
        <PantallaDeFacturarEstadia
          estadiaId={estadiaId}
          cuenta={volver}
          estadia={vista.dato}
          discriminaIva={discrimina.dato.discriminaIva}
          puntosDeVenta={puntos.dato.items}
          verVista={verFacturaDeEstadiaAccion}
          emitir={emitirFacturaDeEstadiaAccion}
          directorio={
            seCargan
              ? {
                  buscar: buscarClientesParaFacturarAccion,
                  cuentas: cuentas.ok ? cuentas.dato.clientes : null,
                  habilitar: (await puedeAdministrarCuentas(contexto))
                    ? {
                        href: RUTA_DE_HABILITAR_CUENTA,
                        texto: texto({}, "cuenta_corriente.habilitar.titulo"),
                      }
                    : {
                        pedir: texto({}, "reservas.cargar_reserva.pedirlo", {
                          permiso: texto({}, "roles.accion.cuenta_corriente.administrar"),
                        }),
                      },
                }
              : null
          }
        />
      </>
    );
  });
}
