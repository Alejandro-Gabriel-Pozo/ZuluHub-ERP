import type { ReactNode } from "react";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import estilos from "../reservas/Reservas.module.css";
import type { ListaDeProfesionalesArmada } from "./modelo-de-profesionales";
import { VentanaDeProfesional } from "./VentanasDeProfesionales.cliente";

/**
 * «Profesionales» (Turnos): quién atiende en la sucursal de trabajo, también los de baja. Arriba «Agregar profesional»; cada fila, «Editar». Sin textos propios. El `h1` lo pone el armazón.
 */
export function PantallaDeProfesionales({
  lista,
  acciones,
  nuevaClave,
  error,
}: Readonly<{
  /** `null` si no se pudo leer (entonces va `error`). */
  lista: ListaDeProfesionalesArmada | null;
  acciones: Readonly<{
    crear: (clave: string) => AccionDeFormulario;
    editar: (recursoId: string, version: number) => AccionDeFormulario;
  }>;
  /** Una clave de creación por cada alta posible: un doble clic o un reintento son un solo profesional. */
  nuevaClave: () => string;
  error?: ReactNode;
}>) {
  if (lista === null) return <div className={estilos["raiz"]}>{error ?? null}</div>;
  const { textos } = lista;
  const claveDeAlta = nuevaClave();
  return (
    <div className={estilos["raiz"]}>
      {error ?? null}
      <div>
        <VentanaDeProfesional
          key={claveDeAlta}
          abrir={lista.agregar.texto}
          titulo={lista.agregar.titulo}
          accion={acciones.crear(claveDeAlta)}
          textos={textos}
          usuarios={lista.agregar.usuarios}
          primaria
        />
      </div>
      {lista.vacio === null ? null : <p>{lista.vacio}</p>}
      <ul className={estilos["lista"]}>
        {lista.filas.map((fila) => (
          <li key={fila.id} className={estilos["fila"]}>
            <div className={estilos["cabecera"]}>
              <span>{fila.nombre}</span>
            </div>
            <p className={estilos["detalle"]}>{fila.detalle}</p>
            <div className={estilos["acciones"]}>
              <VentanaDeProfesional
                key={`editar-${String(fila.version)}`}
                abrir={fila.editar.texto}
                titulo={fila.editar.titulo}
                accion={acciones.editar(fila.id, fila.version)}
                textos={textos}
                usuarios={fila.editar.usuarios}
                nombre={fila.editar.nombre}
                personaId={fila.editar.personaId}
                baja={{ desde: fila.editar.bajaDesde, pendientes: fila.editar.pendientes }}
              />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
