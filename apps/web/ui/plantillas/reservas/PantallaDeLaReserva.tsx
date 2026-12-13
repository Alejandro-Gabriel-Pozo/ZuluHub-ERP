import { Aviso } from "../../componentes/Aviso";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { AccionesDeLaHabitacion, type AccionesLigadas } from "./AccionesDeLaHabitacion.cliente";
import type { ReservaArmada } from "./vista-de-la-reserva";
import estilos from "./Reserva.module.css";

/**
 * «Reserva» (maqueta v1 del dueño, DEC-RES-046): el huésped y una tarjeta por habitación con su estado y las acciones de recepción que el estado y el permiso permiten. Sin dinero. El `h1` (con el
 * número) lo pone el armazón. Si el huésped ya se alojó antes, un aviso con «Crear cliente a partir de este huésped» (solo con los permisos y si falta vincular; DEC-RES-048). Sin textos propios: todos llegan resueltos. `acciones` trae, por estadía, las acciones de servidor ya ligadas por la página.
 */
export function PantallaDeLaReserva({
  reserva,
  acciones,
}: Readonly<{ reserva: ReservaArmada; acciones: Readonly<Record<string, AccionesLigadas>> }>) {
  return (
    <div className={estilos["raiz"]}>
      <section aria-labelledby="reserva-huesped" className={estilos["seccion"]}>
        <h2 id="reserva-huesped" className={estilos["subtitulo"]}>
          {reserva.huesped.titulo}
        </h2>
        <dl className={estilos["datos"]}>
          {reserva.huesped.datos.map((d) => (
            <div key={d.rotulo}>
              <dt>{d.rotulo}</dt>
              <dd>{d.valor}</dd>
            </div>
          ))}
        </dl>
        {reserva.aviso === null ? null : (
          <Aviso
            tono="aviso"
            accion={
              reserva.aviso.crearCliente === null ? undefined : (
                <EnlaceDeAccion variante="secundaria" href={reserva.aviso.crearCliente.href}>
                  {reserva.aviso.crearCliente.texto}
                </EnlaceDeAccion>
              )
            }
          >
            {reserva.aviso.texto}
          </Aviso>
        )}
      </section>
      <section aria-labelledby="reserva-habitaciones" className={estilos["seccion"]}>
        <h2 id="reserva-habitaciones" className={estilos["subtitulo"]}>
          {reserva.habitaciones.titulo}
        </h2>
        <ul className={estilos["lista"]}>
          {reserva.habitaciones.tarjetas.map((t) => (
            <li key={t.id} className={estilos["tarjeta"]} data-estado={t.estado}>
              <div className={estilos["cabecera"]}>
                <strong>{t.titulo}</strong>
                <span className={estilos["estado"]} data-estado={t.estado}>
                  {t.textoDelEstado}
                </span>
              </div>
              {t.producto === null ? null : <p className={estilos["linea"]}>{t.producto}</p>}
              <p className={estilos["suave"]}>{t.detalle}</p>
              {t.motivo === null ? null : <p className={estilos["suave"]}>{t.motivo}</p>}
              {t.botones.length === 0 ? null : (
                <AccionesDeLaHabitacion
                  titulo={t.titulo}
                  botones={t.botones}
                  acciones={acciones[t.id] ?? {}}
                  ventana={reserva.ventana}
                />
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
