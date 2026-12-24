import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import { pantallasVisiblesDeReservas } from "../../../../../../servidor/ofertas-de-reservas";
import { cargarLasSinPrecio } from "../../../../../../servidor/sin-precio-de-reservas";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import { armarLasPestanas } from "../../../../../../ui/plantillas/reservas/modelo-de-pestanas";
import { armarLasSinPrecio } from "../../../../../../ui/plantillas/reservas/modelo-sin-precio";
import { PantallaSinPrecio } from "../../../../../../ui/plantillas/reservas/PantallaSinPrecio";

// `/reservas/sin-precio`: las habitaciones de la sucursal de trabajo a las que les falta precio (DEC-RES-094). El permiso (`estadias.pactar_precio`) y el módulo los decide la consulta.
export default async function PaginaSinPrecio() {
  return pantallaDeOperacion({ titulo: "catalogo.precio.sin_precio" }, async ({ contexto }) => {
    const respuesta = await cargarLasSinPrecio(contexto);
    return (
      <PantallaSinPrecio
        sinPrecio={respuesta.ok ? armarLasSinPrecio(respuesta.dato) : null}
        pestanas={armarLasPestanas("sinPrecio", await pantallasVisiblesDeReservas(contexto))}
        error={respuesta.ok ? null : <ErrorDelDetalle error={respuesta.error} />}
      />
    );
  });
}
