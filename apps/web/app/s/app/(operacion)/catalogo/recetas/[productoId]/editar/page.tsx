import { altaRapidaDeProductoAccion } from "../../../../../acciones-de-alta-rapida";
import { errorDeCodigo } from "../../../../../../../../../../src/capacidades/experiencia/respuesta";
import { conTitulo, pantallaDeOperacion } from "../../../../../../../../pantallas/operacion";
import { puedeEditarRecetas } from "../../../../../../../../servidor/ofertas-de-stock";
import {
  cargarLaReceta,
  cargarLaRecetaDeLaSucursal,
  cargarLosIngredientes,
} from "../../../../../../../../servidor/recetas";
import { ErrorDelDetalle } from "../../../../../../../../ui/patrones/ErrorDelDetalle";
import {
  armarElFormulario,
  unidadesDelFormulario,
} from "../../../../../../../../ui/plantillas/recetas/modelo-de-formulario-de-receta";
import { FormularioDeReceta } from "../../../../../../../../ui/plantillas/recetas/FormularioDeReceta.cliente";
import {
  confirmarRecetaAccion,
  confirmarRecetaPropiaAccion,
  guardarRecetaAccion,
  guardarRecetaPropiaAccion,
} from "../../../../../acciones-de-recetas";

type PropsDePagina = Readonly<{ params: Promise<{ productoId: string }> }>;

// `/catalogo/recetas/[productoId]/editar`: editar la receta vigente de un producto; guardar crea una versión NUEVA y nada se pisa (maqueta `receta.html`, 15/11/2026). El id de la dirección es lo
// único que viene del navegador: un producto que no es de la empresa, no tiene receta o está mal escrito sale como el genérico. La acción lleva la última versión que se vio (si otra persona guardó
// antes, el servidor rechaza sin escribir) y la unidad de cada ingrediente. Solo se ofrece a quien puede guardar (`composiciones.editar`); el servidor vuelve a decidirlo al guardar.
export default async function PaginaDeEditarLaReceta({ params }: PropsDePagina) {
  const { productoId } = await params;
  return pantallaDeOperacion({ titulo: "receta.pantalla.recetas" }, async ({ contexto }) => {
    if (!(await puedeEditarRecetas(contexto))) {
      return <ErrorDelDetalle error={errorDeCodigo("RECETA_ACCION_NO_PERMITIDA")} />;
    }
    // Receta propia por sucursal: con una sucursal con la que trabajar se edita lo que rige en ella (la propia o, si no tiene, la de la central) y se ofrecen DOS guardados explícitos: «Guardar como versión N»
    // (la central, solo con alcance sobre todas las sucursales y solo si lo que se edita es la central: así la propia nunca pisa a la central) y «Guardar como receta propia» (la de ESA sucursal).
    const deLaSucursal = await cargarLaRecetaDeLaSucursal(contexto, productoId);
    if (!deLaSucursal.ok) return <ErrorDelDetalle error={deLaSucursal.error} />;
    const sucursal = deLaSucursal.dato;
    if (sucursal !== null) {
      const ofreceLaCentral = sucursal.puedeEditarLaCentral && sucursal.rige === "CENTRAL";
      if (sucursal.ficha === null || !(ofreceLaCentral || sucursal.puedeEditarLaPropia)) {
        return <ErrorDelDetalle error={errorDeCodigo("RECETA_ACCION_NO_PERMITIDA")} />;
      }
      const ingredientes = await cargarLosIngredientes(contexto, productoId);
      if (!ingredientes.ok) return <ErrorDelDetalle error={ingredientes.error} />;
      const { producto, ficha } = sucursal;
      const formulario = armarElFormulario({
        producto: { id: producto.id, nombre: producto.nombre },
        productos: [],
        productoElegido: "",
        ingredientes: ingredientes.dato,
        rinde: ficha.rinde,
        pasos: ficha.pasos,
        lineas: ficha.componentes.map((c) => ({
          ingredienteId: c.productoId,
          nombre: c.nombre,
          unidadId: c.unidadId,
          bruto: c.bruto,
          merma: c.merma,
        })),
        version: sucursal.ultimaCentral,
      });
      const unidades = unidadesDelFormulario(formulario);
      const ligadoDeLaPropia = {
        productoId: producto.id,
        versionEsperada: sucursal.ultimaPropia,
        origenNumero: sucursal.ultimaCentral,
        unidades,
      };
      return conTitulo(
        formulario.titulo,
        <FormularioDeReceta
          key={`${producto.id}-${String(sucursal.ultimaCentral)}-${String(sucursal.ultimaPropia)}`}
          formulario={formulario}
          crearProducto={altaRapidaDeProductoAccion}
          crearProducto={altaRapidaDeProductoAccion}
          accion={
            ofreceLaCentral
              ? guardarRecetaAccion.bind(null, {
                  productoId: producto.id,
                  versionEsperada: sucursal.ultimaCentral,
                  unidades,
                })
              : null
          }
          {...(sucursal.puedeEditarLaPropia
            ? { accionPropia: guardarRecetaPropiaAccion.bind(null, ligadoDeLaPropia) }
            : {})}
          confirmar={
            ofreceLaCentral
              ? confirmarRecetaAccion.bind(null, {
                  productoId: producto.id,
                  versionEsperada: sucursal.ultimaCentral,
                  unidades,
                })
              : confirmarRecetaPropiaAccion.bind(null, ligadoDeLaPropia)
          }
        />,
      );
    }
    const receta = await cargarLaReceta(contexto, productoId);
    if (!receta.ok) return <ErrorDelDetalle error={receta.error} />;
    if (receta.dato === null || receta.dato.ficha === null) {
      return <ErrorDelDetalle error={errorDeCodigo("RECETA_ACCION_NO_PERMITIDA")} />;
    }
    const ingredientes = await cargarLosIngredientes(contexto, productoId);
    if (!ingredientes.ok) return <ErrorDelDetalle error={ingredientes.error} />;
    const { producto, ficha, ultimaVersion } = receta.dato;
    const formulario = armarElFormulario({
      producto: { id: producto.id, nombre: producto.nombre },
      productos: [],
      productoElegido: "",
      ingredientes: ingredientes.dato,
      rinde: ficha.rinde,
      pasos: ficha.pasos,
      lineas: ficha.componentes.map((c) => ({
        ingredienteId: c.productoId,
        nombre: c.nombre,
        unidadId: c.unidadId,
        bruto: c.bruto,
        merma: c.merma,
      })),
      version: ultimaVersion,
    });
    const ligado = {
      productoId: producto.id,
      versionEsperada: ultimaVersion,
      unidades: unidadesDelFormulario(formulario),
    };
    return conTitulo(
      formulario.titulo,
      <FormularioDeReceta
        key={`${producto.id}-${String(ultimaVersion)}`}
        formulario={formulario}
        crearProducto={altaRapidaDeProductoAccion}
        accion={guardarRecetaAccion.bind(null, ligado)}
        confirmar={confirmarRecetaAccion.bind(null, ligado)}
      />,
    );
  });
}
