import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import { cargarLaBandeja } from "../../../../../../servidor/consultas-de-alojamiento";
import { ofertaConNombreDelPermiso } from "../../../../../../servidor/permisos-de-la-persona";
import { sucursalDelPedido } from "../../../../../../servidor/sucursal-elegida";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import { PorQueNoPuedo } from "../../../../../../ui/patrones/PorQueNoPuedo";
import { armarConsulta } from "../../../../../../ui/plantillas/consultas/armar-consulta";
import { PantallaDeConsultas } from "../../../../../../ui/plantillas/consultas/PantallaDeConsultas";
import { textosDeConsultas } from "../../../../../../ui/plantillas/consultas/textos-de-consultas";

// `/reservas/consultas` (DEC-RES-230): de la dirección solo viene si se miran las descartadas. Mostrar no es autorizar.
export default async function PaginaDeConsultas({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const descartadas = (await searchParams)["ver"] === "descartadas";
  return pantallaDeOperacion({ titulo: "reservas.consultas.titulo" }, async ({ contexto }) => {
    const ver = await ofertaConNombreDelPermiso(contexto, "consultas.ver");
    if (!ver.permitida && ver.motivo !== null) return <PorQueNoPuedo texto={ver.motivo} />;
    const bandeja = await cargarLaBandeja(contexto, descartadas);
    if (!bandeja.ok) return <ErrorDelDetalle error={bandeja.error} />;
    const atender = await ofertaConNombreDelPermiso(contexto, "consultas.atender");
    const sucursales = await sucursalDelPedido(contexto);
    const elegibles = sucursales.ok ? sucursales.dato.elegibles : [];
    return (
      <PantallaDeConsultas
        filas={bandeja.dato.consultas.map((c) => armarConsulta(c, elegibles, contexto.ahora))}
        descartadas={descartadas}
        hayMas={bandeja.dato.hayMas}
        motivoSinCargar={atender.permitida ? null : atender.motivo}
        textos={textosDeConsultas()}
      />
    );
  });
}
