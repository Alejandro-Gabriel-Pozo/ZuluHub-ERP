import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { AltaDeCajaFuerte } from "./AltaDeCajaFuerte.cliente";
import { RUTA_DE_LA_CAJA } from "./lista-de-caja";
import type { AccionesDeCajaFuerte, CajaAbiertaParaTraspasar } from "./modelo-de-caja-fuerte";
import estilos from "./PantallaDeCaja.module.css";
import { TarjetaDeCajaFuerte, type CajaFuerteEnPantalla } from "./TarjetaDeCajaFuerte.cliente";

export type PropsDePantallaDeCajaFuerte = Readonly<{
  fuertes: readonly CajaFuerteEnPantalla[];
  cajas: readonly CajaAbiertaParaTraspasar[];
  acciones: AccionesDeCajaFuerte;
}>;

/** La pantalla «Caja fuerte» (maqueta de la caja fuerte, PR0): las de la sucursal elegida y «Nueva caja fuerte». Sin caja abierta se ofrece «Abrir caja». */
export function PantallaDeCajaFuerte({ fuertes, cajas, acciones }: PropsDePantallaDeCajaFuerte) {
  return (
    <div className={estilos["raiz"]}>
      {cajas.length === 0 && fuertes.some((f) => f.arrancada) ? (
        <EnlaceDeAccion href={RUTA_DE_LA_CAJA}>{texto({}, "caja.sesion.abrir")}</EnlaceDeAccion>
      ) : null}
      {fuertes.map((fuerte) => (
        <TarjetaDeCajaFuerte key={fuerte.id} fuerte={fuerte} cajas={cajas} acciones={acciones} />
      ))}
      <AltaDeCajaFuerte crear={acciones.crear} />
    </div>
  );
}
