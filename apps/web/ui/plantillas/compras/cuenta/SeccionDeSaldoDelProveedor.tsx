import { formatearImporte } from "../../../patrones/formato-fiscal";
import estilos from "../Compras.module.css";
import { HojaDeAjustarSaldo } from "./HojaDeAjustarSaldo.cliente";
import { HojaDeAnularEnLaCuenta } from "./HojaDeAnularEnLaCuenta.cliente";
import { HojaDeRecuperarSaldo } from "./HojaDeRecuperarSaldo.cliente";
import {
  armarElDesglose,
  armarLasFacturasAPagar,
  armarLosMovimientos,
  type FacturaAPagarDeLaCuenta,
  type MovimientoDeLaCuenta,
} from "./modelo-de-saldos";
import type { CreditoParaElegir } from "./modelo-de-reintegro";
import type { ResultadoDeCuenta } from "./resultado-de-cuenta";
import type { TextosDeSaldos } from "./textos-de-saldos";

type Accion = (previo: ResultadoDeCuenta, datos: FormData) => Promise<ResultadoDeCuenta>;

type CuentaParaLaSeccion = Readonly<{
  debemos: string;
  aFavor: string;
  saldo: string;
  facturas: readonly FacturaAPagarDeLaCuenta[];
  movimientos: readonly MovimientoDeLaCuenta[];
  sucursales: readonly Readonly<{ sucursalId: string | null; saldo: string }>[];
  /** Los saldos a favor que el servidor ofrece para reintegrar (del más antiguo al más nuevo). */
  creditosReintegrables: readonly CreditoParaElegir[];
  /** El día de hoy en Argentina (`AAAA-MM-DD`). */
  alDia: string;
}>;

export type PropsDeLasSeccionesDeSaldo = Readonly<{
  cuenta: CuentaParaLaSeccion;
  textos: TextosDeSaldos;
}>;

/**
 * La parte de arriba de la cuenta del proveedor (Compras CP-5b; maqueta `cuenta-corriente-proveedores.html`): las tres cifras («Debemos», «Saldo a favor», «Saldo»), «Ajustar saldo» (solo si la persona puede ajustar), «Recuperar saldo a favor»
 * (CP-4a: solo con permiso de pagar y con algún saldo a favor que se pueda reintegrar; sin saldo, no hay botón) y «Facturas a
 * pagar» con la marca «vencida» (que se MARCA y no bloquea nada). Mostrar no es autorizar: el servidor decide permiso y alcance en cada acción; con alcance menor que todas las sucursales la página ni dibuja esta parte.
 */
export function SeccionDeSaldoDelProveedor({
  cuenta,
  textos,
  ajustar,
  recuperar,
}: PropsDeLasSeccionesDeSaldo &
  Readonly<{
    /** Con permiso de pagar: la acción de recuperar un saldo a favor ya ligada al proveedor, a la clave del intento y a la ruta. `null`: sin permiso, no hay botón. */
    recuperar: Accion | null;
    /** Con permiso de ajustar: la acción ya ligada al proveedor, a la clave del intento y a la ruta, y las sucursales para repartir. `null`: sin permiso, no hay botón. */
    ajustar: Readonly<{
      accion: Accion;
      sucursales: readonly Readonly<{ id: string; nombre: string }>[];
    }> | null;
  }>) {
  const facturas = armarLasFacturasAPagar(cuenta.facturas);
  return (
    <>
      <section className={estilos["tarjeta"]}>
        <div className={estilos["renglon"]}>
          <p className={estilos["total"]}>
            <span>{textos.debemos}</span>
            <span>{formatearImporte(cuenta.debemos)}</span>
          </p>
          <p className={estilos["total"]}>
            <span>{textos.saldoAFavor}</span>
            <span>{formatearImporte(cuenta.aFavor)}</span>
          </p>
          <p className={estilos["total"]}>
            <span>{textos.saldo}</span>
            <span>{formatearImporte(cuenta.saldo)}</span>
          </p>
        </div>
        {ajustar === null ? null : (
          <HojaDeAjustarSaldo
            accion={ajustar.accion}
            sucursales={ajustar.sucursales}
            textos={textos}
          />
        )}
        {recuperar === null || cuenta.creditosReintegrables.length === 0 ? null : (
          <HojaDeRecuperarSaldo
            accion={recuperar}
            creditos={cuenta.creditosReintegrables}
            hoy={cuenta.alDia}
            textos={textos}
          />
        )}
      </section>
      <section className={estilos["tarjeta"]}>
        <h3 className={estilos["seccion"]}>{textos.facturasAPagar}</h3>
        {facturas.length === 0 ? (
          <p className={estilos["suave"]}>{textos.sinResultados}</p>
        ) : (
          facturas.map((f) => (
            <div key={f.comprobanteId} className={estilos["linea"]}>
              <span className={estilos["titulo"]}>{f.nombre}</span>
              <span className={estilos["importe"]}>{f.pendiente}</span>
              <span className={estilos["detalle"]}>
                {f.vence === null ? "" : `${textos.vence} ${f.vence}`}
                {f.vencida ? ` · ${textos.vencida}` : ""}
                {` · ${textos.importe} ${f.total} · ${textos.pendiente} ${f.pendiente}`}
              </span>
            </div>
          ))
        )}
      </section>
    </>
  );
}

/**
 * La parte de abajo de la cuenta del proveedor: el estado de cuenta (por movimiento, la fecha del comprobante, quién lo cargó y cuándo se registró en hora de Argentina, el importe y el saldo corrido) y el desglose por sucursal, que suma
 * exactamente el saldo. Cada ajuste vigente ofrece «Anular» si la persona puede ajustar, y cada reintegro vigente si puede anular pagos (CP-4a): el original queda visible, tachado y con «Anulado» (solo él), y el registro nuevo dice
 * «Anulación», qué anula y el motivo, sin esa marca.
 */
export function SeccionDeEstadoDeCuenta({
  cuenta,
  textos,
  nombresDeSucursales,
  anularAjuste,
  anularReintegro,
}: PropsDeLasSeccionesDeSaldo &
  Readonly<{
    nombresDeSucursales: ReadonlyMap<string, string>;
    /** Con permiso de anular pagos: la acción de anular un reintegro ya ligada a la clave del intento y a la ruta. `null`: sin permiso, no hay botón. */
    anularReintegro: ((reintegroId: string) => Accion) | null;
    /** Con permiso de ajustar: la acción de anular un ajuste ya ligada a la clave del intento y a la ruta. `null`: sin permiso, no hay botón. */
    anularAjuste: ((ajusteId: string) => Accion) | null;
  }>) {
  const movimientos = armarLosMovimientos(cuenta.movimientos, cuenta.facturas, textos);
  const desglose = armarElDesglose(cuenta.sucursales, nombresDeSucursales, textos);
  return (
    <>
      <section className={estilos["tarjeta"]}>
        <h3 className={estilos["seccion"]}>{textos.estadoDeCuenta}</h3>
        {movimientos.length === 0 ? (
          <p className={estilos["suave"]}>{textos.sinResultados}</p>
        ) : (
          movimientos.map((m) => (
            <div key={m.asientoId} className={estilos["linea"]}>
              <span className={estilos["titulo"]}>
                {m.fecha} ·{" "}
                <span className={m.anulado ? estilos["tachado"] : undefined}>{m.descripcion}</span>
                {m.anulado ? ` · ${textos.anulado}` : ""}
              </span>
              <span className={estilos["importe"]}>
                {m.importe} · {textos.saldo} {m.saldo}
              </span>
              {m.motivo === null ? null : <span className={estilos["detalle"]}>{m.motivo}</span>}
              <span className={estilos["detalle"]}>
                {[m.quien, m.registrado].filter((x) => x !== null).join(" · ")}
              </span>
              {anularAjuste !== null && m.anulable ? (
                <HojaDeAnularEnLaCuenta
                  accion={anularAjuste(m.asientoId)}
                  conAviso={false}
                  textos={textos}
                />
              ) : null}
              {anularReintegro !== null && m.reintegroId !== null ? (
                <HojaDeAnularEnLaCuenta
                  accion={anularReintegro(m.reintegroId)}
                  conAviso={false}
                  textos={textos}
                />
              ) : null}
            </div>
          ))
        )}
      </section>
      <section className={estilos["tarjeta"]}>
        <h3 className={estilos["seccion"]}>{textos.sucursal}</h3>
        {desglose.filas.map((f) => (
          <p key={f.clave} className={estilos["total"]}>
            <span>{f.nombre}</span>
            <span>{f.saldo}</span>
          </p>
        ))}
        <p className={estilos["total"]}>
          <span>{textos.saldo}</span>
          <span>{desglose.total}</span>
        </p>
      </section>
    </>
  );
}
