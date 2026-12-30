import { formatearFecha, formatearImporte } from "../../../patrones/formato-fiscal";
import estilos from "../Compras.module.css";
import { HojaDeAnularEnLaCuenta } from "./HojaDeAnularEnLaCuenta.cliente";
import { HojaDeAplicarAnticipo } from "./HojaDeAplicarAnticipo.cliente";
import { anticiposParaAplicar, type AsientoDeAnticipo } from "./modelo-de-anticipos";
import type { PedidoDeLasFacturas } from "./PreguntasDelPedido.cliente";
import type { PermisosDeLaCuenta } from "./SeccionDeCuenta";
import type { ResultadoDeCuenta } from "./resultado-de-cuenta";
import type { TextosDeCuenta } from "./textos-de-cuenta";

type Accion = (previo: ResultadoDeCuenta, datos: FormData) => Promise<ResultadoDeCuenta>;

export type PropsDeSeccionDeAnticiposDelComprobante = Readonly<{
  permisos: PermisosDeLaCuenta;
  /** Lo que falta pagar del comprobante, texto decimal canónico (`"0.00"` si nada). */
  pendiente: string;
  aplicaciones: readonly Readonly<{ pagoId: string; fechaDePago: string; aplicado: string }>[];
  /** Los asientos abiertos de los anticipos del proveedor (uno por el anticipo y uno por cada retención abierta). */
  anticipos: readonly AsientoDeAnticipo[];
  /** El pedido activo de este comprobante, si tiene. */
  pedidos: readonly PedidoDeLasFacturas[];
  acciones: Readonly<{
    /** «Aplicar anticipo» con el comprobante y la clave ya ligados. */
    aplicar: Accion;
    /** «Deshacer aplicación» de un pago con el pago, el comprobante y la clave ya ligados. */
    deshacer: (pagoId: string) => Accion;
  }>;
  textos: TextosDeCuenta;
}>;

/**
 * Lo de los anticipos en el detalle de una factura o un gasto (Compras CP-2c-2; maqueta `pago-a-cuenta-y-retenciones.html`, vista «factura»): «Aplicar anticipo» (si la persona puede pagar y hay un anticipo con algo para aplicar y algo
 * pendiente en el comprobante) y la lista «Aplicada» con cada aplicación y su «Deshacer aplicación» (si puede anular pagos). Sin permiso o sin nada que mostrar no se dibuja nada (todo nace cerrado). Es una página de servidor: las hojas que
 * escriben son componentes de cliente. Mostrar no es autorizar: el servidor vuelve a verificar permiso, alcance y topes en cada acción.
 */
export function SeccionDeAnticiposDelComprobante({
  permisos,
  pendiente,
  aplicaciones,
  anticipos,
  pedidos,
  acciones,
  textos,
}: PropsDeSeccionDeAnticiposDelComprobante) {
  const ofrecidos = permisos.pagar && pendiente !== "0.00" ? anticiposParaAplicar(anticipos) : [];
  if (ofrecidos.length === 0 && aplicaciones.length === 0) return null;
  return (
    <section className={estilos["tarjeta"]}>
      {ofrecidos.length === 0 ? null : (
        <HojaDeAplicarAnticipo
          accion={acciones.aplicar}
          elegir="ANTICIPO"
          opciones={ofrecidos.map((a) => ({
            valor: a.pagoId,
            etiqueta: `${a.fecha} · ${a.pendienteConFormato}`,
            disponible: a.pendiente,
          }))}
          tope={pendiente}
          pedidos={pedidos}
          textos={textos}
        />
      )}
      {aplicaciones.length === 0 ? null : (
        <>
          <h3 className={estilos["seccion"]}>{textos.aplicada}</h3>
          {aplicaciones.map((a) => (
            <div key={a.pagoId} className={estilos["linea"]}>
              <span className={estilos["detalle"]}>{formatearFecha(a.fechaDePago)}</span>
              <span className={estilos["importe"]}>{formatearImporte(a.aplicado)}</span>
              {permisos.anularPago ? (
                <HojaDeAnularEnLaCuenta
                  accion={acciones.deshacer(a.pagoId)}
                  conAviso={false}
                  verbo={textos.deshacerAplicacion}
                  textos={textos}
                />
              ) : null}
            </div>
          ))}
        </>
      )}
    </section>
  );
}
