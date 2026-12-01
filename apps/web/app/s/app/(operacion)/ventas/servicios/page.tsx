import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import { serviciosDeLaPagina } from "../../../../../../servidor/servicios";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import { ListaDeServicios } from "../../../../../../ui/plantillas/servicio/ListaDeServicios";
import { cursorDeLaDireccion } from "../../../../../../ui/plantillas/servicio/modelo-del-servicio";
import { textosDelServicio } from "../../../../../../ui/plantillas/servicio/textos-del-servicio";

type PropsDePagina = Readonly<{
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}>;

// `/ventas/servicios` (SAL-SRV, D9): los servicios de la sucursal elegida en este dispositivo, el más reciente primero, por cursor. La sucursal la fija el servidor y la lectura exige `servicio.ver`; de la dirección
// solo se lee `despues` (el último que se vio, «instante|id»): uno mal formado lo rechaza el servidor (el genérico), nunca se muestra la primera página como si fuera la pedida.
export default async function PaginaDeServicios({ searchParams }: PropsDePagina) {
  const params = await searchParams;
  const cursor = cursorDeLaDireccion(params["despues"]);
  return pantallaDeOperacion({ titulo: "ventas.servicio.titulo" }, async ({ contexto }) => {
    const lista = await serviciosDeLaPagina(
      contexto,
      cursor === undefined ? undefined : { abiertoEn: cursor.instante, id: cursor.id },
    );
    if (!lista.ok) return <ErrorDelDetalle error={lista.error} />;
    return <ListaDeServicios lista={lista.dato} textos={textosDelServicio()} />;
  });
}
