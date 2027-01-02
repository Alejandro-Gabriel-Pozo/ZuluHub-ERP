import { pantallaDeOperacion } from "../../../../../pantallas/operacion";
import { cargarLasAgencias, nuevoIdDeAgencias } from "../../../../../servidor/agencias";
import { ofertaConNombreDelPermiso } from "../../../../../servidor/permisos-de-la-persona";
import { cargarLosClientesDeLaReserva } from "../../../../../servidor/reserva-de-reservas";
import { ErrorDelDetalle } from "../../../../../ui/patrones/ErrorDelDetalle";
import type { AccionDeFormulario } from "../../../../../ui/patrones/FormularioDeAccion.cliente";
import { PorQueNoPuedo } from "../../../../../ui/patrones/PorQueNoPuedo";
import { PantallaDeAgencias } from "../../../../../ui/plantillas/agencias/PantallaDeAgencias";
import { textosDeAgencias } from "../../../../../ui/plantillas/agencias/textos-de-agencias";
import {
  cambiarEstadoDeAgenciaAccion,
  cargarAgenciaAccion,
  guardarComisionAccion,
} from "../../acciones-de-agencias";

// `/agencias` (DEC-RES-221): las agencias externas y su comisión. Entrando por la dirección sin permiso se dice cuál falta (DEC-PAN-138); mostrar no es autorizar: la consulta y cada acción vuelven a pedirlo.
export default async function PaginaDeAgencias() {
  return pantallaDeOperacion({ titulo: "agencias.titulo" }, async ({ contexto }) => {
    const ver = await ofertaConNombreDelPermiso(contexto, "agencias.ver");
    if (!ver.permitida && ver.motivo !== null) return <PorQueNoPuedo texto={ver.motivo} />;
    const agencias = await cargarLasAgencias(contexto);
    if (!agencias.ok) return <ErrorDelDetalle error={agencias.error} />;
    const puedeCargar = (await ofertaConNombreDelPermiso(contexto, "agencias.gestionar")).permitida;
    const clientes = puedeCargar ? await cargarLosClientesDeLaReserva(contexto) : null;
    const yaSon = new Set(agencias.dato.map((a) => a.parteId));
    const acciones: Record<string, { guardar: AccionDeFormulario; estado: AccionDeFormulario }> =
      {};
    if (puedeCargar) {
      for (const a of agencias.dato) {
        acciones[a.id] = {
          guardar: guardarComisionAccion.bind(null, a.id, a.version, a.activa, a.porcentaje),
          estado: cambiarEstadoDeAgenciaAccion.bind(null, a.id, a.version, !a.activa, a.porcentaje),
        };
      }
    }
    return (
      <PantallaDeAgencias
        agencias={agencias.dato}
        alta={
          puedeCargar
            ? {
                accion: cargarAgenciaAccion.bind(null, nuevoIdDeAgencias()),
                clientes: (clientes ?? []).filter((c) => c.activo && !yaSon.has(c.id)),
              }
            : null
        }
        acciones={acciones}
        textos={textosDeAgencias()}
      />
    );
  });
}
