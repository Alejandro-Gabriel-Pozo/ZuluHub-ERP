import { cargarElAvisoDeCbu } from "../../../../../../../servidor/cuenta-bancaria";
import { pantallaDeOperacion } from "../../../../../../../pantallas/operacion";
import { hoyEnArgentina } from "../../../../../../../pantallas/entrada-del-listado";
import { cargarLoDeNuevoGasto } from "../../../../../../../servidor/gastos";
import { ErrorDelDetalle } from "../../../../../../../ui/patrones/ErrorDelDetalle";
import { PantallaDeNuevoGasto } from "../../../../../../../ui/plantillas/compras/gastos/PantallaDeNuevoGasto.cliente";
import { textosDeGastos } from "../../../../../../../ui/plantillas/compras/gastos/textos-de-gastos";
import { textosDeNuevaCompra } from "../../../../../../../ui/plantillas/compras/nueva/textos-de-nueva-compra";
import { agregarProveedorAccion, buscarProveedoresAccion } from "../../../../acciones-de-comprar";
import { cotizarGastoAccion, registrarGastoAccion } from "../../../../acciones-de-gastos";
import {
  darDeAltaPuntoDeVentaAccion,
  puntosDeVentaDelProveedorAccion,
} from "../../../../acciones-de-punto-de-venta";

// `/compras/gastos/nuevo`: registrar un gasto «a pagar» (Compras GS-2). NO hay stock ni recepción: la factura es de la empresa y se reparte por porcentaje entre las sucursales. La empresa y la persona las decide el
// servidor: del navegador solo sale lo que se escribe (proveedor, comprobante, rubros, importes, porcentajes) y la clave del envío. Sin permiso para registrar la pantalla no se abre (el genérico): nace cerrada; el guard
// de la acción vuelve a decidir. Busca y agrega proveedores con las acciones de «Nueva compra» (una regla, un lugar).
export default async function PaginaDeNuevoGasto() {
  return pantallaDeOperacion(
    { titulo: "compras.gasto.nuevo", actual: "gastos" },
    async ({ contexto }) => {
      const previo = await cargarLoDeNuevoGasto(contexto);
      if (!previo.ok) return <ErrorDelDetalle error={previo.error} />;
      return (
        <PantallaDeNuevoGasto
          puntosDeVenta={{
            cargar: puntosDeVentaDelProveedorAccion,
            darDeAlta: darDeAltaPuntoDeVentaAccion,
          }}
          hoy={hoyEnArgentina(new Date())}
          textos={textosDeNuevaCompra()}
          deGastos={textosDeGastos()}
          rubros={previo.dato.rubros}
          sucursales={previo.dato.sucursales}
          avisoDeCbu={await cargarElAvisoDeCbu(contexto)}
          buscarProveedores={buscarProveedoresAccion}
          agregarProveedor={agregarProveedorAccion}
          puedeAgregarProveedor={previo.dato.puedeAgregarProveedor}
          cotizarGasto={cotizarGastoAccion}
          registrar={registrarGastoAccion}
        />
      );
    },
  );
}
