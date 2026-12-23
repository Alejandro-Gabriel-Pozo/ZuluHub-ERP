import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { Aviso } from "../../componentes/Aviso";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import {
  BloqueDeIngresoDeDinero,
  type AccionesDeIngresoDeDinero,
} from "./BloqueDeIngresoDeDinero.cliente";
import { RUTA_DE_LA_CAJA } from "./lista-de-caja";
import type { IngresoListado, MedioDelIngreso } from "./modelo-de-ingreso-de-dinero";
import estilos from "./PantallaDeCaja.module.css";

/**
 * La pantalla «Ingreso de dinero»: un bloque por cada caja abierta de la sucursal. Sin caja abierta no se puede: el aviso «Abrí la caja para cobrar» y «Abrir caja», como en «Salida de dinero».
 * Sin textos propios: los resuelve cada bloque desde el catálogo.
 */
export function PantallaDeIngresoDeDinero({
  cajas,
  medios,
  acciones,
}: Readonly<{
  cajas: readonly Readonly<{
    cajaId: string;
    nombre: string;
    ingresos: readonly IngresoListado[];
  }>[];
  medios: readonly MedioDelIngreso[];
  acciones: AccionesDeIngresoDeDinero;
}>) {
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
        <BloqueDeIngresoDeDinero
          key={caja.cajaId}
          cajaId={caja.cajaId}
          nombreDeLaCaja={caja.nombre}
          ingresos={caja.ingresos}
          medios={medios}
          acciones={acciones}
        />
      ))}
    </div>
  );
}
