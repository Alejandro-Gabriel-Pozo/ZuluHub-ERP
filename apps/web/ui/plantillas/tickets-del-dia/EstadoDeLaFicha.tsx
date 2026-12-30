import { fechaYHoraParaMostrar } from "../../../../../src/primitivas/tiempo/instante-para-mostrar";
import { Aviso } from "../../componentes/Aviso";
import type { EstadoEscrito } from "./modelo-de-tickets-del-dia";
import estilos from "./TicketsDelDia.module.css";

/** El estado de la ficha del ticket: cobrado o no, y si está anulado, por qué, quién y cuándo. */
export function EstadoDeLaFicha({
  anulacion,
  estado,
  titulo,
}: Readonly<{
  anulacion: Readonly<{ motivo: string; hechaPor: string | null; hechaEn: string }> | null;
  estado: EstadoEscrito;
  titulo: string;
}>) {
  if (anulacion === null) {
    return (
      <Aviso
        tono={estado === "COBRADO" || estado === "COBRADO_Y_FACTURADO" ? "exito" : "info"}
        titulo={titulo}
      >
        {null}
      </Aviso>
    );
  }
  return (
    <Aviso tono="info" titulo={titulo}>
      <span data-motivo-anulado>{anulacion.motivo}</span>
      {anulacion.hechaPor === null ? null : (
        <span className={estilos["suave"]}> {anulacion.hechaPor}</span>
      )}
      <span className={estilos["suave"]}> {fechaYHoraParaMostrar(anulacion.hechaEn)}</span>
    </Aviso>
  );
}
