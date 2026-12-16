import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import {
  puedeCambiarElEstadoDelProducto,
  puedeEditarProductos,
  puedeCambiarPrecios,
  puedeCrearProductos,
} from "../../../../../../servidor/ofertas-de-catalogo";
import { cargarLasPromociones } from "../../../../../../servidor/promociones";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import {
  armarElEnlaceDeNuevaPromocion,
  armarLaListaDePromociones,
  PARAMETRO_DE_PROMOCION_NUEVA,
  textosDeLaListaDePromociones,
} from "../../../../../../ui/plantillas/promociones/modelo-de-lista-de-promociones";
import { PantallaDeListaDePromociones } from "../../../../../../ui/plantillas/promociones/PantallaDeListaDePromociones";
import { AvisoDeGuardado } from "../../../../../../ui/patrones/AvisoDeGuardado.cliente";
import { seGuardo } from "../../../../../../ui/patrones/guardado";
import { texto } from "../../../../../../../../src/capacidades/vocabulario/vocabulario";
import { cambiarElEstadoDeLaPromocionAccion } from "../../../acciones-de-promociones";

// `/catalogo/promociones`: las promociones (combos) de la empresa (maqueta «Promociones: lista, guardado, errores y lugar a elegir», aprobada por el dueño el 15/12/2026, DEC-CAT-063). Abrirlo solo
// lee. La empresa y la persona salen de la sesión; el permiso (`productos.ver`) lo decide el servidor dentro de la consulta: sin permiso o con una falla sale el mensaje del catálogo, sin filas ni
// botones. Al guardar una promoción nueva vuelve acá con `?guardado=1&nueva=<id>`: «Guardado» una vez y su fila resaltada. Cada fila lleva «Desactivar» o «Reactivar»: la promoción y el estado que se quiere los liga la página con `.bind`, y el permiso lo vuelve a exigir el servidor al enviar.
type PropsDePagina = Readonly<{
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}>;

export default async function PaginaDePromociones({ searchParams }: PropsDePagina) {
  const params = await searchParams;
  return pantallaDeOperacion({ titulo: "catalogo.promocion.menu" }, async ({ contexto }) => {
    const promociones = await cargarLasPromociones(contexto);
    if (!promociones.ok) return <ErrorDelDetalle error={promociones.error} />;
    const [puedeDesactivar, puedeReactivar, puedeCrear, puedeCambiarPrecio, puedeEditar] =
      await Promise.all([
        puedeCambiarElEstadoDelProducto(contexto, true),
        puedeCambiarElEstadoDelProducto(contexto, false),
        puedeCrearProductos(contexto),
        puedeCambiarPrecios(contexto),
        puedeEditarProductos(contexto),
      ]);
    const filas = armarLaListaDePromociones(
      promociones.dato,
      puedeDesactivar,
      puedeReactivar,
      puedeEditar,
    );
    const nueva = params[PARAMETRO_DE_PROMOCION_NUEVA];
    const resaltada =
      typeof nueva === "string" && promociones.dato.some((p) => p.id === nueva) ? nueva : null;
    return (
      <>
        {seGuardo(params) ? <AvisoDeGuardado texto={texto({}, "catalogo.ficha.guardada")} /> : null}
        <PantallaDeListaDePromociones
          resaltada={resaltada}
          filas={filas}
          acciones={Object.fromEntries(
            filas.map((f) => [
              f.id,
              cambiarElEstadoDeLaPromocionAccion.bind(null, f.id, f.activaPedida),
            ]),
          )}
          nueva={armarElEnlaceDeNuevaPromocion(puedeCrear && puedeCambiarPrecio)}
          textos={textosDeLaListaDePromociones()}
        />
      </>
    );
  });
}
