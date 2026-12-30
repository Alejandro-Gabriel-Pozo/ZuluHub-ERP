import { errorDeCodigo } from "../../../../../../../../../src/capacidades/experiencia/respuesta";
import { pantallaDeOperacion } from "../../../../../../../pantallas/operacion";
import { hoyEnArgentina } from "../../../../../../../pantallas/entrada-del-listado";
import { cargarElAvisoDeCbu } from "../../../../../../../servidor/cuenta-bancaria";
import { AvisoDeCbuFaltante } from "../../../../../../../ui/plantillas/compras/proveedor/AvisoDeCbuFaltante";
import { cargarLaFichaDeCompra } from "../../../../../../../servidor/compras";
import { puedeCargarLaFactura } from "../../../../../../../servidor/factura-de-la-compra";
import { ErrorDelDetalle } from "../../../../../../../ui/patrones/ErrorDelDetalle";
import { FormularioDeCargarLaFactura } from "../../../../../../../ui/plantillas/compras/factura-de-la-compra/FormularioDeCargarLaFactura.cliente";
import { textosDeFacturaDeLaCompra } from "../../../../../../../ui/plantillas/compras/factura-de-la-compra/textos-de-factura-de-la-compra";
import { renglonesDeLaCompra } from "../../../../../../../ui/plantillas/compras/reemplazo/modelo-de-reemplazo";
import { cotizarFacturaAccion } from "../../../../acciones-de-comprar";
import {
  avisarSobreLaFacturaAccion,
  cargarLaFacturaDeLaCompraAccion,
} from "../../../../acciones-de-factura-de-la-compra";
import {
  darDeAltaPuntoDeVentaAccion,
  puntosDeVentaDelProveedorAccion,
} from "../../../../acciones-de-punto-de-venta";

// `/compras/[id]/cargar-factura`: la factura que llega después de la compra. El id de la compra es lo único que viene de la dirección. Los renglones son los recibidos (producto y cantidad precargados, no se eligen). Nace cerrada: sin
// permiso, sin «con factura», o si la compra no está «recibida sin facturar», no hay pantalla (y el servidor lo vuelve a verificar al enviar).
export default async function PaginaDeCargarLaFacturaDeLaCompra({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return pantallaDeOperacion(
    { titulo: "compras.factura.cargar_factura", actual: "compras" },
    async ({ contexto }) => {
      const ficha = await cargarLaFichaDeCompra(contexto, id);
      if (!ficha.ok) return <ErrorDelDetalle error={ficha.error} />;
      if (
        ficha.dato.estado !== "RECIBIDA_SIN_FACTURAR" ||
        !(await puedeCargarLaFactura(contexto))
      ) {
        return <ErrorDelDetalle error={errorDeCodigo("COMPRAS_ACCION_NO_PERMITIDA")} />;
      }
      return (
        <>
          <AvisoDeCbuFaltante
            proveedorId={ficha.dato.proveedorId}
            aviso={await cargarElAvisoDeCbu(contexto)}
          />
          <FormularioDeCargarLaFactura
            puntosDeVenta={{
              cargar: puntosDeVentaDelProveedorAccion,
              darDeAlta: darDeAltaPuntoDeVentaAccion,
            }}
            proveedorId={ficha.dato.proveedorId}
            textos={textosDeFacturaDeLaCompra()}
            hoy={hoyEnArgentina(new Date())}
            recepcionId={ficha.dato.recepcionId}
            renglones={renglonesDeLaCompra(ficha.dato.lineas)}
            pideCuit={!ficha.dato.proveedorTieneCuit}
            cotizarFactura={cotizarFacturaAccion}
            avisar={avisarSobreLaFacturaAccion}
            enviar={cargarLaFacturaDeLaCompraAccion}
          />
        </>
      );
    },
  );
}
