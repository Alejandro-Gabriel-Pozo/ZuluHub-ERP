import type { ReactNode } from "react";
import { Aviso } from "../../componentes/Aviso";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { BotonDePasarNoches } from "./BotonDePasarNoches.cliente";
import { VentanaDeVincularLaFicha } from "./VentanaDeVincularLaFicha.cliente";
import {
  AccionesDeLaHabitacion,
  ConsumosDeLaHabitacion,
  type AccionesLigadas,
} from "./AccionesDeLaHabitacion.cliente";
import { LineasDelFolio } from "./LineasDelFolio";
import { PrecioDeLaHabitacion } from "./PrecioDeLaHabitacion";
import type { AccionesDeLaNoche } from "./VentanasDelPrecio.cliente";
import type { ReservaArmada, VerElReparto } from "./vista-de-la-reserva";
import {
  BotonesDeModificar,
  type AccionesDeModificar,
} from "./VentanasDeModificarLaHabitacion.cliente";
import estilos from "./Reserva.module.css";

/**
 * «Reserva» (maqueta v1 del dueño, DEC-RES-046): el huésped y una tarjeta por habitación con su estado y las acciones de recepción que el estado y el permiso permiten. Del dinero, solo el precio por noche y el total (DEC-RES-082). El `h1` (con el
 * número) lo pone el armazón. Cada habitación abierta suma «Editar», «Reprogramar», «Cambiar producto» y «Vincular cliente» (DEC-RES-049), cada uno solo con su permiso. Si el huésped ya se alojó antes, un aviso con «Crear cliente a partir de este huésped» (solo con los permisos y si falta vincular; DEC-RES-048). Sin textos propios: todos llegan resueltos. `acciones` trae, por estadía, las acciones de servidor ya ligadas por la página.
 */
export function PantallaDeLaReserva({
  reserva,
  acciones,
  consumos = {},
  motivoDeConsumos,
  motivoDeCompletar,
  modificar = {},
  precios = {},
  poner = {},
  repartos = {},
  vincularFicha,
  agencia,
}: Readonly<{
  reserva: ReservaArmada;
  acciones: Readonly<Record<string, AccionesLigadas>>;
  /** Por estadía, la acción de cambiar el «sí o no» de consumos ya ligada; solo si la persona puede en ese sentido. */
  consumos?: Readonly<Record<string, AccionDeFormulario>> | undefined;
  /** Por qué esta persona no puede volver a prender el «sí o no» (qué permiso pedir). */
  motivoDeConsumos?: string | null | undefined;
  /** Por qué esta persona no puede completar el documento del cliente. */
  motivoDeCompletar?: string | null | undefined;
  /** Por estadía, las acciones de modificar ya ligadas con la estadía y la versión que se ve (DEC-RES-049). */
  modificar?: Readonly<Record<string, AccionesDeModificar>>;
  /** Por estadía y noche, las acciones del precio ya ligadas. */
  precios?: Readonly<Record<string, Readonly<Record<string, AccionesDeLaNoche>>>>;
  /** Por estadía, «Poner precio» ya ligada. */
  poner?: Readonly<Record<string, AccionDeFormulario>>;
  /** El reparto de un total a mano, por estadía. */
  repartos?: Readonly<Record<string, VerElReparto>>;
  /** Vincular con la ficha que ya tiene el documento, ya ligada. */
  vincularFicha?: AccionDeFormulario | undefined;
  /** El bloque «Agencia» (módulo aparte, DEC-RES-221); sin el módulo o sin permiso no viene y la ficha queda igual. */
  agencia?: ReactNode;
}>) {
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
            {reserva.aviso.detalle === undefined ? null : <p>{reserva.aviso.detalle}</p>}
          </Aviso>
        )}
        {reserva.ficha?.tipo === "DESACTIVADA" ? (
          <p className={estilos["suave"]}>{reserva.ficha.texto}</p>
        ) : null}
        {reserva.ficha?.tipo !== "VINCULAR" || vincularFicha === undefined ? null : (
          <div className={estilos["acciones"]}>
            <VentanaDeVincularLaFicha ficha={reserva.ficha} accion={vincularFicha} />
          </div>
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
              {t.titular === null ? null : <p className={estilos["suave"]}>{t.titular}</p>}
              {t.cliente === null ? null : <p className={estilos["suave"]}>{t.cliente}</p>}
              {t.precio === null ? null : (
                <PrecioDeLaHabitacion
                  titulo={t.titulo}
                  precio={t.precio}
                  acciones={precios[t.id] ?? {}}
                  alPoner={poner[t.id]}
                  verElReparto={repartos[t.id]}
                />
              )}
              {t.folio == null ? null : <LineasDelFolio lineas={t.folio} />}
              {t.avisoDeSalida == null ? null : <p>{t.avisoDeSalida}</p>}
              {t.botones.length === 0 ? null : (
                <AccionesDeLaHabitacion
                  titulo={t.titulo}
                  botones={t.botones}
                  acciones={acciones[t.id] ?? {}}
                  ventana={reserva.ventana}
                />
              )}
              {t.cobro == null ? null : t.cobro.href === null ? (
                <BotonDePasarNoches
                  texto={t.cobro.texto}
                  accion={undefined}
                  motivo={t.cobro.motivo}
                />
              ) : (
                <EnlaceDeAccion variante="secundaria" href={t.cobro.href}>
                  {t.cobro.texto}
                </EnlaceDeAccion>
              )}
              {t.cargar == null ? null : t.cargar.href === null ? (
                <BotonDePasarNoches
                  texto={t.cargar.texto}
                  accion={undefined}
                  motivo={t.cargar.motivo}
                />
              ) : (
                <EnlaceDeAccion variante="secundaria" href={t.cargar.href}>
                  {t.cargar.texto}
                </EnlaceDeAccion>
              )}
              {t.cuenta?.aviso == null ? null : <p>{t.cuenta.aviso}</p>}
              {t.cuenta == null ? null : (
                <EnlaceDeAccion variante="secundaria" href={t.cuenta.href}>
                  {t.cuenta.texto}
                </EnlaceDeAccion>
              )}
              {t.consumos == null ? null : (
                <ConsumosDeLaHabitacion
                  consumos={t.consumos}
                  accion={consumos[t.id]}
                  motivo={motivoDeConsumos}
                  motivoDeCompletar={motivoDeCompletar}
                />
              )}
              {Object.values(t.modificar).every((parte) => parte === null) ? null : (
                <div className={estilos["acciones"]}>
                  <BotonesDeModificar
                    titulo={t.titulo}
                    modificar={t.modificar}
                    acciones={modificar[t.id] ?? {}}
                    textos={reserva.modificar}
                  />
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>
      {agencia}
    </div>
  );
}
