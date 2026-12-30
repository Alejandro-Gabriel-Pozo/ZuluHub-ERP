import type { ReactNode } from "react";
import { EnlaceDeAccion } from "../../../componentes/EnlaceDeAccion";
import { Aviso } from "../../../componentes/Aviso";
import { Insignia } from "../../../componentes/Insignia";
import type { TextosDeNuevaCompra } from "../nueva/textos-de-nueva-compra";
import { RUTA_DE_GASTOS, rutaDeAjustarLaImputacion, rutaDelGasto } from "../rutas-de-compras";
import { AnularGasto, type PropsDeAnularGasto } from "./AnularGasto.cliente";
import { SalidasDelGasto, type PropsDeSalidasDelGasto } from "./SalidasDelGasto.cliente";
import {
  armarLaFichaDelGasto,
  type FichaDeGastoParaLaPantalla,
  type SucursalConNombre,
} from "./modelo-de-gastos";
import type { TextosDeGastos } from "./textos-de-gastos";
import { formatearFecha } from "../../../patrones/formato-fiscal";
import estilos from "../Compras.module.css";

export type PropsDePantallaDeFichaDeGasto = Readonly<{
  ficha: FichaDeGastoParaLaPantalla;
  textos: TextosDeGastos;
  /** Los textos de la factura (IVA, neto de la línea, total según la factura): los mismos de «Nueva compra». */
  deLaFactura: TextosDeNuevaCompra;
  /** Las sucursales que la persona puede ver, con su nombre (para rotular la imputación). */
  sucursales: readonly SucursalConNombre[];
  /** El gasto parecido que avisó el servidor al guardar este (mismo proveedor, mismo total, 7 días o menos): el aviso y un enlace al primero; no bloquea nada. */
  repetidoDe?: string | null;
  /**
   * Lo que la persona puede hacer con el gasto (GS-3): ajustar su imputación (`gastos.ajustar_imputacion`) y anularlo (`gastos.anular`). Solo ayuda para ofrecer o esconder la acción: el servidor vuelve a pedir el permiso
   * y el alcance. Un gasto anulado no ofrece ninguna.
   */
  acciones?: Readonly<{ puedeAjustar: boolean; puedeAnular: boolean }>;
  /** `anularGastoAccion` con el gasto ya ligado (`.bind`). */
  accionDeAnular?: PropsDeAnularGasto["accion"];
  /**
   * Las salidas de Caja de «Esa salida ya tiene factura» (GS-MARCA): las candidatas a marcarse contra este gasto y las marcas vigentes, con cada acción ya ligada por la página (el gasto, la salida o la marca y la clave
   * del envío); una acción en `null` no se ofrece (sin el permiso). Sin esto, la ficha no muestra nada de eso.
   */
  salidas?: Readonly<{
    candidatas: readonly Readonly<{
      salidaId: string;
      fechaNegocio: string;
      motivo: string;
      accion: PropsDeSalidasDelGasto["candidatas"][number]["accion"];
    }>[];
    marcadas: readonly Readonly<{
      marcaId: string;
      salida: Readonly<{ fechaNegocio: string; motivo: string }> | null;
      motivoDeLaMarca: string;
      registradoPor: string | null;
      registradoEn: string;
      accion: PropsDeSalidasDelGasto["marcadas"][number]["accion"];
    }>[];
  }>;
  /** Lo de los anticipos (Compras CP-2c-2: «Aplicar anticipo» y lo aplicado): lo arma la página solo si la persona puede ver o hacer algo; sin ello, la ficha queda como estaba. */
  anticipos?: ReactNode;
}>;

/**
 * La ficha de un gasto (Compras GS-2): el proveedor, la factura, el estado, el período, los renglones por rubro y la imputación por sucursal (porcentaje y, con `costos.ver`, el importe que carga cada una); sin
 * `costos.ver` ningún importe. GS-3 suma «Ajustar imputación» y «Anular» (con el permiso de cada una; un gasto anulado no ofrece ninguna) y el historial de imputación (la original y cada ajuste con quién, cuándo y por qué). Lo que muestra lo entrega el servidor (el reparto es el mismo del cargo del libro): la pantalla no suma ni redondea. El `h1` lo pone el armazón.
 */
export function PantallaDeFichaDeGasto({
  ficha,
  textos,
  deLaFactura,
  sucursales,
  repetidoDe = null,
  acciones = { puedeAjustar: false, puedeAnular: false },
  accionDeAnular,
  salidas,
  anticipos,
}: PropsDePantallaDeFichaDeGasto) {
  const f = armarLaFichaDelGasto(ficha, sucursales, textos, deLaFactura);
  return (
    <div className={estilos["cuerpo"]}>
      <EnlaceDeAccion href={RUTA_DE_GASTOS} variante="secundaria">
        {textos.titulo}
      </EnlaceDeAccion>
      {repetidoDe === null ? null : (
        <Aviso tono="aviso">
          <a href={rutaDelGasto(repetidoDe)}>{textos.avisoRepetido}</a>
        </Aviso>
      )}
      <Insignia tono={ficha.estado === "ANULADO" ? "peligro" : "neutro"}>{f.estado}</Insignia>
      <p className={estilos["titulo"]}>{f.titulo}</p>
      <p className={estilos["suave"]}>
        {[f.proveedor, ...f.fechas, `${textos.periodo}: ${f.periodo}`].join(" · ")}
      </p>
      {f.anotaciones.map((a) => (
        <p key={a} className={estilos["suave"]}>
          {a}
        </p>
      ))}
      {f.totalSegunFactura === null ? null : (
        <p className={estilos["renglon"]}>
          <span className={estilos["suave"]}>{deLaFactura.totalSegunLaFactura}</span>
          <span>{f.totalSegunFactura}</span>
        </p>
      )}
      <ul className={estilos["lista"]} aria-label={textos.rubro}>
        {f.renglones.map((r) => (
          <li key={r.id} className={estilos["tarjeta"]}>
            <span className={estilos["titulo"]}>{r.rubro}</span>
            {r.detalle === "" ? null : <span className={estilos["suave"]}>{r.detalle}</span>}
          </li>
        ))}
      </ul>
      <ul className={estilos["lista"]} aria-label={textos.porcentaje}>
        {f.imputaciones.map((i) => (
          <li key={i.id} className={estilos["linea"]}>
            {i.sucursal} · {i.detalle}
          </li>
        ))}
      </ul>
      {f.motivoDeAnulacion === null ? null : (
        <p className={estilos["renglon"]}>
          <span className={estilos["suave"]}>{textos.motivo}</span>
          <span>{f.motivoDeAnulacion}</span>
        </p>
      )}
      {salidas === undefined ? null : (
        <SalidasDelGasto
          candidatas={salidas.candidatas.map((c) => ({
            salidaId: c.salidaId,
            descripcion: `${formatearFecha(c.fechaNegocio)} · ${c.motivo}`,
            accion: c.accion,
          }))}
          marcadas={salidas.marcadas.map((m) => ({
            marcaId: m.marcaId,
            descripcion: [
              ...(m.salida === null
                ? []
                : [formatearFecha(m.salida.fechaNegocio), m.salida.motivo]),
              m.motivoDeLaMarca,
              ...(m.registradoPor === null ? [] : [m.registradoPor]),
              formatearFecha(m.registradoEn.slice(0, 10)),
            ].join(" · "),
            accion: m.accion,
          }))}
          textos={textos}
        />
      )}
      {ficha.estado === "ANULADO" ? null : (
        <>
          {acciones.puedeAjustar ? (
            <EnlaceDeAccion href={rutaDeAjustarLaImputacion(ficha.comprobanteId)}>
              {textos.ajustarImputacion}
            </EnlaceDeAccion>
          ) : null}
          {acciones.puedeAnular && accionDeAnular !== undefined ? (
            <AnularGasto accion={accionDeAnular} textos={textos} />
          ) : null}
        </>
      )}
      {f.historial.length > 1 ? (
        <section aria-label={textos.historialDeImputacion}>
          <p className={estilos["titulo"]}>{textos.historialDeImputacion}</p>
          <ul className={estilos["lista"]}>
            {f.historial.map((h) => (
              <li key={h.id} className={estilos["tarjeta"]}>
                {h.encabezado === "" ? null : (
                  <span className={estilos["suave"]}>{h.encabezado}</span>
                )}
                {h.imputaciones.map((i) => (
                  <span key={i.id} className={estilos["linea"]}>
                    {i.sucursal} · {i.detalle}
                  </span>
                ))}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {anticipos}
    </div>
  );
}
