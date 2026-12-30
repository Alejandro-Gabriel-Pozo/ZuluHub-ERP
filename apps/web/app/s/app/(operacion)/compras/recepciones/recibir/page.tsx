import { pantallaDeOperacion } from "../../../../../../../pantallas/operacion";
import { hoyEnArgentina } from "../../../../../../../pantallas/entrada-del-listado";
import { cargarLoDeRecibir } from "../../../../../../../servidor/comprar";
import { cargarLaOrdenParaRecibir } from "../../../../../../../servidor/ordenes";
import { ErrorDelDetalle } from "../../../../../../../ui/patrones/ErrorDelDetalle";
import { PantallaDeNuevaCompra } from "../../../../../../../ui/plantillas/compras/nueva/PantallaDeNuevaCompra.cliente";
import { textosDeNuevaCompra } from "../../../../../../../ui/plantillas/compras/nueva/textos-de-nueva-compra";
import { cargaDeRecibirContraLaOrden } from "../../../../../../../ui/plantillas/compras/ordenes/modelo-de-ordenes";
import {
  agregarProveedorAccion,
  buscarProductosAccion,
  buscarProveedoresDeLaCompraAccion,
  cotizarCompraAccion,
} from "../../../../acciones-de-comprar";
import { registrarRecepcionAccion } from "../../../../acciones-de-recepciones";
import {
  darDeAltaPuntoDeVentaAccion,
  puntosDeVentaDelProveedorAccion,
} from "../../../../acciones-de-punto-de-venta";

// `/compras/recepciones/recibir`: cargar lo que llegó a la sucursal (maqueta `compra-recibir.html`, estado `recibir`). La empresa, la persona y la sucursal las decide el servidor: del navegador solo salen lo que se
// escribe (proveedor, renglones, remito) y la clave del envío. SIN precio: lo recibido queda «sin costo» hasta tomar el costo de la factura. Sin permiso para registrar la pantalla no se abre (el genérico): nace
// cerrada; el guard de la acción vuelve a decidir. Es el formulario de «Nueva compra» en su modo «recepción»: no se escribe dos veces.
// Con `?orden=<id>` (N4, «Recibir» desde el detalle de una orden pedida) el formulario viene con el proveedor de la orden y lo que falta recibir; el id solo es lo que dice el navegador: el servidor comprueba
// que la orden exista, esté pedida, sea de la empresa, del alcance y de esta sucursal, y que la persona pueda recibir (si no, el genérico). Al guardar vuelve a comprobarlo todo.
export default async function PaginaDeRecibir({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { orden } = await searchParams;
  return pantallaDeOperacion(
    { titulo: "compras.recepcion.recibir", actual: "recepciones" },
    async ({ contexto }) => {
      const previo = await cargarLoDeRecibir(contexto);
      if (!previo.ok) return <ErrorDelDetalle error={previo.error} />;
      const deLaOrden =
        typeof orden === "string" ? await cargarLaOrdenParaRecibir(contexto, orden) : null;
      if (deLaOrden !== null && !deLaOrden.ok) return <ErrorDelDetalle error={deLaOrden.error} />;
      return (
        <PantallaDeNuevaCompra
          puntosDeVenta={{
            cargar: puntosDeVentaDelProveedorAccion,
            darDeAlta: darDeAltaPuntoDeVentaAccion,
          }}
          hoy={hoyEnArgentina(new Date())}
          modo="RECEPCION"
          textos={textosDeNuevaCompra()}
          buscarProductos={buscarProductosAccion}
          buscarProveedores={buscarProveedoresDeLaCompraAccion}
          cotizar={cotizarCompraAccion}
          registrar={registrarRecepcionAccion}
          agregarProveedor={agregarProveedorAccion}
          puedeAgregarProveedor={previo.dato.puedeAgregarProveedor}
          depositos={[]}
          {...(deLaOrden === null
            ? {}
            : { contraOrden: cargaDeRecibirContraLaOrden(deLaOrden.dato) })}
        />
      );
    },
  );
}
