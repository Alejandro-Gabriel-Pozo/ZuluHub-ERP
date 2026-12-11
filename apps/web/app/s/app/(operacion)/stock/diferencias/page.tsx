import { texto } from "../../../../../../../../src/capacidades/vocabulario/vocabulario";
import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import { cargarLasDiferencias } from "../../../../../../servidor/diferencias-observadas";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import {
  armarLasDiferencias,
  leerLasDiferencias,
} from "../../../../../../ui/plantillas/stock/diferencias/modelo-de-diferencias";
import { PantallaDeDiferencias } from "../../../../../../ui/plantillas/stock/diferencias/PantallaDeDiferencias";
import { pestanasDeStock } from "../../../../../../ui/plantillas/stock/pestanas-de-stock";
import { PestanasDeStock } from "../../../../../../ui/plantillas/stock/PestanasDeStock";

type PropsDePagina = Readonly<{
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}>;

// `/stock/diferencias`: lo que faltó o sobró entre conteos, por depósito e ingrediente de la sucursal elegida en el dispositivo (PR-STK-OBS, DEC-STK-022). Solo lectura y solo con `costos.ver`: sin el
// permiso, el servidor devuelve el genérico. El depósito y el período viajan en la dirección; la sucursal la fija el servidor. Cantidades e importes llegan como texto decimal y la pantalla no calcula.
export default async function PaginaDeDiferencias({ searchParams }: PropsDePagina) {
  const params = await searchParams;
  return pantallaDeOperacion({ titulo: "stock.observada.pantalla" }, async ({ contexto }) => {
    const cargado = await cargarLasDiferencias(contexto, leerLasDiferencias(params));
    if (!cargado.ok) return <ErrorDelDetalle error={cargado.error} />;
    return (
      <>
        <PestanasDeStock pestanas={pestanasDeStock("diferencias", true)} />
        <PantallaDeDiferencias
          vista={armarLasDiferencias(cargado.dato, (clave, valores) => texto({}, clave, valores))}
          textos={{
            depositos: texto({}, "stock.pantalla.depositos"),
            desde: texto({}, "fiscal.pantalla.listado_rotulo_desde"),
            hasta: texto({}, "fiscal.pantalla.listado_rotulo_hasta"),
            aplicar: texto({}, "fiscal.pantalla.listado_aplicar"),
            aviso: texto({}, "stock.observada.aviso"),
            limite: texto({}, "stock.observada.limite"),
            articulos: texto({}, "stock.accion.articulo"),
            faltanConteos: texto({}, "stock.observada.faltan_conteos"),
            porcentaje: texto({}, "stock.observada.porcentaje"),
            sinConsumo: texto({}, "stock.observada.sin_consumo"),
            valor: texto({}, "stock.carga.valor"),
            sinCosto: texto({}, "stock.accion.sin_costo"),
            estable: texto({}, "stock.observada.estable"),
          }}
        />
      </>
    );
  });
}
