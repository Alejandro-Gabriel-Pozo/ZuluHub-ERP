import type {
  BarraDelCalendario,
  BloqueoDelCalendarioArmado,
  ResumenDelDia,
} from "./vista-del-calendario";
import estilos from "./Calendario.module.css";

/**
 * Lo que muestra cada ventana del «Calendario» (maqueta v8; DEC-RES-041): el resumen del día, una reserva y un bloqueo. SOLO MUESTRAN datos: ninguna lleva botones de acción; la reserva lleva el enlace «Ver reserva» (DEC-RES-046) y el bloqueo, el enlace a «Bloqueos». Sin textos propios: todos llegan resueltos.
 */

export function CuerpoDelResumen({ resumen }: Readonly<{ resumen: ResumenDelDia }>) {
  return (
    <div className={estilos["ventana"]}>
      {[resumen.todo, ...resumen.tipos].map((t, i) => (
        <section
          key={`${String(i)}-${t.nombre}`}
          className={estilos["tarjeta"]}
          data-total={i === 0 ? "si" : "no"}
        >
          <div className={estilos["tarjeta-cabecera"]}>
            <b>{t.nombre}</b>
            <span className={estilos["tarjeta-porcentaje"]}>{t.porcentaje}</span>
          </div>
          <dl className={estilos["cifras"]}>
            {t.cifras.map((c) => (
              <div key={c.rotulo}>
                <dt>{c.rotulo}</dt>
                <dd>{c.valor}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}

export function CuerpoDeLaReserva({ barra }: Readonly<{ barra: BarraDelCalendario }>) {
  const v = barra.ventana;
  return (
    <div className={estilos["ventana"]}>
      <p className={estilos["marca"]}>{v.estado}</p>
      {v.grupo === null ? null : <p className={estilos["marca"]}>{v.grupo}</p>}
      <p>{v.habitacion}</p>
      {v.armadoYCama === null ? null : <p>{v.armadoYCama}</p>}
      <p>{v.fechas}</p>
      {v.enlace === null ? null : (
        <p>
          <a className={estilos["enlace"]} href={v.enlace.href}>
            {v.enlace.texto}
          </a>
        </p>
      )}
    </div>
  );
}

export function CuerpoDelBloqueo({ bloqueo }: Readonly<{ bloqueo: BloqueoDelCalendarioArmado }>) {
  return (
    <div className={estilos["ventana"]}>
      {bloqueo.cuando === null ? null : <p>{bloqueo.cuando}</p>}
      <p>{bloqueo.motivo}</p>
      {bloqueo.enlace === null ? null : (
        <p>
          <a className={estilos["enlace"]} href={bloqueo.enlace.href}>
            {bloqueo.enlace.texto}
          </a>
        </p>
      )}
    </div>
  );
}
