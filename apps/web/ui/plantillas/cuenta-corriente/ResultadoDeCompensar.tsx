import { formatearImporte } from "../../patrones/formato-fiscal";
import estilos from "./CuentaCorriente.module.css";
import {
  resultadoDeUnLado,
  type HojaDeCompensar,
  type ImportesEscritos,
} from "./modelo-de-compensar";
import type { TextosDeCompensar } from "./textos-de-compensar";

/** «Resultado» antes de confirmar (DEC-CCL-028): por lado, el saldo actual de lo listado, el importe a compensar y el saldo que quedaría, en vivo. */
export function ResultadoDeCompensar({
  hoja,
  aCobrar,
  aPagar,
  textos,
}: Readonly<{
  hoja: HojaDeCompensar;
  aCobrar: ImportesEscritos;
  aPagar: ImportesEscritos;
  textos: TextosDeCompensar;
}>) {
  const lados = [
    { titulo: textos.nosDebe, ...resultadoDeUnLado(hoja.aCobrar, aCobrar) },
    { titulo: textos.leDebemos, ...resultadoDeUnLado(hoja.aPagar, aPagar) },
  ];
  return (
    <section>
      <h2>{textos.resultado}</h2>
      {/* En el celular la tabla se desplaza dentro de su caja (no la página); con foco, también con el teclado. */}
      <div className={estilos["contenedorDeTabla"]} tabIndex={0}>
        <table className={estilos["tabla"]}>
          <thead>
            <tr>
              <td />
              <th scope="col" className={estilos["numerica"]}>
                {textos.saldoActual}
              </th>
              <th scope="col" className={estilos["numerica"]}>
                {textos.importe}
              </th>
              <th scope="col" className={estilos["numerica"]}>
                {textos.saldoDespues}
              </th>
            </tr>
          </thead>
          <tbody>
            {lados.map((lado) => (
              <tr key={lado.titulo}>
                <th scope="row">{lado.titulo}</th>
                <td className={estilos["numerica"]}>{formatearImporte(lado.actual)}</td>
                <td className={estilos["numerica"]}>{formatearImporte(lado.aCompensar)}</td>
                <td className={estilos["numerica"]}>{formatearImporte(lado.despues)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
