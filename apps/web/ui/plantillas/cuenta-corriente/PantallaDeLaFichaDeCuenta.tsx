import type { ReactNode } from "react";
import { Aviso } from "../../componentes/Aviso";
import { Insignia } from "../../componentes/Insignia";
import {
  armarLaFichaDeLaCuenta,
  SIN_DATO,
  type FichaDeCuentaParaLaPantalla,
} from "./modelo-de-cuenta-corriente";
import { LlegadaAlMovimiento } from "./LlegadaAlMovimiento.cliente";
import { ReferenciasDeLaFila } from "./ReferenciasDeLaFila";
import { ROL } from "./roles-de-tabla";
import type { TextosDeCuentaCorriente } from "./textos-de-cuenta-corriente";
import estilos from "./CuentaCorriente.module.css";

/** El nombre de la columna, a la vista solo en el celular (el lector de pantalla ya lo tiene en el encabezado). */
const rotulo = (texto: string) => (
  <span className={estilos["soloEnCelular"]} aria-hidden="true">
    {texto}
  </span>
);

export type PropsDePantallaDeLaFichaDeCuenta = Readonly<{
  ficha: FichaDeCuentaParaLaPantalla;
  textos: TextosDeCuentaCorriente;
  /** Lo que escribe («Cambiar plazo o límite», suspender o reactivar): lo arma la página con el permiso ya leído. Sin él, la pantalla es solo lectura. */
  acciones?: ReactNode;
}>;

/**
 * La ficha de un cliente con su estado de cuenta (CC-5, A1; maqueta `cuenta-corriente-ficha-listado-y-cobro.html`, pestañas «Ficha y estado de cuenta» y «Ficha suspendida»): su CUIT y su estado, las condiciones
 * (límite, plazo), el saldo y el crédito disponible, el banner si la cuenta está suspendida y los movimientos con su origen. Las acciones que escriben llegan por `acciones`. Sin pies explicativos. Sin estado ni hooks: es una página de servidor. El `h1` (el nombre del cliente) lo pone la página.
 */
export function PantallaDeLaFichaDeCuenta({
  ficha,
  textos,
  acciones,
}: PropsDePantallaDeLaFichaDeCuenta) {
  const armada = armarLaFichaDeLaCuenta(ficha, textos);
  const c = armada.condiciones;
  const k = armada.columnas;
  return (
    <div className={estilos["cuerpo"]}>
      <LlegadaAlMovimiento />
      <div className={estilos["encabezado"]}>
        <span className={estilos["suave"]}>{armada.cuit}</span>
        <Insignia tono={armada.estado.tono}>{armada.estado.texto}</Insignia>
      </div>
      {armada.suspendida === null ? null : (
        <Aviso tono="aviso">
          <strong>{armada.suspendida.titulo}</strong> {armada.suspendida.detalle}
        </Aviso>
      )}
      <dl className={estilos["condiciones"]}>
        {[c.limiteDeCredito, c.plazo, c.saldo, c.creditoDisponible].map((d) => (
          <div key={d.rotulo}>
            <dt>{d.rotulo}</dt>
            <dd>{d.valor}</dd>
          </div>
        ))}
      </dl>
      {acciones === undefined ? null : (
        <div className={estilos["accionesDeLaFicha"]}>{acciones}</div>
      )}
      {/* En el celular cada movimiento es un bloque (CSS): lo que cubrió y sus enlaces entran sin deslizar. */}
      <div className={estilos["contenedorDeTabla"]}>
        <table {...ROL.tabla} className={`${estilos["tabla"]} ${estilos["movimientos"]}`}>
          <thead {...ROL.grupo}>
            <tr {...ROL.fila}>
              <th {...ROL.columna} scope="col">
                {k.fecha}
              </th>
              <th {...ROL.columna} scope="col">
                {k.movimiento}
              </th>
              <th {...ROL.columna} scope="col">
                {k.origenDelMovimiento}
              </th>
              <th {...ROL.columna} scope="col">
                {k.vence}
              </th>
              <th {...ROL.columna} scope="col" className={estilos["numerica"]}>
                {k.importe}
              </th>
            </tr>
          </thead>
          <tbody {...ROL.grupo}>
            {armada.movimientos.map((m) => (
              <tr
                {...ROL.fila}
                key={m.clave}
                id={m.ancla}
                tabIndex={-1}
                className={estilos["filaDeMovimiento"]}
              >
                <td {...ROL.celda}>{m.fecha}</td>
                <td {...ROL.celda}>
                  {m.movimiento}
                  {m.vencida === null ? null : (
                    <>
                      {" "}
                      <Insignia tono="peligro">{m.vencida}</Insignia>
                    </>
                  )}
                </td>
                <td {...ROL.celda}>
                  {m.origen === SIN_DATO && m.referencias.documento !== null ? null : m.origen}
                  <ReferenciasDeLaFila referencias={m.referencias} />
                  {m.anular === null ? null : (
                    <>
                      {" "}
                      <a className={estilos["referencia"]} href={m.anular.href}>
                        {m.anular.texto}
                      </a>
                    </>
                  )}
                </td>
                <td {...ROL.celda}>
                  {rotulo(k.vence)}
                  {m.vence}
                </td>
                <td {...ROL.celda} className={estilos["numerica"]}>
                  {rotulo(k.importe)}
                  {m.importe}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
