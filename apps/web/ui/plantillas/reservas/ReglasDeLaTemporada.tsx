import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import type { ConceptoParaRegla, FilaDeRegla, TextosDeReglas } from "./modelo-de-reglas";
import estilos from "./Reservas.module.css";
import { VentanaDeQuitarRegla, VentanaDeRegla, type QuitarRegla } from "./VentanasDeReglas.cliente";

/** Las reglas por día y feriado de una temporada (maqueta aprobada, DEC-RES-077). */
export function ReglasDeLaTemporada({
  titulo,
  reglas,
  conceptos,
  editar,
  textos,
  version,
  agregar,
  quitar,
}: Readonly<{
  titulo: string;
  reglas: readonly FilaDeRegla[];
  conceptos: readonly ConceptoParaRegla[];
  editar: boolean;
  textos: TextosDeReglas;
  /** Con cada versión de la tarifa nacen ventanas limpias, con su clave. */
  version: number;
  agregar: () => AccionDeFormulario;
  quitar: () => QuitarRegla;
}>) {
  return (
    <>
      <h4>{titulo}</h4>
      {editar && conceptos.length > 0 ? (
        <div>
          <VentanaDeRegla
            key={`regla-${String(version)}`}
            accion={agregar()}
            textos={textos}
            conceptos={conceptos}
          />
        </div>
      ) : null}
      <ul className={estilos["lista"]}>
        {reglas.map((r) => (
          <li key={r.id} className={estilos["fila"]}>
            <div className={estilos["cabecera"]}>
              <span>{r.titulo}</span>
            </div>
            <p className={estilos["detalle"]}>{r.detalle}</p>
            {editar ? (
              <div>
                <VentanaDeQuitarRegla
                  key={`quitar-${String(version)}`}
                  titulo={r.titulo}
                  detalle={r.detalle}
                  combinacion={r.combinacion}
                  quitar={quitar()}
                  textos={textos}
                />
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </>
  );
}
