import { errorDeCodigo } from "../../../../../../../../../src/capacidades/experiencia/respuesta";
import { pantallaDeOperacion } from "../../../../../../../pantallas/operacion";
import { puedeCrearProductos } from "../../../../../../../servidor/modulos";
import { ErrorDelDetalle } from "../../../../../../../ui/patrones/ErrorDelDetalle";
import { CargaRapidaDeProductos } from "../../../../../../../ui/plantillas/catalogo/CargaRapidaDeProductos.cliente";
import { armarLaCargaRapida } from "../../../../../../../ui/plantillas/catalogo/modelo-de-carga-rapida";
import { cargaRapidaDeProductosAccion } from "../../../../acciones-de-alta-rapida";

// `/catalogo/productos/carga-rapida`: dar de alta muchos productos de una vez, una fila por producto (DEC-PRO-013). Se llega con el botón «Carga rápida» de Productos. La página se ofrece solo a quien puede
// crear (`productos.crear`); el servidor vuelve a decidirlo, fila por fila, al guardar (y `articulos.controlar` para dejar controlando stock). Nada viene del navegador más que lo que se escribe: la empresa
// y la persona las pone el servidor.
export default async function PaginaDeLaCargaRapida() {
  return pantallaDeOperacion({ titulo: "catalogo.lista.carga_rapida" }, async ({ contexto }) => {
    if (!(await puedeCrearProductos(contexto))) {
      return <ErrorDelDetalle error={errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA")} />;
    }
    return (
      <CargaRapidaDeProductos carga={armarLaCargaRapida()} guardar={cargaRapidaDeProductosAccion} />
    );
  });
}
