import { pantallaDeOperacion } from "../../../../../../../pantallas/operacion";
import { nuevoIdDeConsulta } from "../../../../../../../servidor/consultas-de-alojamiento";
import { ofertaConNombreDelPermiso } from "../../../../../../../servidor/permisos-de-la-persona";
import { sucursalDelPedido } from "../../../../../../../servidor/sucursal-elegida";
import { ErrorDelDetalle } from "../../../../../../../ui/patrones/ErrorDelDetalle";
import { PorQueNoPuedo } from "../../../../../../../ui/patrones/PorQueNoPuedo";
import { EnlaceDeAccion } from "../../../../../../../ui/componentes/EnlaceDeAccion";
import { FormularioDeConsulta } from "../../../../../../../ui/plantillas/consultas/FormularioDeConsulta.cliente";
import { RUTA_DE_CONSULTAS } from "../../../../../../../ui/plantillas/consultas/rutas-de-consultas";
import { textosDeConsultas } from "../../../../../../../ui/plantillas/consultas/textos-de-consultas";
import { cargarConsultaAccion } from "../../../../acciones-de-consultas";

// `/reservas/consultas/nueva`: la sucursal es la de trabajo, la pone el servidor; sin una elegida no se asume ninguna.
export default async function PaginaDeNuevaConsulta() {
  return pantallaDeOperacion({ titulo: "reservas.consultas.cargar" }, async ({ contexto }) => {
    const puede = await ofertaConNombreDelPermiso(contexto, "consultas.atender");
    if (!puede.permitida && puede.motivo !== null) return <PorQueNoPuedo texto={puede.motivo} />;
    const sucursal = await sucursalDelPedido(contexto);
    if (!sucursal.ok) return <ErrorDelDetalle error={sucursal.error} />;
    const textos = textosDeConsultas();
    return (
      <>
        <EnlaceDeAccion variante="secundaria" href={RUTA_DE_CONSULTAS}>
          {textos.titulo}
        </EnlaceDeAccion>
        {sucursal.dato.efectiva === "" ? (
          <p>{textos.elegirSucursal}</p>
        ) : (
          <FormularioDeConsulta
            accion={cargarConsultaAccion.bind(null, nuevoIdDeConsulta(), sucursal.dato.efectiva)}
            textos={textos}
          />
        )}
      </>
    );
  });
}
