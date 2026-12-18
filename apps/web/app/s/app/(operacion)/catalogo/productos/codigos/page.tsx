import { errorDeCodigo } from "../../../../../../../../../src/capacidades/experiencia/respuesta";
import { pantallaDeOperacion } from "../../../../../../../pantallas/operacion";
import { cargarLosProductosSinCodigo } from "../../../../../../../servidor/codigos-de-producto";
import { puedeEditarProductos } from "../../../../../../../servidor/modulos";
import { ErrorDelDetalle } from "../../../../../../../ui/patrones/ErrorDelDetalle";
import { CodigosDeProductos } from "../../../../../../../ui/plantillas/catalogo/CodigosDeProductos.cliente";
import { armarLosCodigos } from "../../../../../../../ui/plantillas/catalogo/modelo-de-codigos-de-producto";
import { asignarCodigosDeProductoAccion } from "../../../../acciones-de-codigos-de-producto";

// `/catalogo/productos/codigos`: completar el código interno de los productos que no lo tienen, una fila por producto y un solo «Guardar» (17/12/2026). Se llega con el enlace «Códigos de producto» de Productos.
// La página se ofrece solo a quien puede editar productos (`productos.editar`); el servidor vuelve a decidirlo, con la lista y al guardar. Nada viene del navegador más que lo que se escribe: la empresa y la persona
// las pone el servidor.
export default async function PaginaDeLosCodigosDeProducto() {
  const codigos = armarLosCodigos();
  return pantallaDeOperacion({ titulo: "catalogo.codigos.titulo" }, async ({ contexto }) => {
    if (!(await puedeEditarProductos(contexto))) {
      return <ErrorDelDetalle error={errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA")} />;
    }
    const lista = await cargarLosProductosSinCodigo(contexto);
    if (!lista.ok) return <ErrorDelDetalle error={lista.error} />;
    return (
      <CodigosDeProductos
        codigos={codigos}
        productos={lista.dato}
        guardar={asignarCodigosDeProductoAccion}
      />
    );
  });
}
