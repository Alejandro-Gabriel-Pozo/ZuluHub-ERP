import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import { cargarLasSucursales, ofertasDeSucursales } from "../../../../../../servidor/sucursales";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import { armarLaListaDeSucursales } from "../../../../../../ui/plantillas/sucursales/modelo-de-sucursales";
import { desactivarSucursalAccion, reactivarSucursalAccion } from "../../../acciones-de-sucursales";
import { PantallaDeListaDeSucursales } from "../../../../../../ui/plantillas/sucursales/PantallaDeListaDeSucursales";

// `/cuenta/sucursales`: las sucursales de la empresa, activas y desactivadas. Abrirlo solo lee. La empresa y la persona salen de la sesión; el permiso (`sucursales.ver`) lo decide el servidor dentro de la consulta. Sin permiso o con una
// falla sale el mensaje genérico del catálogo, sin filas ni botones. «Nueva sucursal», «Desactivar» y «Reactivar» se ofrecen solo a quien puede; el servidor lo vuelve a exigir.
export default async function PaginaDeSucursales() {
  return pantallaDeOperacion({ titulo: "usuarios.campo.sucursales" }, async ({ contexto }) => {
    const sucursales = await cargarLasSucursales(contexto);
    if (!sucursales.ok) return <ErrorDelDetalle error={sucursales.error} />;
    const ofertas = await ofertasDeSucursales(contexto);
    return (
      <PantallaDeListaDeSucursales
        lista={armarLaListaDeSucursales(sucursales.dato, {}, ofertas)}
        accionDe={(cambio, sucursalId) =>
          (cambio === "DESACTIVAR" ? desactivarSucursalAccion : reactivarSucursalAccion).bind(
            null,
            sucursalId,
          )
        }
      />
    );
  });
}
