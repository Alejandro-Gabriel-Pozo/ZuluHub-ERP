import { pantallaDeOperacion } from "../../../../../../../pantallas/operacion";
import {
  cargarLasFichasParecidas,
  cargarUnaConsulta,
} from "../../../../../../../servidor/consultas-de-alojamiento";
import { ofertaConNombreDelPermiso } from "../../../../../../../servidor/permisos-de-la-persona";
import { sucursalDelPedido } from "../../../../../../../servidor/sucursal-elegida";
import { ErrorDelDetalle } from "../../../../../../../ui/patrones/ErrorDelDetalle";
import { PorQueNoPuedo } from "../../../../../../../ui/patrones/PorQueNoPuedo";
import { RUTA_DE_CLIENTES } from "../../../../../../../ui/plantillas/clientes/modelo-de-directorio";
import { armarConsulta } from "../../../../../../../ui/plantillas/consultas/armar-consulta";
import { PantallaDeLaConsulta } from "../../../../../../../ui/plantillas/consultas/PantallaDeLaConsulta";
import { textosDeConsultas } from "../../../../../../../ui/plantillas/consultas/textos-de-consultas";
import { porQueSeParece } from "../../../../../../../ui/plantillas/reservas/por-que-se-parece";
import {
  atenderConsultaAccion,
  crearClienteDeConsultaAccion,
  descartarConsultaAccion,
} from "../../../../acciones-de-consultas";

// `/reservas/consultas/consulta?id=<id>`: la ficha. El id se valida en el servidor, que además exige permiso y alcance.
export default async function PaginaDeLaConsulta({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await searchParams;
  const consultaId = typeof id === "string" ? id : "";
  return pantallaDeOperacion({ titulo: "reservas.consultas.titulo" }, async ({ contexto }) => {
    const ver = await ofertaConNombreDelPermiso(contexto, "consultas.ver");
    if (!ver.permitida && ver.motivo !== null) return <PorQueNoPuedo texto={ver.motivo} />;
    const leida = await cargarUnaConsulta(contexto, consultaId);
    if (!leida.ok) return <ErrorDelDetalle error={leida.error} />;
    const c = leida.dato;
    const atender = await ofertaConNombreDelPermiso(contexto, "consultas.atender");
    const verClientes = await ofertaConNombreDelPermiso(contexto, "partes.ver");
    const crearClientes = await ofertaConNombreDelPermiso(contexto, "partes.crear");
    // Con ver clientes alcanza para avisar parecidas y vincular una; crear una nueva pide además poder crearlas.
    const parecidas =
      c.parteId === null && atender.permitida && verClientes.permitida
        ? await cargarLasFichasParecidas(contexto, c.id)
        : null;
    if (parecidas !== null && !parecidas.ok) return <ErrorDelDetalle error={parecidas.error} />;
    const sucursales = await sucursalDelPedido(contexto);
    return (
      <PantallaDeLaConsulta
        consulta={armarConsulta(c, sucursales.ok ? sucursales.dato.elegibles : [], contexto.ahora)}
        rutaDelCliente={
          c.parteId !== null && verClientes.permitida ? `${RUTA_DE_CLIENTES}/${c.parteId}` : null
        }
        acciones={{
          motivoSinAtender: atender.permitida ? null : atender.motivo,
          atender: atenderConsultaAccion.bind(null, c.id, c.version),
          descartar: descartarConsultaAccion.bind(null, c.id, c.version),
          cliente:
            c.parteId !== null
              ? null
              : {
                  accion: crearClienteDeConsultaAccion.bind(null, c.id),
                  motivoSinPermiso: atender.permitida ? verClientes.motivo : atender.motivo,
                  motivoSinCrear: crearClientes.permitida ? null : crearClientes.motivo,
                  parecidas: (parecidas?.ok === true ? parecidas.dato : []).map((f) => ({
                    parteId: f.parteId,
                    etiqueta: `${f.nombre} (${porQueSeParece(f)})`,
                    // Dos que se leen igual no se pueden elegir: sería vincular a cualquiera.
                    indistinguible: f.indistinguible,
                  })),
                },
        }}
        textos={textosDeConsultas()}
      />
    );
  });
}
