import { redirect } from "next/navigation";
import { pantallaDeOperacion } from "../../../../../../../../pantallas/operacion";
import {
  discriminaIvaParaEmitir,
  puntosDeVentaParaEmitirDe,
} from "../../../../../../../../servidor/facturacion";
import { cargarLaSenaAFacturar } from "../../../../../../../../servidor/factura-de-sena";
import { sucursalDeTrabajo } from "../../../../../../../../servidor/reservas";
import { ErrorDelDetalle } from "../../../../../../../../ui/patrones/ErrorDelDetalle";
import { PantallaDeFacturarSena } from "../../../../../../../../ui/plantillas/facturacion/PantallaDeFacturarSena.cliente";
import {
  direccionDelDetalle,
  direccionDePendientes,
} from "../../../../../../../../ui/plantillas/facturacion/filtros-del-listado";
import { emitirFacturaDeSenaAccion } from "../../../../../acciones-de-factura-de-sena";

// La misma espera a ARCA que las otras emisiones (ver `emitir/page.tsx`).
export const maxDuration = 90;

const unico = (v: string | string[] | undefined): string => (typeof v === "string" ? v : "");

// `/facturacion/comprobantes/pendientes/sena?estadia=<id>&cobro=<id>[&retencion=<id>]`: emitir la factura de una seña cobrada o, con `retencion`, la de lo retenido. Pide «Emitir comprobantes»: lo vuelve a decidir el servidor en cada paso.
export default async function PaginaDeFacturarLaSena({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const consulta = await searchParams;
  return pantallaDeOperacion(
    { titulo: "fiscal.pantalla.emitir_titulo", actual: "comprobantes" },
    async ({ contexto }) => {
      const sucursal = await sucursalDeTrabajo(contexto);
      if (!sucursal.ok) return <ErrorDelDetalle error={sucursal.error} />;
      const retencion = unico(consulta["retencion"]);
      const sena = await cargarLaSenaAFacturar(contexto, {
        estadiaId: unico(consulta["estadia"]),
        cobroId: unico(consulta["cobro"]),
        ...(retencion === "" ? {} : { resolucionId: retencion }),
      });
      if (!sena.ok) return <ErrorDelDetalle error={sena.error} />;
      if (sena.dato.estado === "FACTURADA") redirect(direccionDelDetalle(sena.dato.comprobanteId));
      if (sena.dato.estado === "NO_ESTA") redirect(direccionDePendientes());
      const discrimina = await discriminaIvaParaEmitir(contexto);
      if (!discrimina.ok) return <ErrorDelDetalle error={discrimina.error} />;
      const puntos = await puntosDeVentaParaEmitirDe(contexto, sucursal.dato);
      if (!puntos.ok) return <ErrorDelDetalle error={puntos.error} />;
      return (
        <PantallaDeFacturarSena
          estadiaId={unico(consulta["estadia"])}
          cobroId={unico(consulta["cobro"])}
          {...(retencion === "" ? {} : { resolucionId: retencion })}
          sena={sena.dato}
          discriminaIva={discrimina.dato.discriminaIva}
          puntosDeVenta={puntos.dato.items}
          emitir={emitirFacturaDeSenaAccion}
        />
      );
    },
  );
}
