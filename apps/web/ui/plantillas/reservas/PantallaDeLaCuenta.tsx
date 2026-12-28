import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { VolverConPalabra } from "../../componentes/VolverConPalabra";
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
      <span>{titulo}</span>
      <span className={estilos["importe"]}>{importe}</span>
      {detalle === null ? null : <span className={estilos["detalle"]}>{detalle}</span>}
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
      <VolverConPalabra href={cuenta.volver} />
      <p className={estilos["suave"]}>{cuenta.encabezado}</p>
      {cuenta.aviso === null ? null : cuenta.aviso.href === null ? (
        <p className={estilos["suave"]}>{cuenta.aviso.texto}</p>
      ) : (
        <EnlaceDeAccion variante="secundaria" href={cuenta.aviso.href}>
          {cuenta.aviso.texto}
        </EnlaceDeAccion>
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
          <strong className={estilos["importe"]}>{cuenta.saldo.importe}</strong>
        </p>
        {cuenta.sinPasar === null ? null : <p className={estilos["suave"]}>{cuenta.sinPasar}</p>}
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
          {cuenta.bloqueo !== null ? (
            <>
              <BotonDePasarNoches
                texto={cuenta.pasar}
                accion={undefined}
                motivo={cuenta.bloqueo.motivo}
              />
              {cuenta.bloqueo.acceso === null ? null : (
                <EnlaceDeAccion variante="secundaria" href={cuenta.bloqueo.acceso.href}>
                  {cuenta.bloqueo.acceso.texto}
                </EnlaceDeAccion>
              )}
            </>
          ) : pasar === undefined ? null : (
            <BotonDePasarNoches texto={cuenta.pasar} accion={pasar.accion} motivo={pasar.motivo} />
          )}
        </section>
      )}
    </div>
  );
}
