import { LARGO_MAXIMO_DE_LA_BUSQUEDA_DE_DEUDORES } from "../../../../../../../../src/modulos/cuenta_corriente/publico";
import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import { leerLosDeudores } from "../../../../../../servidor/cobrar-deuda";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import { BuscadorDeDeudores } from "../../../../../../ui/plantillas/cuenta-corriente/BuscadorDeDeudores.cliente";
import { textosDeCobrarDeuda } from "../../../../../../ui/plantillas/cuenta-corriente/textos-de-cobrar-deuda";

type PropsDePagina = Readonly<{
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}>;

// `/caja/cobrar-deuda`: buscar por nombre al cliente que debe. Lo escrito viaja en la dirección (`?q=`); el servidor exige la acción de cobrar a cuenta y devuelve solo id y nombre.
export default async function PaginaDeBuscarDeuda({ searchParams }: PropsDePagina) {
  const { q } = await searchParams;
  const consulta = typeof q === "string" ? q : "";
  return pantallaDeOperacion(
    { titulo: "cuenta_corriente.cobrar_deuda.titulo" },
    async ({ contexto }) => {
      const respuesta = await leerLosDeudores(contexto, consulta);
      if (!respuesta.ok) return <ErrorDelDetalle error={respuesta.error} />;
      return (
        <BuscadorDeDeudores
          key={consulta}
          textos={textosDeCobrarDeuda()}
          consulta={consulta}
          clientes={respuesta.dato.corta ? null : respuesta.dato.clientes}
          largoMaximo={LARGO_MAXIMO_DE_LA_BUSQUEDA_DE_DEUDORES}
        />
      );
    },
  );
}
