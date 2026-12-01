import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { Aviso } from "../../componentes/Aviso";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import {
  BloqueDeSalidaDeDinero,
  type AccionesDeSalidaDeDinero,
} from "./BloqueDeSalidaDeDinero.cliente";
import { RUTA_DE_LA_CAJA } from "./lista-de-caja";
import estilos from "./PantallaDeCaja.module.css";

/** Una caja con sesión abierta: la única donde se puede sacar plata (el efectivo sale de las líneas de la sesión). */
export type CajaAbiertaParaSalir = Readonly<{
  cajaId: string;
  nombre: string;
  medioDePagoId: string;
}>;

export type PropsDePantallaDeSalidaDeDinero = Readonly<{
  cajas: readonly CajaAbiertaParaSalir[];
  categorias: readonly string[];
  acciones: AccionesDeSalidaDeDinero;
}>;

/**
 * La pantalla «Salida de dinero» (maqueta M2 `salida-de-dinero.html`): un bloque por cada caja abierta de la sucursal. Sin caja abierta no se puede (integridad): el aviso «Abrí la caja para
 * cobrar» y «Abrir caja», que lleva a la pantalla «Caja». Sin textos propios: los resuelve cada bloque desde el catálogo.
 */
export function PantallaDeSalidaDeDinero({
  cajas,
  categorias,
  acciones,
}: PropsDePantallaDeSalidaDeDinero) {
  if (cajas.length === 0) {
    return (
      <div className={estilos["raiz"]}>
        <Aviso
          tono="aviso"
          accion={
            <EnlaceDeAccion href={RUTA_DE_LA_CAJA}>{texto({}, "caja.sesion.abrir")}</EnlaceDeAccion>
          }
        >
          {texto({}, "ventas.cobro.abri_la_caja")}
        </Aviso>
      </div>
    );
  }
  return (
    <div className={estilos["raiz"]}>
      {cajas.map((caja) => (
        <BloqueDeSalidaDeDinero
          key={caja.cajaId}
          cajaId={caja.cajaId}
          nombreDeLaCaja={caja.nombre}
          medioDePagoId={caja.medioDePagoId}
          categorias={categorias}
          acciones={acciones}
        />
      ))}
    </div>
  );
}
