import { EnlaceDeAccion } from "../../../componentes/EnlaceDeAccion";
import { Aviso } from "../../../componentes/Aviso";
import { Insignia } from "../../../componentes/Insignia";
import type { TextosDeNuevaCompra } from "../nueva/textos-de-nueva-compra";
import { RUTA_DE_GASTOS, rutaDelGasto } from "../rutas-de-compras";
import {
  armarLaFichaDelGasto,
  type FichaDeGastoParaLaPantalla,
  type SucursalConNombre,
} from "./modelo-de-gastos";
import type { TextosDeGastos } from "./textos-de-gastos";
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
}>;

/**
 * La ficha de un gasto (Compras GS-2): el proveedor, la factura, el estado, el período, los renglones por rubro y la imputación por sucursal (porcentaje y, con `costos.ver`, el importe que carga cada una); sin
 * `costos.ver` ningún importe. SOLO LECTURA: pagar y anular son de GS-3. Lo que muestra lo entrega el servidor (el reparto es el mismo del cargo del libro): la pantalla no suma ni redondea. El `h1` lo pone el armazón.
 */
export function PantallaDeFichaDeGasto({
  ficha,
  textos,
  deLaFactura,
  sucursales,
  repetidoDe = null,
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
    </div>
  );
}
