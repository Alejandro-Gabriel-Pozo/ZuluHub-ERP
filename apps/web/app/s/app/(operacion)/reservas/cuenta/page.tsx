import { conTitulo, pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import { cargarLaCuentaDeLaEstadia } from "../../../../../../servidor/cuenta-de-estadia";
import { quedaAlgoPorFacturar } from "../../../../../../servidor/factura-de-estadia";
import { ofertaConNombreDelPermiso } from "../../../../../../servidor/permisos-de-la-persona";
import { nuevaClaveDeReservas } from "../../../../../../servidor/reservas";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import { armarLaCuenta } from "../../../../../../ui/plantillas/reservas/modelo-de-la-cuenta";
import { PantallaDeLaCuenta } from "../../../../../../ui/plantillas/reservas/PantallaDeLaCuenta";
import { pasarNochesAccion } from "../../../acciones-de-cuenta-de-estadia";

const unico = (v: string | string[] | undefined): string => (typeof v === "string" ? v : "");

// `/reservas/cuenta?estadia=<id>&reserva=<id>`: la cuenta de una estadía. Verla pide `folios.ver`; pasar las noches, `estadias.liquidar` y, sin cuenta, `folios.abrir`: todo lo vuelve a decidir el servidor.
export default async function PaginaDeLaCuenta({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const consulta = await searchParams;
  const estadiaId = unico(consulta["estadia"]);
  return pantallaDeOperacion({ titulo: "reservas.menu.area" }, async ({ contexto }) => {
    const respuesta = await cargarLaCuentaDeLaEstadia(contexto, estadiaId);
    if (!respuesta.ok) return <ErrorDelDetalle error={respuesta.error} />;
    const leida = respuesta.dato;
    let facturar = await ofertaConNombreDelPermiso(contexto, "comprobantes.emitir");
    if (facturar.permitida && !(await quedaAlgoPorFacturar(contexto, estadiaId))) {
      facturar = { ...facturar, permitida: false };
    }
    const cuenta = armarLaCuenta(leida, unico(consulta["reserva"]), {
      vincular: await ofertaConNombreDelPermiso(contexto, "estadias.editar"),
      entrada: await ofertaConNombreDelPermiso(contexto, "estadias.registrar_entrada"),
      ajustarPrecio: await ofertaConNombreDelPermiso(contexto, "estadias.ajustar_precio"),
      facturar,
    });
    let pasar;
    if (leida.paraPasar.length > 0) {
      let oferta = await ofertaConNombreDelPermiso(contexto, "estadias.liquidar");
      if (oferta.permitida && !leida.abierta) {
        oferta = await ofertaConNombreDelPermiso(contexto, "folios.abrir");
      }
      pasar = {
        accion: oferta.permitida
          ? pasarNochesAccion.bind(null, estadiaId, nuevaClaveDeReservas(), leida.paraPasar)
          : undefined,
        motivo: oferta.permitida ? null : oferta.motivo,
      };
    }
    return conTitulo(cuenta.titulo, <PantallaDeLaCuenta cuenta={cuenta} pasar={pasar} />);
  });
}
