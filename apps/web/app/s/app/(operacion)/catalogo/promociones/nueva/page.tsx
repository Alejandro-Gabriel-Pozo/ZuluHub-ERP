import { errorDeCodigo } from "../../../../../../../../../src/capacidades/experiencia/respuesta";
import { pantallaDeOperacion } from "../../../../../../../pantallas/operacion";
import { puedeCambiarPrecios, puedeCrearProductos } from "../../../../../../../servidor/modulos";
import { cargarParaArmarLaPromocion } from "../../../../../../../servidor/promociones";
import { ErrorDelDetalle } from "../../../../../../../ui/patrones/ErrorDelDetalle";
import { PantallaDePromocion } from "../../../../../../../ui/plantillas/promociones/PantallaDePromocion.cliente";
import { textosDePromocion } from "../../../../../../../ui/plantillas/promociones/textos-de-promocion";
import { crearLaPromocionAccion } from "../../../../acciones-de-promociones";

// `/catalogo/promociones/nueva`: armar una promoción por secciones (maqueta «Armar promoción por secciones», aprobada por el dueño el 15/12/2026). Se llega por la fila «Promociones» del menú. La
// página se ofrece solo a quien puede crear productos y cambiar precios (lo que `crearConjunto` exige); el servidor vuelve a decidirlo al guardar. Lo que se ofrece es lo de la venta rápida de la
// sucursal elegida. La lista de promociones (ver lo creado, editar, pausar) es un tramo siguiente.
export default async function PaginaDeNuevaPromocion() {
  return pantallaDeOperacion({ titulo: "catalogo.promocion.titulo" }, async ({ contexto }) => {
    if (!(await puedeCrearProductos(contexto)) || !(await puedeCambiarPrecios(contexto))) {
      return <ErrorDelDetalle error={errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA")} />;
    }
    const carta = await cargarParaArmarLaPromocion(contexto);
    if (!carta.ok) return <ErrorDelDetalle error={carta.error} />;
    return (
      <PantallaDePromocion
        carta={carta.dato}
        textos={textosDePromocion()}
        guardar={crearLaPromocionAccion}
        errorGenerico={errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA")}
      />
    );
  });
}
