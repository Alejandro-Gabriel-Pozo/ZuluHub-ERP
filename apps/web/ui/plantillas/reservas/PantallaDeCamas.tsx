import type { ReactNode } from "react";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import type { ListaDeCamasArmada } from "./modelo-de-camas";
import type { PestanasArmadas } from "./modelo-de-reservas";
import { PestanasDeReservas } from "./PestanasDeReservas";
import estilos from "./Reservas.module.css";
import { InterruptorDeLaCama, VentanaDeCama } from "./VentanasDeCamas.cliente";

type AccionesDeCamas = Readonly<{
  crear: (clave: string) => AccionDeFormulario;
  editar: (camaId: string, version: number) => AccionDeFormulario;
  /** `activa` es el estado que se quiere (el contrario del que se ve). */
  cambiarEstado: (camaId: string, version: number, activa: boolean) => AccionDeFormulario;
}>;

export type PropsDePantallaDeCamas = Readonly<{
  /** Lo que se lista; `null` si no se pudo (entonces va `error`). */
  lista: ListaDeCamasArmada | null;
  acciones: AccionesDeCamas;
  /** Una clave de creación nueva por cada alta posible de esta vista: un doble clic o un reintento son una sola cama. */
  nuevaClave: () => string;
  /** Las pestañas de Reservas, si la pantalla las lleva; `null` si no hay adónde cambiar. */
  pestanas?: PestanasArmadas | null;
  error?: ReactNode;
}>;

/**
 * «Camas» (maqueta v3 del dueño, DEC-RES-040): el catálogo de camas de la empresa, cada una con su nombre y su descripción; arriba, «Agregar cama». Cada fila lleva «Editar» y el interruptor
 * «Activa» (se ve siempre; solo se mueve con la acción que corresponde). Cada botón sale solo si la persona tiene esa acción. Sin textos propios: todos llegan resueltos. El `h1` lo pone el
 * armazón. Cada ventana se dibuja de nuevo (con su `key`) cuando cambia la clave o la cama: así, después de guardar, vuelve cerrada y con lo de hoy.
 */
export function PantallaDeCamas({
  lista,
  acciones,
  nuevaClave,
  pestanas = null,
  error,
}: PropsDePantallaDeCamas) {
  if (lista === null) {
    return (
      <div className={estilos["raiz"]}>
        <PestanasDeReservas pestanas={pestanas} />
        {error ?? null}
      </div>
    );
  }
  const { textos } = lista;
  const claveDeAlta = nuevaClave();
  return (
    <div className={estilos["raiz"]}>
      <PestanasDeReservas pestanas={pestanas} />
      {error ?? null}
      {lista.agregar === null ? null : (
        <div>
          <VentanaDeCama
            key={claveDeAlta}
            abrir={lista.agregar.texto}
            titulo={lista.agregar.titulo}
            accion={acciones.crear(claveDeAlta)}
            textos={textos}
            nombre=""
            descripcion=""
            primaria
          />
        </div>
      )}
      <ul className={estilos["lista"]}>
        {lista.filas.map((fila) => (
          <li key={fila.id} className={estilos["fila"]}>
            <div className={estilos["cabecera"]}>
              <span>{fila.nombre}</span>
            </div>
            <p className={estilos["detalle"]}>{fila.descripcion}</p>
            <div className={estilos["acciones"]}>
              {fila.editar === null ? null : (
                <VentanaDeCama
                  key={`editar-${String(fila.version)}`}
                  abrir={fila.editar.texto}
                  titulo={fila.editar.titulo}
                  accion={acciones.editar(fila.id, fila.version)}
                  textos={textos}
                  nombre={fila.editar.nombre}
                  descripcion={fila.editar.descripcion}
                />
              )}
              <InterruptorDeLaCama
                key={`activa-${String(fila.version)}`}
                etiqueta={fila.activa.etiqueta}
                marcada={fila.activa.marcada}
                apagada={fila.activa.apagada}
                accion={acciones.cambiarEstado(fila.id, fila.version, !fila.activa.marcada)}
              />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
