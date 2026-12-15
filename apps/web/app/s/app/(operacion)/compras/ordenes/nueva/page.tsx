import { pantallaDeOperacion } from "../../../../../../../pantallas/operacion";
import { cargarLoDeNuevaOrden } from "../../../../../../../servidor/ordenes";
import { ErrorDelDetalle } from "../../../../../../../ui/patrones/ErrorDelDetalle";
import { PantallaDeNuevaOrden } from "../../../../../../../ui/plantillas/compras/ordenes/PantallaDeNuevaOrden.cliente";
import { textosDeOrdenes } from "../../../../../../../ui/plantillas/compras/ordenes/textos-de-ordenes";
import { buscarProductosAccion, buscarProveedoresAccion } from "../../../../acciones-de-comprar";
import { crearOrdenAccion } from "../../../../acciones-de-ordenes";

// `/compras/ordenes/nueva`: armar una orden como borrador (maqueta `orden.html`, estado `nueva`). La empresa y la persona las decide el servidor: del navegador solo salen lo que se escribe (proveedor, destino,
// entrega, líneas) y la clave del envío. Sin permiso para crear órdenes la pantalla no se abre (el genérico): nace cerrada; el guard de la acción vuelve a decidir (permiso, nivel y plan).
export default async function PaginaDeNuevaOrden() {
  return pantallaDeOperacion(
    { titulo: "compras.orden.nueva_orden", actual: "ordenes-de-compra" },
    async ({ contexto }) => {
      const previo = await cargarLoDeNuevaOrden(contexto);
      if (!previo.ok) return <ErrorDelDetalle error={previo.error} />;
      return (
        <PantallaDeNuevaOrden
          textos={textosDeOrdenes()}
          buscarProductos={buscarProductosAccion}
          buscarProveedores={buscarProveedoresAccion}
          crear={crearOrdenAccion}
          sucursales={previo.dato.sucursales}
          sucursalInicial={previo.dato.sucursalInicial}
        />
      );
    },
  );
}
