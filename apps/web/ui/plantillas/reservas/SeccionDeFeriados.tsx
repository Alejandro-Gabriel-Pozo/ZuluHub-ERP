import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import type { FeriadosArmados } from "./modelo-de-feriados";
import estilos from "./Reservas.module.css";
import { VentanaDeBajaDeFeriado, VentanaDeFeriado } from "./VentanasDeFeriados.cliente";

/** Los «Feriados» de la sucursal, debajo de las tarifas (maqueta aprobada, DEC-RES-077). */
export function SeccionDeFeriados({
  feriados,
  clave,
  agregar,
  darDeBaja,
}: Readonly<{
  feriados: FeriadosArmados;
  /** La clave de creación de esta vista: un doble clic o un reintento son un solo feriado. */
  clave: string;
  agregar: (claveDeCreacion: string) => AccionDeFormulario;
  darDeBaja: (feriadoId: string) => AccionDeFormulario;
}>) {
  return (
    <>
      <h3>{feriados.titulo}</h3>
      {feriados.agregar === null ? null : (
        <div>
          <VentanaDeFeriado
            key={clave}
            abrir={feriados.agregar}
            accion={agregar(clave)}
            textos={feriados.textos}
          />
        </div>
      )}
      {feriados.vacio === null ? null : <p className={estilos["detalle"]}>{feriados.vacio}</p>}
      <ul className={estilos["lista"]}>
        {feriados.filas.map((f) => (
          <li key={f.id} className={estilos["fila"]}>
            <div className={estilos["cabecera"]}>
              <span>{f.detalle}</span>
            </div>
            {f.darDeBaja ? (
              <div>
                <VentanaDeBajaDeFeriado
                  detalle={f.detalle}
                  accion={darDeBaja(f.id)}
                  textos={feriados.textos}
                />
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </>
  );
}
