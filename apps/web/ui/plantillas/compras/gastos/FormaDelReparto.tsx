import { CampoImporte } from "../../../componentes/CampoImporte";
import { Selector } from "../../../componentes/Selector";
import { Texto } from "../../../primitivas/Texto";
import { discriminaIva } from "../nueva/modelo-de-factura";
import type { TextosDeNuevaCompra } from "../nueva/textos-de-nueva-compra";
import type { GastoEscrito } from "./modelo-de-nuevo-gasto";
import type { TextosDeGastos } from "./textos-de-gastos";

/**
 * Cómo se reparte el gasto entre rubros (dueño, 29/12: por importe o por porcentaje) y, por porcentaje, el neto a repartir con su única alícuota. Los netos de cada rubro los calcula el servidor.
 */
export function FormaDelReparto({
  gasto,
  alCambiar,
  alicuotas,
  textos,
  deGastos,
}: Readonly<{
  gasto: GastoEscrito;
  alCambiar: (cambios: Partial<GastoEscrito>) => void;
  alicuotas: readonly Readonly<{ valor: string; etiqueta: string }>[];
  textos: TextosDeNuevaCompra;
  deGastos: TextosDeGastos;
}>) {
  return (
    <>
      <Selector
        dato="forma-de-reparto-del-gasto"
        etiqueta={deGastos.repartirPor}
        valor={gasto.forma}
        alCambiar={(forma) => {
          alCambiar({ forma: forma === "PORCENTAJE" ? "PORCENTAJE" : "IMPORTE" });
        }}
        opciones={[
          { valor: "IMPORTE", etiqueta: deGastos.importe },
          { valor: "PORCENTAJE", etiqueta: deGastos.porcentaje },
        ]}
      />
      {gasto.forma === "PORCENTAJE" ? (
        <>
          <CampoImporte
            dato="neto-a-repartir-del-gasto"
            etiqueta={deGastos.netoARepartir}
            valor={gasto.netoARepartir}
            alCambiar={(netoARepartir) => {
              alCambiar({ netoARepartir });
            }}
          />
          {discriminaIva(gasto.tipo) ? (
            <Selector
              dato="alicuota-de-linea"
              etiqueta={textos.iva}
              valor={gasto.alicuotaARepartir}
              alCambiar={(alicuotaARepartir) => {
                alCambiar({ alicuotaARepartir });
              }}
              opciones={alicuotas}
            />
          ) : gasto.tipo === "" ? null : (
            <Texto>{textos.sinIvaDiscriminado}</Texto>
          )}
        </>
      ) : null}
    </>
  );
}
