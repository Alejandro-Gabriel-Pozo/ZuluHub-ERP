import { formatearImporte } from "../../patrones/formato-fiscal";
import estilos from "./CuentaCorriente.module.css";
import {
  resultadoDeUnLado,
  type HojaDeCompensar,
  type ImportesEscritos,
} from "./modelo-de-compensar";
import { ROL } from "./roles-de-tabla";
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
      {/* Una columna por lado. En el celular el rótulo de cada fila va arriba y los dos importes debajo, a media pantalla cada uno: entra también con una letra ancha. */}
      <div className={estilos["contenedorDeTabla"]}>
        <table {...ROL.tabla} className={`${estilos["tabla"]} ${estilos["resultado"]}`}>
          <thead {...ROL.grupo}>
            <tr {...ROL.fila}>
              <td {...ROL.celda} />
              {lados.map((lado) => (
                <th {...ROL.columna} key={lado.titulo} scope="col" className={estilos["numerica"]}>
                  {lado.titulo}
                </th>
              ))}
            </tr>
          </thead>
          <tbody {...ROL.grupo}>
            {filas.map((fila) => (
              <tr {...ROL.fila} key={fila.dato}>
                <th {...ROL.encabezadoDeFila} scope="row">
                  {fila.titulo}
                </th>
                {lados.map((lado) => (
                  <td {...ROL.celda} key={lado.titulo} className={estilos["numerica"]}>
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
