import type { ReactNode } from "react";
import { formatearImporte } from "../../../patrones/formato-fiscal";
import estilos from "../Compras.module.css";
import { HojaDeAnularEnLaCuenta } from "./HojaDeAnularEnLaCuenta.cliente";
import { HojaDeAplicarAnticipo } from "./HojaDeAplicarAnticipo.cliente";
import { anticiposParaAplicar, type AsientoDeAnticipo } from "./modelo-de-anticipos";
import { armarLosPagos, type PagoParaLaPantalla } from "./modelo-de-pagos";
import { PanelDeCuenta, type FacturaAbiertaParaElegir } from "./PanelDeCuenta.cliente";
import type { PedidoDeLasFacturas } from "./PreguntasDelPedido.cliente";
import type { ResultadoDeCuenta } from "./resultado-de-cuenta";
import type { TextosDeCuenta } from "./textos-de-cuenta";

type Accion = (previo: ResultadoDeCuenta, datos: FormData) => Promise<ResultadoDeCuenta>;

export type PermisosDeLaCuenta = Readonly<{
  /** `comprobantes_de_proveedor.pagar`: pagar a cuenta y registrar un anticipo. */
  pagar: boolean;
  /** `comprobantes_de_proveedor.anular_pago`: anular un pago y una retención. */
  anularPago: boolean;
}>;

export type PropsDeSeccionDeCuenta = Readonly<{
  permisos: PermisosDeLaCuenta;
  pagos: readonly PagoParaLaPantalla[];
  /** Los asientos abiertos de los anticipos del proveedor (uno por el anticipo y uno por cada retención abierta). */
  anticipos: readonly AsientoDeAnticipo[];
  facturas: readonly FacturaAbiertaParaElegir[];
  /** Los pedidos activos en los que hay facturas abiertas: «Pagar a cuenta» pregunta por ellos. Obligatorio, para que no se pierda en el camino. */
  pedidos: readonly PedidoDeLasFacturas[];
  sucursales: readonly Readonly<{ id: string; nombre: string }>[];
  cajas: readonly Readonly<{ cajaId: string; nombre: string }>[];
  /** `false` sin el módulo Caja: no se ofrece «Efectivo». */
  admiteEfectivo: boolean;
  hoy: string;
  /** Las acciones ya ligadas al proveedor, a la clave de cada intento y a la ruta de la ficha (`.bind` en la página). */
  acciones: Readonly<{
    pagar: Accion;
    anticipar: Accion;
    anularPago: (pagoId: string) => Accion;
    anularRetencion: (retencionId: string) => Accion;
    /** «Aplicar anticipo» de un anticipo con el pago y la clave ya ligados; la factura y el importe los elige la persona. */
    aplicarDesdeElAnticipo: (pagoId: string) => Accion;
  }>;
  textos: TextosDeCuenta;
  /** «Recuperar saldo a favor» (CP-4a), junto a los otros botones de pago: lo arma la página solo con permiso de pagar y con algún saldo a favor que se pueda reintegrar; `null`, no hay botón. */
  recuperar: ReactNode;
}>;

/**
 * La sección «Pagos» de la ficha del proveedor (Compras CP-2c-1; maqueta `pago-a-cuenta-y-retenciones.html`): arriba «Pagar a cuenta» y «Registrar anticipo» (si la persona puede pagar) y debajo los pagos del proveedor con sus
 * medios y retenciones, cada uno con su «Anular» (si puede anular pagos). Sin ningún permiso no se dibuja nada (todo nace cerrado). Es una página de servidor: los botones que escriben son componentes de cliente. Mostrar no es
 * autorizar: el servidor vuelve a verificar permiso, alcance y estado en cada acción.
 */
export function SeccionDeCuenta({
  permisos,
  pagos,
  anticipos,
  facturas,
  pedidos,
  sucursales,
  cajas,
  admiteEfectivo,
  hoy,
  acciones,
  textos,
  recuperar,
}: PropsDeSeccionDeCuenta) {
  if (!permisos.pagar && !permisos.anularPago) return null;
  const armados = armarLosPagos(pagos, textos);
  const sinAplicar = permisos.pagar ? anticiposParaAplicar(anticipos) : [];
  const panel = { hoy, cajas, admiteEfectivo, facturas, pedidos, sucursales, textos };
  return (
    <section className={estilos["tarjeta"]}>
      <h3 className={estilos["seccion"]}>{textos.pagos}</h3>
      {permisos.pagar ? (
        <div className={estilos["renglon"]}>
          <PanelDeCuenta tipo="PAGO" accion={acciones.pagar} {...panel} />
          <PanelDeCuenta tipo="ANTICIPO" accion={acciones.anticipar} {...panel} />
          {recuperar}
        </div>
      ) : null}
      {sinAplicar.length === 0 ? null : (
        <>
          <h3 className={estilos["seccion"]}>{textos.anticiposSinFactura}</h3>
          {sinAplicar.map((a) => (
            <div key={a.pagoId} className={estilos["linea"]}>
              <span className={estilos["detalle"]}>{a.fecha}</span>
              <span className={estilos["importe"]}>{a.pendienteConFormato}</span>
              {facturas.length === 0 ? null : (
                <HojaDeAplicarAnticipo
                  accion={acciones.aplicarDesdeElAnticipo(a.pagoId)}
                  elegir="FACTURA"
                  opciones={facturas.map((f) => ({
                    valor: f.comprobanteId,
                    etiqueta: `${f.nombre} · ${formatearImporte(f.pendiente)}`,
                    disponible: f.pendiente,
                  }))}
                  tope={a.pendiente}
                  pedidos={pedidos}
                  textos={textos}
                />
              )}
            </div>
          ))}
        </>
      )}
      {armados.map((p) => (
        <div key={p.pagoId} className={estilos["linea"]}>
          <span className={estilos["titulo"]}>{p.titulo}</span>
          <span className={estilos["importe"]}>{p.importe}</span>
          <span className={estilos["detalle"]}>
            {p.fecha}
            {p.anulado ? ` · ${textos.anulado}` : ""}
          </span>
          {p.medios.map((m) => (
            <span key={m.clave} className={estilos["detalle"]}>
              {m.texto}
            </span>
          ))}
          {p.retenciones.map((r) => (
            <span key={r.retencionId} className={estilos["detalle"]}>
              {textos.retenciones}: {r.nombre} · {r.importe}
              {r.anulada ? ` · ${textos.anulado}` : ""}
              {permisos.anularPago && r.anulable ? (
                <HojaDeAnularEnLaCuenta
                  accion={acciones.anularRetencion(r.retencionId)}
                  conAviso
                  textos={textos}
                />
              ) : null}
            </span>
          ))}
          {/* Montada aunque ya no se ofrezca: un rechazo (otro anuló, se perdió el permiso) se sigue viendo. */}
          <HojaDeAnularEnLaCuenta
            accion={acciones.anularPago(p.pagoId)}
            sinAbrir={!(permisos.anularPago && p.anulable)}
            conAviso={p.conRetencionesVigentes}
            textos={textos}
          />
        </div>
      ))}
    </section>
  );
}
