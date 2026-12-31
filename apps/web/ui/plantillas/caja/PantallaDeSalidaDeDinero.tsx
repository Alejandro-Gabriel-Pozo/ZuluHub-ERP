import type { MedioDelIngreso } from "./modelo-de-ingreso-de-dinero";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { Aviso } from "../../componentes/Aviso";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import {
  BloqueDeSalidaDeDinero,
  type AccionesDeSalidaDeDinero,
} from "./BloqueDeSalidaDeDinero.cliente";
import { RUTA_DE_LA_CAJA } from "./lista-de-caja";
import type { OpcionDeImputacion } from "./modelo-de-salida-de-dinero";
import estilos from "./PantallaDeCaja.module.css";

/** Una caja con sesión abierta: la única donde se puede sacar plata (el efectivo sale de las líneas de la sesión). */
export type CajaAbiertaParaSalir = Readonly<{
  cajaId: string;
  nombre: string;
  medioDePagoId: string;
}>;

export type PropsDePantallaDeSalidaDeDinero = Readonly<{
  cajas: readonly CajaAbiertaParaSalir[];
  /** Los medios activos con sus cuentas de la sucursal (los lee la página). */
  medios?: readonly MedioDelIngreso[] | undefined;
  categorias: readonly string[];
  /** Las categorías que llevan rubro y sucursal imputada (las lee la página del dominio). */
  categoriasConRubro: readonly string[];
  /** Los rubros activos; `null` si quien mira no puede verlos (el campo no se ofrece). */
  rubros: readonly OpcionDeImputacion[] | null;
  /** Quien mira puede crear rubros: con la lista vacía se le ofrece «Agregar rubro» (lleva a Compras). */
  puedeAdministrarRubros: boolean;
  /** Las sucursales de su alcance entre las que se imputa el gasto. */
  sucursales: readonly OpcionDeImputacion[];
  /** La sucursal de las cajas de esta pantalla (la elegida en el dispositivo). */
  sucursalDeLaCajaId: string;
  acciones: AccionesDeSalidaDeDinero;
}>;

/**
 * La pantalla «Salida de dinero» (maqueta M2 `salida-de-dinero.html`): un bloque por cada caja abierta de la sucursal. Sin caja abierta no se puede (integridad): el aviso «Abrí la caja para
 * cobrar» y «Abrir caja», que lleva a la pantalla «Caja». Sin textos propios: los resuelve cada bloque desde el catálogo.
 */
export function PantallaDeSalidaDeDinero({
  cajas,
  medios,
  categorias,
  categoriasConRubro,
  rubros,
  puedeAdministrarRubros,
  sucursales,
  sucursalDeLaCajaId,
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
          medios={medios}
          categorias={categorias}
          categoriasConRubro={categoriasConRubro}
          rubros={rubros}
          puedeAdministrarRubros={puedeAdministrarRubros}
          sucursales={sucursales}
          sucursalDeLaCajaId={sucursalDeLaCajaId}
          acciones={acciones}
        />
      ))}
    </div>
  );
}
