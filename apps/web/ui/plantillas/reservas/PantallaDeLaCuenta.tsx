import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { BotonDePasarNoches } from "./BotonDePasarNoches.cliente";
import type { CuentaArmada } from "./modelo-de-la-cuenta";
import estilos from "./Reserva.module.css";

function Fila({
  titulo,
  detalle,
  importe,
}: Readonly<{ titulo: string; detalle: string | null; importe: string }>) {
  return (
    <li className={estilos["renglon"]}>
      <span>
        <span>{titulo}</span>
        {detalle === null ? null : <span className={estilos["suave"]}> {detalle}</span>}
      </span>
      <span>{importe}</span>
    </li>
  );
}

/**
 * «Cuenta de la estadía»: los cargos, el saldo y las noches sin pasar, con UNA acción. No cobra, no anula ni cambia precios. `pasar` falta cuando no hay nada que pasar hoy. Sin estado ni hooks: es una
 * página de servidor.
 */
export function PantallaDeLaCuenta({
  cuenta,
  pasar,
}: Readonly<{
  cuenta: CuentaArmada;
  pasar?: Readonly<{ accion: AccionDeFormulario | undefined; motivo: string | null }> | undefined;
}>) {
  return (
    <div className={estilos["raiz"]}>
      <p className={estilos["suave"]}>{cuenta.encabezado}</p>
      {cuenta.aviso === null ? null : (
        <p className={estilos["suave"]}>
          {cuenta.aviso.href === null ? (
            cuenta.aviso.texto
          ) : (
            <a href={cuenta.aviso.href}>{cuenta.aviso.texto}</a>
          )}
        </p>
      )}
      <section aria-label={cuenta.titulo} className={estilos["seccion"]}>
        {cuenta.cargos.length === 0 ? (
          <p className={estilos["suave"]}>{cuenta.sinCargos}</p>
        ) : (
          <ul className={estilos["lista"]}>
            {cuenta.cargos.map((c) => (
              <Fila key={c.id} titulo={c.titulo} detalle={c.detalle} importe={c.importe} />
            ))}
          </ul>
        )}
        <p className={estilos["renglon"]}>
          <strong>{cuenta.saldo.rotulo}</strong>
          <strong>{cuenta.saldo.importe}</strong>
        </p>
      </section>
      {cuenta.noches.filas.length === 0 ? null : (
        <section aria-labelledby="cuenta-noches" className={estilos["seccion"]}>
          <h2 id="cuenta-noches" className={estilos["subtitulo"]}>
            {cuenta.noches.titulo}
          </h2>
          <ul className={estilos["lista"]}>
            {cuenta.noches.filas.map((n) => (
              <Fila key={n.id} titulo={n.titulo} detalle={n.detalle} importe={n.importe} />
            ))}
          </ul>
          {pasar === undefined ? null : (
            <BotonDePasarNoches texto={cuenta.pasar} accion={pasar.accion} motivo={pasar.motivo} />
          )}
        </section>
      )}
      <EnlaceDeAccion variante="secundaria" href={cuenta.volver.href}>
        {cuenta.volver.texto}
      </EnlaceDeAccion>
    </div>
  );
}
