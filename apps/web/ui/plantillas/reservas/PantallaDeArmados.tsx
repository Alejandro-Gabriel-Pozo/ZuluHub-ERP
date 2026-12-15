import type { ReactNode } from "react";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import type { ListaDeArmadosArmada } from "./modelo-de-armados";
import type { PestanasArmadas } from "./modelo-de-reservas";
import { PestanasDeReservas } from "./PestanasDeReservas";
import estilos from "./Reservas.module.css";
import { InterruptorDelArmado, VentanaDeArmado } from "./VentanasDeArmados.cliente";

type AccionesDeArmados = Readonly<{
  crear: (clave: string) => AccionDeFormulario;
  editar: (armadoId: string, version: number) => AccionDeFormulario;
  /** `activo` es el estado que se quiere (el contrario del que se ve). */
  cambiarEstado: (armadoId: string, version: number, activo: boolean) => AccionDeFormulario;
}>;

export type PropsDePantallaDeArmados = Readonly<{
  /** Lo que se lista; `null` si no se pudo (entonces va `error`). */
  lista: ListaDeArmadosArmada | null;
  acciones: AccionesDeArmados;
  /** Una clave de creación nueva por cada alta posible de esta vista: un doble clic o un reintento son un solo armado. */
  nuevaClave: () => string;
  /** Las pestañas de Reservas, si la pantalla las lleva; `null` si no hay adónde cambiar. */
  pestanas?: PestanasArmadas | null;
  error?: ReactNode;
}>;

/**
 * «Armados» (maqueta v3 del dueño, DEC-RES-040): el catálogo de armados de la empresa (cómo se vende una habitación según sus plazas), con sus plazas, las camas que ofrece y en cuántas
 * habitaciones se admite; arriba, «Agregar armado». Cada fila lleva «Editar» y el interruptor «Activo» (se ve siempre; solo se mueve con la acción que corresponde). Cada botón sale solo si
 * la persona tiene esa acción. Sin textos propios: todos llegan resueltos. El `h1` lo pone el armazón. Cada ventana se dibuja de nuevo (con su `key`) cuando cambia la clave o el armado: así,
 * después de guardar, vuelve cerrada y con lo de hoy.
 */
export function PantallaDeArmados({
  lista,
  acciones,
  nuevaClave,
  pestanas = null,
  error,
}: PropsDePantallaDeArmados) {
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
          <VentanaDeArmado
            key={claveDeAlta}
            abrir={lista.agregar.texto}
            titulo={lista.agregar.titulo}
            accion={acciones.crear(claveDeAlta)}
            textos={textos}
            nombre=""
            conPlazas
            camas={
              lista.agregar.conCamas && lista.agregar.camas.length > 0 ? lista.agregar.camas : null
            }
            camasElegidas={[]}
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
            <p className={estilos["detalle"]}>{fila.resumen}</p>
            <div className={estilos["acciones"]}>
              {fila.editar === null ? null : (
                <VentanaDeArmado
                  key={`editar-${String(fila.version)}-${fila.editar.camasElegidas.join(",")}`}
                  abrir={fila.editar.texto}
                  titulo={fila.editar.titulo}
                  accion={acciones.editar(fila.id, fila.version)}
                  textos={textos}
                  nombre={fila.editar.nombre}
                  conPlazas={false}
                  camas={fila.editar.camas.length > 0 ? fila.editar.camas : null}
                  camasElegidas={fila.editar.camasElegidas}
                />
              )}
              <InterruptorDelArmado
                key={`activo-${String(fila.version)}`}
                etiqueta={fila.activo.etiqueta}
                marcada={fila.activo.marcada}
                apagada={fila.activo.apagada}
                accion={acciones.cambiarEstado(fila.id, fila.version, !fila.activo.marcada)}
              />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
