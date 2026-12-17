import { pantallaDeOperacion } from "../../../../../../../pantallas/operacion";
import { cargarLaHojaDeDevolver } from "../../../../../../../servidor/devoluciones-al-proveedor";
import { ErrorDelDetalle } from "../../../../../../../ui/patrones/ErrorDelDetalle";
import { PantallaDeDevolver } from "../../../../../../../ui/plantillas/compras/devoluciones/PantallaDeDevolver.cliente";
import { textosDeDevoluciones } from "../../../../../../../ui/plantillas/compras/devoluciones/textos-de-devoluciones";
import { buscarProveedoresAccion } from "../../../../acciones-de-comprar";
import {
  comprasParaDevolverAccion,
  registrarDevolucionAccion,
} from "../../../../acciones-de-devoluciones-al-proveedor";

// `/compras/devoluciones/nueva`: «Devolver al proveedor». La empresa, la persona y la sucursal las decide el servidor: del navegador solo salen lo que se escribe (proveedor, depósito, motivo, cantidades) y la clave
// del envío. Lo que la hoja ofrece (los depósitos de cuarentena y rechazo de la sucursal con su existencia y los motivos) lo lee el servidor; sin permiso para devolver la pantalla no se abre (el genérico): nace cerrada;
// el guard de la acción vuelve a decidir.
export default async function PaginaDeDevolver() {
  return pantallaDeOperacion(
    { titulo: "compras.control.devolver_al_proveedor", actual: "devoluciones-al-proveedor" },
    async ({ contexto }) => {
      const hoja = await cargarLaHojaDeDevolver(contexto);
      if (!hoja.ok) return <ErrorDelDetalle error={hoja.error} />;
      return (
        <PantallaDeDevolver
          hoja={hoja.dato}
          textos={textosDeDevoluciones()}
          buscarProveedores={buscarProveedoresAccion}
          comprasParaDevolver={comprasParaDevolverAccion}
          registrar={registrarDevolucionAccion}
        />
      );
    },
  );
}
