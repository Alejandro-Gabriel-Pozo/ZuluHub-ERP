import { texto } from "../../../../../../../../src/capacidades/vocabulario/vocabulario";
import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import { puedeLaAccion } from "../../../../../../servidor/permisos-de-la-persona";
import { puedeEnStock } from "../../../../../../servidor/ofertas-de-stock";
import { cargarLasVentasSinDescontar } from "../../../../../../servidor/ventas-sin-descontar";
import { formatearFecha } from "../../../../../../ui/patrones/formato-fiscal";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import { pestanasDeStock } from "../../../../../../ui/plantillas/stock/pestanas-de-stock";
import { PestanasDeStock } from "../../../../../../ui/plantillas/stock/PestanasDeStock";
import { armarSinDescontar } from "../../../../../../ui/plantillas/stock/sin-descontar/modelo-de-sin-descontar";
import { PantallaDeSinDescontar } from "../../../../../../ui/plantillas/stock/sin-descontar/PantallaDeSinDescontar";
import { textosDeSinDescontar } from "../../../../../../ui/plantillas/stock/sin-descontar/textos-de-sin-descontar";
import {
  ajustarPendienteAccion,
  descontarPendienteAccion,
} from "../../../acciones-de-sin-descontar";

// `/stock/sin-descontar`: «Ventas sin descontar» (DEC-STK-030) de la sucursal elegida en el dispositivo. Se mira con `stock.ver`; descontar o marcar como ajustado exige `stock.ajustar`, que el servidor vuelve a
// comprobar en cada acción.
export default async function PaginaDeSinDescontar() {
  return pantallaDeOperacion({ titulo: "stock.sin_descontar.pantalla" }, async ({ contexto }) => {
    const cargado = await cargarLasVentasSinDescontar(contexto);
    if (!cargado.ok) return <ErrorDelDetalle error={cargado.error} />;
    const textos = textosDeSinDescontar();
    return (
      <>
        <PestanasDeStock
          pestanas={pestanasDeStock("sinDescontar", await puedeEnStock(contexto, "costos.ver"))}
        />
        <PantallaDeSinDescontar
          vista={armarSinDescontar(
            cargado.dato,
            {
              ticket: (numero) => texto({}, "ventas.ticket.numero", { numero: String(numero) }),
              motivo: (codigo) => textos.motivos[codigo] ?? "",
              sinDetalle: texto({}, "stock.sin_descontar.motivo_sin_detalle"),
              conteo: (fecha) =>
                texto({}, "stock.sin_descontar.conteo", { fecha: formatearFecha(fecha) }),
            },
            await puedeLaAccion(contexto, "ventas.ver"),
          )}
          puedeResolver={await puedeEnStock(contexto, "stock.ajustar")}
          acciones={{ descontar: descontarPendienteAccion, ajustar: ajustarPendienteAccion }}
          textos={textos}
        />
      </>
    );
  });
}
