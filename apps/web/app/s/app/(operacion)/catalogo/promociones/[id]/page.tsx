import { errorDeCodigo } from "../../../../../../../../../src/capacidades/experiencia/respuesta";
import { conTitulo, pantallaDeOperacion } from "../../../../../../../pantallas/operacion";
import { puedeEditarProductos } from "../../../../../../../servidor/ofertas-de-catalogo";
import {
  cargarLaPromocion,
  cargarParaArmarLaPromocion,
} from "../../../../../../../servidor/promociones";
import { cargarElSaleEnLaCarta } from "../../../../../../../servidor/sale-en-la-carta";
import { ErrorDelDetalle } from "../../../../../../../ui/patrones/ErrorDelDetalle";
import { estadoDeLaPromocionGuardada } from "../../../../../../../ui/plantillas/promociones/modelo-de-promocion-guardada";
import { PantallaDePromocion } from "../../../../../../../ui/plantillas/promociones/PantallaDePromocion.cliente";
import { SaleEnLaCartaDeLaPromocion } from "../../../../../../../ui/plantillas/promociones/SaleEnLaCartaDeLaPromocion.cliente";
import { textosDePromocion } from "../../../../../../../ui/plantillas/promociones/textos-de-promocion";
import { textosDeSaleEnLaCarta } from "../../../../../../../ui/plantillas/promociones/textos-de-sale-en-la-carta";
import {
  cambiarElSaleEnLaCartaAccion,
  guardarLaPromocionAccion,
} from "../../../../acciones-de-promociones";

type PropsDePagina = Readonly<{ params: Promise<{ id: string }> }>;

// `/catalogo/promociones/[id]`: «Editar» una promoción (maqueta «Promociones: lista, guardado, errores y lugar a elegir», aprobada por el dueño el 15/12/2026; PR-C2). Abrirla solo lee. El id de la dirección es
// lo único que viene del navegador: una promoción que no es de la empresa (ajena, inexistente, mal escrita) sale como el genérico, sin decir cuál. Nombre, precio y «Qué lleva» se editan y se guardan juntos, todo o nada
// (DEC-CAT-067), con lo que se vio como control de cada uno (si otra persona guardó antes, el servidor lo dice y no escribe). Una promoción que esta pantalla no puede armar sin perder
// algo (por ejemplo, dos lugares «Elige uno» de la misma sección) NO se abre: sale el genérico y su contenido queda como está. El permiso (`productos.editar`) lo vuelve a exigir el caso de uso al guardar.
export default async function PaginaDeEditarUnaPromocion({ params }: PropsDePagina) {
  const { id } = await params;
  return pantallaDeOperacion({ titulo: "catalogo.accion.editar" }, async ({ contexto }) => {
    const generico = errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA");
    if (!(await puedeEditarProductos(contexto))) return <ErrorDelDetalle error={generico} />;
    const promocion = await cargarLaPromocion(contexto, id);
    if (!promocion.ok) return <ErrorDelDetalle error={promocion.error} />;
    const carta = await cargarParaArmarLaPromocion(contexto);
    if (!carta.ok) return <ErrorDelDetalle error={carta.error} />;
    const estado = estadoDeLaPromocionGuardada(promocion.dato, carta.dato);
    if (estado === null) return <ErrorDelDetalle error={generico} />;
    // «Sale en la carta» (E3): si la lectura falla, la pantalla de editar se arma igual sin el interruptor (no se apaga la edición por una lectura caída).
    const sale = await cargarElSaleEnLaCarta(contexto);
    const delLocal = sale.ok
      ? sale.dato.find((x) => x.productoId === promocion.dato.id)
      : undefined;
    const textos = textosDePromocion();
    const textosDeLaCarta = textosDeSaleEnLaCarta();
    return conTitulo(
      promocion.dato.nombre,
      <>
        {sale.ok ? (
          <SaleEnLaCartaDeLaPromocion
            promocionId={promocion.dato.id}
            secciones={carta.dato.secciones}
            inicial={{ sale: delLocal?.sale ?? false, seccionId: delLocal?.seccionId ?? null }}
            textos={textosDeLaCarta}
            cambiar={cambiarElSaleEnLaCartaAccion}
          />
        ) : null}
        <PantallaDePromocion
          carta={carta.dato}
          textos={textos}
          guardar={guardarLaPromocionAccion}
          errorGenerico={generico}
          edicion={{
            estado,
            promocionId: promocion.dato.id,
            versionEsperada: promocion.dato.version,
            nombreEsperado: promocion.dato.nombre,
            precioIdEsperado: promocion.dato.precioId,
          }}
        />
      </>,
    );
  });
}
