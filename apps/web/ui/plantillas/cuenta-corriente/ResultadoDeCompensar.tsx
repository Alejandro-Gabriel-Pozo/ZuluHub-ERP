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
  const filas = [
    { titulo: textos.saldoActual, dato: "actual" },
    { titulo: textos.importe, dato: "aCompensar" },
    { titulo: textos.saldoDespues, dato: "despues" },
  ] as const;
  return (
    <section>
      <h2>{textos.resultado}</h2>
      {/* Una columna por lado para que entre en el celular; si un importe enorme no entra, se desplaza la caja (también con el teclado), no la página. */}
      <div className={estilos["contenedorDeTabla"]} tabIndex={0}>
        <table className={`${estilos["tabla"]} ${estilos["resultado"]}`}>
          <thead>
            <tr>
              <td />
              {lados.map((lado) => (
                <th key={lado.titulo} scope="col" className={estilos["numerica"]}>
                  {lado.titulo}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filas.map((fila) => (
              <tr key={fila.dato}>
                <th scope="row">{fila.titulo}</th>
                {lados.map((lado) => (
                  <td key={lado.titulo} className={estilos["numerica"]}>
                    {formatearImporte(lado[fila.dato])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
