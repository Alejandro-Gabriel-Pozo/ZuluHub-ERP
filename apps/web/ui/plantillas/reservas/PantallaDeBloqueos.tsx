import type { ReactNode } from "react";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { Insignia } from "../../componentes/Insignia";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { FiltroDeLevantados } from "./FiltroDeLevantados.cliente";
import type { ListaDeBloqueosArmada } from "./modelo-de-bloqueos";
import type { PestanasArmadas } from "./modelo-de-pestanas";
import { PestanasDeReservas } from "./PestanasDeReservas";
import estilos from "./Reservas.module.css";
import {
  VentanaDeBloqueo,
  VentanaDeCambiarHabitacion,
  VentanaDeLevantar,
} from "./VentanasDeBloqueos.cliente";

type AccionesDeBloqueos = Readonly<{
  crear: (clave: string) => AccionDeFormulario;
  levantar: (bloqueoId: string) => AccionDeFormulario;
  cambiarDeHabitacion: (estadiaId: string, versionEsperada: number) => AccionDeFormulario;
}>;

export type PropsDePantallaDeBloqueos = Readonly<{
  /** Lo que se lista; `null` si no se pudo (entonces va `error`). */
  lista: ListaDeBloqueosArmada | null;
  acciones: AccionesDeBloqueos;
  /** Una clave de creación nueva por cada alta posible de esta vista: un doble clic o un reintento son un solo bloqueo. */
  nuevaClave: () => string;
  /** Las pestañas de Reservas, si la pantalla las lleva; `null` si no hay adónde cambiar. */
  pestanas?: PestanasArmadas | null;
  error?: ReactNode;
}>;

/**
 * «Bloqueos» (maqueta v6/v7 del dueño, DEC-RES-032 y 034): los bloqueos de la sucursal con su habitación, sus noches y su motivo; arriba, «Bloquear habitación» y «Ver también los levantados».
 * Un bloqueo vigente se levanta desde hoy (con su ventana); uno levantado queda en la lista, oculto hasta pedirlo, con «Levantado desde el …». Cada botón sale solo si la persona tiene esa acción
 * (sin ninguna, la lista sin botones). Sin textos propios: todos llegan resueltos. El `h1` lo pone el armazón. Cada ventana se dibuja de nuevo (con su `key`) cuando cambia la clave o el
 * bloqueo: así, después de guardar, vuelve cerrada y con lo de hoy.
 */
export function PantallaDeBloqueos({
  lista,
  acciones,
  nuevaClave,
  pestanas = null,
  error,
}: PropsDePantallaDeBloqueos) {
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
      {lista.bloquear === null ? null : (
        <div>
          <VentanaDeBloqueo
            key={claveDeAlta}
            abrir={lista.bloquear.texto}
            accion={acciones.crear(claveDeAlta)}
            textos={textos}
            habitaciones={lista.bloquear.habitaciones}
            hoy={lista.bloquear.hoy}
            ayer={lista.bloquear.ayer}
            manana={lista.bloquear.manana}
            reservas={lista.bloquear.reservas}
          />
        </div>
      )}
      {lista.paraResolver === null ? null : (
        <section aria-labelledby="para-resolver">
          <h2 id="para-resolver">{lista.paraResolver.titulo}</h2>
          <ul className={estilos["lista"]}>
            {lista.paraResolver.filas.map((fila) => (
              <li key={fila.id} className={estilos["fila"]}>
                <p className={estilos["detalle"]}>{fila.texto}</p>
                <div className={estilos["acciones"]}>
                  {fila.cambiar === null ? null : (
                    <VentanaDeCambiarHabitacion
                      key={`${fila.id}-${String(fila.cambiar.versionEsperada)}`}
                      abrir={fila.cambiar.texto}
                      titulo={fila.cambiar.titulo}
                      libres={fila.cambiar.libres}
                      sinLibres={fila.cambiar.sinLibres}
                      accion={acciones.cambiarDeHabitacion(fila.id, fila.cambiar.versionEsperada)}
                      textos={textos}
                    />
                  )}
                  {fila.enlace === null ? null : (
                    <EnlaceDeAccion href={fila.enlace.href} variante="secundaria">
                      {fila.enlace.texto}
                    </EnlaceDeAccion>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {lista.vacio === null ? null : <p className={estilos["detalle"]}>{lista.vacio}</p>}
      <FiltroDeLevantados etiqueta={lista.verLevantados}>
        <ul className={estilos["lista"]}>
          {lista.filas.map((fila) => (
            <li key={fila.id} className={estilos["fila"]} data-estado={fila.estado}>
              <div className={estilos["cabecera"]}>
                <span>{fila.habitacion}</span>
                {fila.marca === null ? null : <Insignia tono="neutro">{fila.marca}</Insignia>}
              </div>
              <p className={estilos["detalle"]}>{fila.detalle}</p>
              {fila.terminado === null ? null : (
                <p className={estilos["detalle"]}>{fila.terminado}</p>
              )}
              <p className={estilos["detalle"]}>{fila.motivo}</p>
              {fila.levantar === null ? null : (
                <div className={estilos["acciones"]}>
                  <VentanaDeLevantar
                    key={fila.id}
                    abrir={fila.levantar.texto}
                    titulo={fila.levantar.titulo}
                    detalle={fila.levantar.detalle}
                    enCurso={fila.levantar.enCurso}
                    accion={acciones.levantar(fila.id)}
                    textos={textos}
                  />
                </div>
              )}
            </li>
          ))}
        </ul>
      </FiltroDeLevantados>
    </div>
  );
}
