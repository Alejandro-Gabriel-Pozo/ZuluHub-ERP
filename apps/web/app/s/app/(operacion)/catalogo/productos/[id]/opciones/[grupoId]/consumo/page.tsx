import { conTitulo, pantallaDeOperacion } from "../../../../../../../../../../pantallas/operacion";
import {
  PARAMETRO_DE_COBERTURA,
  cargarElAvisoDeCobertura,
  cargarElConsumo,
} from "../../../../../../../../../../servidor/consumo";
import { Aviso } from "../../../../../../../../../../ui/componentes/Aviso";
import { puedeEditarOpciones } from "../../../../../../../../../../servidor/modulos";
import { ErrorDelDetalle } from "../../../../../../../../../../ui/patrones/ErrorDelDetalle";
import { FormularioDeConsumoDeUnGrupo } from "../../../../../../../../../../ui/plantillas/catalogo/FormularioDeConsumoDeUnGrupo.cliente";
import { armarElConsumo } from "../../../../../../../../../../ui/plantillas/catalogo/modelo-de-consumo";
import { guardarConsumoAccion } from "../../../../../../../acciones-de-opciones";

type PropsDePagina = Readonly<{
  params: Promise<{ id: string; grupoId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}>;

// `/catalogo/productos/[id]/opciones/[grupoId]/consumo`: «Qué consume» cada opción de un grupo (maqueta `productos.html`, función `vConsumo`). Los dos ids de la dirección son lo único que viene
// del navegador: un grupo que no está en el producto (ajeno, inexistente, desactivado, la variante) sale como el genérico. La acción lleva la versión de las opciones que se vio y los ids de las
// opciones de las tarjetas: el formulario solo manda insumos, cantidades y la escala, nunca ids de opciones. Tras guardar con insumos sin artículo ni receta la dirección trae la marca
// `sinCobertura=1` y la página muestra el aviso (DEC-STK-026) recalculado con lo guardado; el texto nunca viene del navegador.
export default async function PaginaDelConsumoDeUnGrupo({ params, searchParams }: PropsDePagina) {
  const { id, grupoId } = await params;
  const pedidoElAviso = (await searchParams)[PARAMETRO_DE_COBERTURA] === "1";
  return pantallaDeOperacion({ titulo: "catalogo.lista.titulo" }, async ({ contexto }) => {
    const respuesta = await cargarElConsumo(contexto, id, grupoId);
    if (!respuesta.ok) return <ErrorDelDetalle error={respuesta.error} />;
    const consumo = armarElConsumo(respuesta.dato);
    const aviso = pedidoElAviso ? await cargarElAvisoDeCobertura(contexto, respuesta.dato) : null;
    return conTitulo(
      respuesta.dato.nombre,
      <>
        {aviso === null ? null : <Aviso tono="aviso">{aviso}</Aviso>}
        <FormularioDeConsumoDeUnGrupo
          key={`${consumo.id}-${grupoId}-${String(respuesta.dato.versionDeOpciones)}`}
          consumo={consumo}
          accion={guardarConsumoAccion.bind(
            null,
            consumo.id,
            respuesta.dato.versionDeOpciones,
            grupoId,
            respuesta.dato.opciones.map((o) => o.id),
          )}
          puedeGuardar={await puedeEditarOpciones(contexto)}
        />
      </>,
    );
  });
}
