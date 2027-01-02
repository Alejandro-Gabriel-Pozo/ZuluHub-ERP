import { fechaYHoraParaMostrar } from "../../../../../../../../src/primitivas/tiempo/instante-para-mostrar";
import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import {
  cargarLasAgencias,
  cargarLiquidaciones,
  cargarPendientes,
  nuevoIdDeAgencias,
} from "../../../../../../servidor/agencias";
import { ofertaConNombreDelPermiso } from "../../../../../../servidor/permisos-de-la-persona";
import { sucursalDelPedido } from "../../../../../../servidor/sucursal-elegida";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import { PorQueNoPuedo } from "../../../../../../ui/patrones/PorQueNoPuedo";
import { PantallaDeLiquidaciones } from "../../../../../../ui/plantillas/agencias/PantallaDeLiquidaciones";
import { RUTA_DE_LIQUIDACIONES_DE_AGENCIAS } from "../../../../../../ui/plantillas/agencias/rutas-de-agencias";
import { textosDeAgencias } from "../../../../../../ui/plantillas/agencias/textos-de-agencias";
import { anularLiquidacionAccion, liquidarAgenciaAccion } from "../../../acciones-de-agencias";

// `/agencias/liquidaciones?agencia=<id>` (DEC-RES-221): lo que falta liquidar de una agencia en la sucursal de trabajo y el historial. De la dirección solo viene qué agencia se mira: la sucursal, la empresa
// y los importes los pone el servidor. Liquidar solo anota.
export default async function PaginaDeLiquidaciones({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { agencia, anotada } = await searchParams;
  return pantallaDeOperacion({ titulo: "agencias.liquidaciones.titulo" }, async ({ contexto }) => {
    const ver = await ofertaConNombreDelPermiso(contexto, "agencias.ver");
    if (!ver.permitida && ver.motivo !== null) return <PorQueNoPuedo texto={ver.motivo} />;
    const [agencias, historial] = [
      await cargarLasAgencias(contexto),
      await cargarLiquidaciones(contexto),
    ];
    if (!agencias.ok) return <ErrorDelDetalle error={agencias.error} />;
    if (!historial.ok) return <ErrorDelDetalle error={historial.error} />;
    const elegida = agencias.dato.find((a) => a.id === agencia) ?? null;
    const liquidar = await ofertaConNombreDelPermiso(contexto, "agencias.liquidar");
    const puedeAnular = (await ofertaConNombreDelPermiso(contexto, "agencias.anular_liquidacion"))
      .permitida;
    const sucursales = await sucursalDelPedido(contexto);
    const sucursal = sucursales.ok ? sucursales.dato.efectiva : null;
    const pendientes =
      elegida !== null && sucursal !== null && liquidar.permitida
        ? await cargarPendientes(contexto, elegida.id, sucursal)
        : null;
    const nueva = nuevoIdDeAgencias();
    const volverA = `${RUTA_DE_LIQUIDACIONES_DE_AGENCIAS}?agencia=${elegida?.id ?? ""}&anotada=${nueva}`;
    const filas = historial.dato.map(
      ({ liquidadaEn, anuladaEn, liquidadaPor, anuladaPor, ...l }) => ({
        ...l,
        liquidadaPor,
        anuladaPor,
        liquidadaEl: fechaYHoraParaMostrar(liquidadaEn.toISOString()),
        anuladaEl: anuladaEn === null ? null : fechaYHoraParaMostrar(anuladaEn.toISOString()),
        accionDeAnular:
          anuladaEn === null && puedeAnular ? anularLiquidacionAccion.bind(null, l.id) : null,
      }),
    );
    return (
      <PantallaDeLiquidaciones
        agencias={agencias.dato}
        elegida={elegida?.id ?? null}
        motivoSinLiquidar={liquidar.permitida ? null : liquidar.motivo}
        pendientes={pendientes?.ok === true ? pendientes.dato.habitaciones : null}
        error={pendientes?.ok === false ? pendientes.error : null}
        accionDeLiquidar={
          elegida !== null && sucursal !== null
            ? liquidarAgenciaAccion.bind(null, nueva, elegida.id, sucursal, volverA)
            : null
        }
        // Solo si la anotada existe, es de la agencia que se mira y sigue vigente: la dirección sola no alcanza.
        anotada={
          filas.find(
            (l) => l.id === anotada && l.agenciaId === elegida?.id && l.anuladaEl === null,
          ) ?? null
        }
        liquidaciones={filas}
        textos={textosDeAgencias()}
      />
    );
  });
}
