import type { ReactNode } from "react";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { BotonDePasarNoches } from "./BotonDePasarNoches.cliente";
import { VolverALaReserva } from "./VolverALaReserva.cliente";
import type { CuentaArmada, RenglonArmado } from "./modelo-de-la-cuenta";
import { LineasDelFolio } from "./LineasDelFolio";
import type { LineaArmada } from "./modelo-del-folio";
import estilos from "./Reserva.module.css";

function Filas({
  renglones,
  clase,
  accion,
}: Readonly<{
  renglones: readonly RenglonArmado[];
  clase?: string | undefined;
  /** Lo que acompaña a un renglón (anular una seña). */
  accion?: ((id: string) => ReactNode) | undefined;
}>) {
  if (renglones.length === 0) return null;
  return (
    <ul className={`${estilos["lista"] ?? ""} ${clase ?? ""}`}>
      {renglones.map((r) => (
        <li key={r.id} className={estilos["renglon"]}>
          <span>{r.fecha}</span>
          <span className={estilos["importe"]}>{r.importe}</span>
          {r.descripcion === "" ? null : r.href === undefined ? (
            <span className={estilos["detalle"]}>{r.descripcion}</span>
          ) : (
            <a className={estilos["detalle"]} href={r.href}>
              {r.descripcion}
            </a>
          )}
          {r.desde === null ? null : <span className={estilos["detalle"]}>{r.desde}</span>}
          {accion === undefined ? null : accion(r.id)}
        </li>
      ))}
    </ul>
  );
}

/**
 * «Cuenta de la estadía»: UNA lista de lo que se compró (lo que ya está en la cuenta y las noches sin pasar), con su botón pegado a las noches que pasa, y UN saldo al final, que calcula el servidor. No
 * cobra ni cambia precios. `pasar` falta cuando no hay nada que pasar hoy. Sin estado ni hooks: es una página de servidor (la hoja de anular una seña la trae quien la llama).
 */
export function PantallaDeLaCuenta({
  cuenta,
  pasar,
  anular,
  devolver,
  resolver,
  folio = null,
}: Readonly<{
  cuenta: CuentaArmada;
  pasar?: Readonly<{ accion: AccionDeFormulario | undefined; motivo: string | null }> | undefined;
  /** «Anular» de cada seña que todavía se puede anular; ausente: no se ofrece. */
  anular?: ((cobroId: string) => ReactNode) | undefined;
  /** «Devolver» de cada seña con algo sin devolver; ausente: no se ofrece. */
  devolver?: ((cobroId: string, junto: ReactNode) => ReactNode) | undefined;
  /** «Retener», «Dejar a favor del cliente» y anular lo resuelto, de la seña de una cancelada; ausente: no se ofrece. */
  resolver?: ((cobroId: string) => ReactNode) | undefined;
  /** Con algo a cuenta, los motivos del folio van en lugar del saldo. */
  folio?: readonly LineaArmada[] | null | undefined;
}>) {
  const { ahora, despues } = cuenta.noches;
  const conNoches = ahora.length + despues.length > 0;
  return (
    <div className={estilos["raiz"]}>
      <VolverALaReserva href={cuenta.volver} />
      <div>
        <p className={estilos["encabezado"]}>{cuenta.encabezado.quien}</p>
        <p className={estilos["suave"]}>{cuenta.encabezado.fechas}</p>
      </div>
      {cuenta.aviso === null ? null : cuenta.aviso.href === null ? (
        <p className={estilos["suave"]}>{cuenta.aviso.texto}</p>
      ) : (
        <EnlaceDeAccion variante="secundaria" href={cuenta.aviso.href}>
          {cuenta.aviso.texto}
        </EnlaceDeAccion>
      )}
      <section aria-label={cuenta.titulo} className={estilos["seccion"]}>
        {cuenta.cargos.length === 0 && !conNoches ? (
          <p className={estilos["suave"]}>{cuenta.sinCargos}</p>
        ) : null}
        <Filas renglones={cuenta.cargos} />
        {conNoches ? <h2 className={estilos["subtitulo"]}>{cuenta.noches.titulo}</h2> : null}
        <Filas renglones={ahora} clase={estilos["ahora"]} />
        {cuenta.bloqueo !== null ? (
          <>
            <Filas renglones={despues} clase={estilos["despues"]} />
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
        ) : (
          <>
            {pasar === undefined ? null : (
              <BotonDePasarNoches
                texto={cuenta.pasar}
                accion={pasar.accion}
                motivo={pasar.motivo}
              />
            )}
            <Filas
              renglones={despues}
              clase={[estilos["despues"], ahora.length > 0 ? estilos["separadas"] : ""].join(" ")}
            />
          </>
        )}
      </section>
      {cuenta.sinPrecio === null ? null : (
        <div className={estilos["seccion"]}>
          <p className={estilos["suave"]}>{cuenta.sinPrecio.texto}</p>
          {cuenta.sinPrecio.poner === null ? null : cuenta.sinPrecio.poner.href === null ? (
            <BotonDePasarNoches
              texto={cuenta.sinPrecio.poner.texto}
              accion={undefined}
              motivo={cuenta.sinPrecio.poner.motivo}
            />
          ) : (
            <>
              {cuenta.sinPrecio.poner.motivo === null ? null : (
                <p className={estilos["suave"]}>{cuenta.sinPrecio.poner.motivo}</p>
              )}
              <EnlaceDeAccion variante="secundaria" href={cuenta.sinPrecio.poner.href}>
                {cuenta.sinPrecio.poner.texto}
              </EnlaceDeAccion>
            </>
          )}
        </div>
      )}
      {cuenta.cobros === null ? null : (
        <section aria-label={cuenta.cobros.titulo} className={estilos["seccion"]}>
          <h2 className={estilos["subtitulo"]}>{cuenta.cobros.titulo}</h2>
          <Filas
            renglones={cuenta.cobros.renglones}
            accion={(id) => (
              <>
                {devolver === undefined ? anular?.(id) : devolver(id, anular?.(id))}
                {resolver?.(id)}
              </>
            )}
          />
        </section>
      )}
      {cuenta.facturar === null ? null : (
        <EnlaceDeAccion variante="secundaria" href={cuenta.facturar.href}>
          {cuenta.facturar.texto}
        </EnlaceDeAccion>
      )}
      {folio === null ? (
        <p className={estilos["saldo"]}>
          <strong>{cuenta.saldo.rotulo}</strong>
          <strong className={estilos["importe"]}>{cuenta.saldo.importe}</strong>
        </p>
      ) : (
        <LineasDelFolio lineas={folio} />
      )}
    </div>
  );
}
