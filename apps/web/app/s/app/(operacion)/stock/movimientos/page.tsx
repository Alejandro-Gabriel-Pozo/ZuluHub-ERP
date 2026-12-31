import { avisoDeStockAOcultos } from "../../../../../../ui/plantillas/cobrar/textos-de-cobrar";
import { texto } from "../../../../../../../../src/capacidades/vocabulario/vocabulario";
import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import { cargarLosMovimientos } from "../../../../../../servidor/existencias-y-libro-de-stock";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import { puedeEnStock } from "../../../../../../servidor/ofertas-de-stock";
import { RUTAS_DE_MOVIMIENTOS } from "../../../../../../ui/plantillas/stock/movimientos/modelo-de-formularios";
import { leerLaLectura } from "../../../../../../ui/plantillas/stock/lectura/modelo-de-lectura";
import { armarLosMovimientos } from "../../../../../../ui/plantillas/stock/movimientos/modelo-de-movimientos";
import { PantallaDeMovimientos } from "../../../../../../ui/plantillas/stock/movimientos/PantallaDeMovimientos";
import { pestanasDeStock } from "../../../../../../ui/plantillas/stock/pestanas-de-stock";
import { PestanasDeStock } from "../../../../../../ui/plantillas/stock/PestanasDeStock";
import { FormularioDeExportarMovimientos } from "../../../../../../ui/plantillas/stock/movimientos/FormularioDeExportarMovimientos.cliente";

type PropsDePagina = Readonly<{
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}>;

// `/stock/movimientos`: el libro del depósito elegido de la sucursal elegida en el dispositivo (maqueta `stock.html`, 09/11/2026): «Anular» solo en lo anulable (decide el servidor). El depósito y la página viajan
// en la dirección; la sucursal la fija el servidor, nunca la dirección.
export default async function PaginaDeMovimientos({ searchParams }: PropsDePagina) {
  const params = await searchParams;
  return pantallaDeOperacion({ titulo: "stock.pantalla.movimientos" }, async ({ contexto }) => {
    const cargado = await cargarLosMovimientos(contexto, leerLaLectura(params));
    if (!cargado.ok) return <ErrorDelDetalle error={cargado.error} />;
    return (
      <>
        <PestanasDeStock
          pestanas={pestanasDeStock("movimientos", await puedeEnStock(contexto, "costos.ver"))}
        />
        {(await puedeEnStock(contexto, "stock.exportar")) ? (
          <FormularioDeExportarMovimientos
            textos={{
              desde: texto({}, "fiscal.pantalla.listado_rotulo_desde"),
              hasta: texto({}, "fiscal.pantalla.listado_rotulo_hasta"),
              exportar: texto({}, "compras.exportacion.exportar"),
            }}
          />
        ) : null}
        <PantallaDeMovimientos
          vista={armarLosMovimientos(cargado.dato, (clave) => texto({}, clave))}
          textos={{
            depositos: texto({}, "stock.pantalla.depositos"),
            anulado: texto({}, "stock.estado.anulado"),
            siguiente: texto({}, "fiscal.pantalla.config_cert_siguiente"),
            anular: texto({}, "stock.accion.anular"),
          }}
          puedeAnular={await puedeEnStock(contexto, "stock.anular")}
          hrefDeAnular={(id) =>
            `${RUTAS_DE_MOVIMIENTOS.anular(id)}?${new URLSearchParams({ deposito: cargado.dato.depositoId ?? "" }).toString()}`
          }
          aviso={
            params["cambiaron"] === "1"
              ? texto({}, "error.fiscal_version_desactualizada")
              : cargado.dato.ocultos.length === 0
                ? null
                : avisoDeStockAOcultos(cargado.dato.ocultos)
          }
        />
      </>
    );
  });
}
