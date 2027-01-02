import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import type { GruposArmados } from "./modelo-de-grupos";
import estilos from "./Reservas.module.css";
import { VentanaDeBajaDeGrupo, VentanaDeGrupo } from "./VentanasDeGrupos.cliente";

/** «Grupos de sucursales» (DEC-CAT-100): cada grupo con sus sucursales, «Editar grupo» y «Dar de baja», y arriba «Nuevo grupo». */
export function PantallaDeGrupos({
  grupos,
  volver,
  claveDeCreacion,
  crear,
  editar,
  darDeBaja,
}: Readonly<{
  grupos: GruposArmados;
  volver: Readonly<{ href: string; texto: string }>;
  /** Una por vista: un doble toque o un reintento son un solo grupo. */
  claveDeCreacion: string;
  crear: AccionDeFormulario;
  editar: (grupoId: string, versionEsperada: number) => AccionDeFormulario;
  darDeBaja: (grupoId: string, versionEsperada: number) => AccionDeFormulario;
}>) {
  const { textos } = grupos;
  return (
    <div className={estilos["raiz"]}>
      <a href={volver.href}>{volver.texto}</a>
      {grupos.puedeEditar ? (
        <div>
          <VentanaDeGrupo
            key={claveDeCreacion}
            primaria
            abrir={textos.nuevo}
            accion={crear}
            textos={textos}
            elegibles={grupos.elegibles}
          />
        </div>
      ) : null}
      {grupos.vacio === null ? null : <p className={estilos["detalle"]}>{grupos.vacio}</p>}
      <ul className={estilos["lista"]}>
        {grupos.filas.map((g) => (
          <li key={g.id} className={estilos["fila"]}>
            <div className={estilos["cabecera"]}>
              <span>{g.nombre}</span>
            </div>
            <p className={estilos["detalle"]}>{g.detalle}</p>
            {!grupos.puedeEditar ? null : g.ajeno === null ? (
              <div className={estilos["acciones"]}>
                <VentanaDeGrupo
                  // Con cada versión nace de nuevo: nunca guarda encima de lo que cambió otra persona.
                  key={`editar-${String(g.version)}`}
                  abrir={textos.editar}
                  abrirDe={g.nombre}
                  accion={editar(g.id, g.version)}
                  textos={textos}
                  elegibles={g.elegibles}
                  actual={g}
                  aviso={textos.noCambian}
                />
                <VentanaDeBajaDeGrupo
                  key={`baja-${String(g.version)}`}
                  nombre={g.nombre}
                  accion={darDeBaja(g.id, g.version)}
                  textos={textos}
                />
              </div>
            ) : (
              <p className={estilos["detalle"]}>{g.ajeno}</p>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
