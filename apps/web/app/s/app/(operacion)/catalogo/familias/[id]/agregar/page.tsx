import { pantallaDeOperacion } from "../../../../../../../../pantallas/operacion";
import { cargarLosCandidatosDeFamilia } from "../../../../../../../../servidor/familia";
import { puedeEditarProductos } from "../../../../../../../../servidor/ofertas-de-catalogo";
import { ErrorDelDetalle } from "../../../../../../../../ui/patrones/ErrorDelDetalle";
import { armarLosCandidatosDeFamilia } from "../../../../../../../../ui/plantillas/catalogo/modelo-de-familia";
import { PantallaDeAgregarAFamilia } from "../../../../../../../../ui/plantillas/catalogo/PantallaDeAgregarAFamilia";
import { agregarProductoAFamiliaAccion } from "../../../../../acciones-de-familia";

type PropsDePagina = Readonly<{
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}>;

const primero = (valor: string | string[] | undefined): string =>
  (Array.isArray(valor) ? valor[0] : valor) ?? "";

// `/catalogo/familias/[id]/agregar`: elegir un producto para ponerlo en la familia (maqueta `familias.html`, «Agregar producto»; la misma pantalla que usa «Secciones»). El texto buscado y la página
// viajan en la dirección; el id se busca entre las familias de la empresa (una que no está ahí sale como el genérico). La familia y la versión que se vio se ligan a la acción con `bind`; el
// producto elegido viaja en `agregar`. Los candidatos salen apagados sin `productos.editar` (cierra ante la duda).
export default async function PaginaDeAgregarAFamilia({ params, searchParams }: PropsDePagina) {
  const { id } = await params;
  const direccion = await searchParams;
  const buscado = primero(direccion["texto"]).trim();
  return pantallaDeOperacion(
    { titulo: "catalogo.seccion.agregar_producto" },
    async ({ contexto }) => {
      const respuesta = await cargarLosCandidatosDeFamilia(
        contexto,
        id,
        buscado,
        primero(direccion["despues"]),
      );
      if (!respuesta.ok) return <ErrorDelDetalle error={respuesta.error} />;
      const candidatos = armarLosCandidatosDeFamilia(
        respuesta.dato,
        buscado,
        await puedeEditarProductos(contexto),
      );
      return (
        <PantallaDeAgregarAFamilia
          candidatos={candidatos}
          accion={agregarProductoAFamiliaAccion.bind(
            null,
            candidatos.familia.id,
            candidatos.version,
          )}
        />
      );
    },
  );
}
