import type { VistaDeSinDescontar } from "./modelo-de-sin-descontar";
import estilos from "./SinDescontar.module.css";
import {
  TarjetaSinDescontar,
  type AccionesDeSinDescontar,
  type TextosDeLaTarjeta,
} from "./TarjetaSinDescontar.cliente";

export type PropsDePantallaDeSinDescontar = Readonly<{
  vista: VistaDeSinDescontar;
  /** Una ayuda: el servidor igual exige `stock.ajustar`. */
  puedeResolver: boolean;
  acciones: AccionesDeSinDescontar;
  textos: TextosDeLaTarjeta & Readonly<{ pantalla: string; vacio: string; hayMas: string }>;
}>;

/** «Ventas sin descontar» (DEC-STK-030): lo pendiente de la sucursal, lo más viejo primero. Los textos llegan resueltos. */
export function PantallaDeSinDescontar({
  vista,
  puedeResolver,
  acciones,
  textos,
}: PropsDePantallaDeSinDescontar) {
  if (vista.tarjetas.length === 0) return <p className={estilos["suave"]}>{textos.vacio}</p>;
  return (
    <div className={estilos["raiz"]}>
      <ul className={estilos["lista"]} aria-label={textos.pantalla}>
        {vista.tarjetas.map((tarjeta) => (
          <TarjetaSinDescontar
            key={tarjeta.id}
            tarjeta={tarjeta}
            puedeResolver={puedeResolver}
            acciones={acciones}
            textos={textos}
          />
        ))}
      </ul>
      {vista.hayMas ? <p className={estilos["suave"]}>{textos.hayMas}</p> : null}
    </div>
  );
}
