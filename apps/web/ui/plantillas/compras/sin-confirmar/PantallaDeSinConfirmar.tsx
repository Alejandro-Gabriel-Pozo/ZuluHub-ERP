import { formatearFecha, formatearImporte } from "../../../patrones/formato-fiscal";
import { nombreDeLaFacturaDeLaEmpresa } from "../facturas/modelo-de-facturas";
import { ConfirmarDatosFiscales, type PropsDeConfirmar } from "./ConfirmarDatosFiscales.cliente";
import type { TextosDeSinConfirmar } from "./textos-de-sin-confirmar";
import estilos from "../Compras.module.css";

export type FilaSinConfirmar = Readonly<{
  comprobanteId: string;
  proveedor: string;
  tipo: string | null;
  puntoDeVenta: number | null;
  numero: number | null;
  fecha: string | null;
  iva: string;
}>;

/** Lo cargado sin datos fiscales confirmados (DEC-COM-272): una fila por comprobante con su IVA y «Confirmar datos fiscales». Sin estado: el único componente de cliente es el botón. */
export function PantallaDeSinConfirmar({
  filas,
  textos,
  confirmar,
}: Readonly<{
  filas: readonly FilaSinConfirmar[];
  textos: TextosDeSinConfirmar;
  confirmar: PropsDeConfirmar["confirmar"];
}>) {
  return (
    <div className={estilos["cuerpo"]}>
      {filas.length === 0 ? <p className={estilos["suave"]}>{textos.vacio}</p> : null}
      <ul className={estilos["lista"]}>
        {filas.map((f) => {
          const titulo = `${nombreDeLaFacturaDeLaEmpresa(f)} · ${f.proveedor}`;
          const iva = `${textos.iva} ${formatearImporte(f.iva)}`;
          const detalle = f.fecha === null ? iva : `${formatearFecha(f.fecha)} · ${iva}`;
          return (
            <li key={f.comprobanteId} className={estilos["tarjeta"]}>
              <span className={estilos["titulo"]}>{titulo}</span>
              <p className={estilos["suave"]}>{detalle}</p>
              <ConfirmarDatosFiscales
                comprobanteId={f.comprobanteId}
                titulo={titulo}
                detalle={detalle}
                confirmar={confirmar}
                // Solo textos: a un componente de cliente no puede pasarse una función.
                textos={textos}
              />
            </li>
          );
        })}
      </ul>
    </div>
  );
}
