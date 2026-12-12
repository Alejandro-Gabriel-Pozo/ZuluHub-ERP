import type { ReactNode } from "react";
import { Insignia } from "../../componentes/Insignia";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import type { ListaDeTiposArmada, PestanasArmadas } from "./modelo-de-reservas";
import { PestanasDeReservas } from "./PestanasDeReservas";
import estilos from "./Reservas.module.css";
import { BotonDeEstadoDelTipo, VentanaDeCapacidad, VentanaDeTipo } from "./VentanasDeTipos.cliente";

type AccionesDeTipos = Readonly<{
  crear: (clave: string) => AccionDeFormulario;
  editar: (tipoId: string, version: number) => AccionDeFormulario;
  capacidad: (clave: string, tipoId: string) => AccionDeFormulario;
  estado: (tipoId: string, version: number, reactivar: boolean) => AccionDeFormulario;
}>;

export type PropsDePantallaDeTiposDeHabitacion = Readonly<{
  /** Lo que se lista; `null` si no se pudo (entonces va `error`). */
  lista: ListaDeTiposArmada | null;
  acciones: AccionesDeTipos;
  /** Una clave de creación nueva por cada alta posible de esta vista: un doble clic o un reintento son una sola alta. */
  nuevaClave: () => string;
  /** Las pestañas de Reservas (`armarLasPestanas`); `null` si no hay adónde cambiar. */
  pestanas?: PestanasArmadas | null;
  error?: ReactNode;
}>;

/**
 * «Tipos de habitación» (PR-RES-1; maqueta aprobada, DEC-RES-030): cada tipo con cómo se vende, su capacidad de hoy y cuántas habitaciones tiene; debajo, la capacidad cargada para más
 * adelante. Un tipo desactivado sigue en la lista con su marca y se puede reactivar. Cada botón sale solo si la persona tiene esa acción (sin ninguna, la lista sin botones). Sin textos
 * propios: todos llegan resueltos. El `h1` lo pone el armazón. Cada ventana se dibuja de nuevo (con su `key`) cuando cambia la versión o la clave: así, después de guardar, vuelve cerrada y
 * con lo de hoy.
 */
export function PantallaDeTiposDeHabitacion({
  lista,
  acciones,
  nuevaClave,
  pestanas = null,
  error,
}: PropsDePantallaDeTiposDeHabitacion) {
  if (lista === null)
    return (
      <div className={estilos["raiz"]}>
        <PestanasDeReservas pestanas={pestanas} />
        {error ?? null}
      </div>
    );
  const { textos } = lista;
  const claveDeAlta = nuevaClave();
  return (
    <div className={estilos["raiz"]}>
      <PestanasDeReservas pestanas={pestanas} />
      {error ?? null}
      {lista.agregar === null ? null : (
        <div>
          <VentanaDeTipo
            key={claveDeAlta}
            abrir={lista.agregar.texto}
            titulo={lista.agregar.texto}
            accion={acciones.crear(claveDeAlta)}
            textos={textos}
            nombre=""
            encuadre=""
            capacidad={lista.agregar.valores}
            primaria
          />
        </div>
      )}
      <ul className={estilos["lista"]}>
        {lista.filas.map((fila) => {
          const claveDeCapacidad = nuevaClave();
          return (
            <li key={fila.id} className={estilos["fila"]}>
              <div className={estilos["cabecera"]}>
                <span>{fila.nombre}</span>
                {fila.marca === null ? null : <Insignia tono="neutro">{fila.marca}</Insignia>}
              </div>
              <p className={estilos["detalle"]}>{fila.detalle}</p>
              {fila.proxima === null ? null : <p className={estilos["detalle"]}>{fila.proxima}</p>}
              {fila.editar === null && fila.capacidad === null && fila.estado === null ? null : (
                <div className={estilos["acciones"]}>
                  {fila.editar === null ? null : (
                    <VentanaDeTipo
                      key={`editar-${String(fila.version)}`}
                      abrir={fila.editar.texto}
                      titulo={fila.editar.titulo}
                      accion={acciones.editar(fila.id, fila.version)}
                      textos={textos}
                      nombre={fila.editar.nombre}
                      encuadre={fila.editar.encuadre}
                      capacidad={null}
                    />
                  )}
                  {fila.capacidad === null ? null : (
                    <VentanaDeCapacidad
                      key={claveDeCapacidad}
                      abrir={fila.capacidad.texto}
                      titulo={fila.capacidad.titulo}
                      accion={acciones.capacidad(claveDeCapacidad, fila.id)}
                      textos={textos}
                      capacidad={fila.capacidad.valores}
                      minimo={lista.minimoDeCapacidad}
                    />
                  )}
                  {fila.estado === null ? null : (
                    <BotonDeEstadoDelTipo
                      key={`estado-${String(fila.version)}`}
                      texto={fila.estado.texto}
                      accion={acciones.estado(fila.id, fila.version, fila.estado.reactivar)}
                    />
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
