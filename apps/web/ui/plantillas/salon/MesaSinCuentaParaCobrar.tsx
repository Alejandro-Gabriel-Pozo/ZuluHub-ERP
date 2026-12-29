import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { Aviso } from "../../componentes/Aviso";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { Pila } from "../../primitivas/Pila";
import { Texto } from "../../primitivas/Texto";
import { RUTA_DE_TICKETS_DEL_DIA } from "../venta/rutas-de-venta";
import { RUTA_DEL_SALON } from "./rutas-del-salon";

/**
 * La página de cobro de una mesa que ya no tiene una cuenta para cobrar (DEC-VEN-169): puede ser que se acabe de cobrar, así que dice dónde buscar el ticket antes de cobrar de nuevo. Sin permiso para
 * ver ventas, a quién pedírselo (DEC-PAN-138).
 */
export function MesaSinCuentaParaCobrar({
  permisoQueFalta,
}: Readonly<{ permisoQueFalta: string | null }>) {
  return (
    <Aviso tono="aviso">
      <Pila separacion={3}>
        <Texto>
          {permisoQueFalta === null
            ? texto({}, "ventas.cobro.mesa_sin_cuenta")
            : texto({}, "ventas.cobro.mesa_sin_cuenta_sin_permiso", { permiso: permisoQueFalta })}
        </Texto>
        <Pila direccion="fila" separacion={3} envolver>
          {permisoQueFalta === null ? (
            <EnlaceDeAccion href={RUTA_DE_TICKETS_DEL_DIA}>
              {texto({}, "ventas.tickets.titulo")}
            </EnlaceDeAccion>
          ) : null}
          <EnlaceDeAccion href={RUTA_DEL_SALON} variante="secundaria">
            {texto({}, "ventas.ticket.volver")}
          </EnlaceDeAccion>
        </Pila>
      </Pila>
    </Aviso>
  );
}
