import type { ReactNode } from "react";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { Insignia } from "../../componentes/Insignia";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import type { ListaDeHabitacionesArmada } from "./modelo-de-habitaciones";
import type { PestanasArmadas } from "./modelo-de-reservas";
import { PestanasDeReservas } from "./PestanasDeReservas";
import estilos from "./Reservas.module.css";
import { RUTA_DE_TIPOS_DE_HABITACION } from "./rutas-de-reservas";
import { VentanaDeArmadosDeLaHabitacion } from "./VentanaDeArmadosDeLaHabitacion.cliente";
import {
  VentanaDeBaja,
  VentanaDeCambioDeTipo,
  VentanaDeHabitacion,
  VentanaDeReactivar,
} from "./VentanasDeHabitaciones.cliente";

type AccionesDeHabitaciones = Readonly<{
  crear: (clave: string) => AccionDeFormulario;
  editar: (habitacionId: string, version: number) => AccionDeFormulario;
  cambiarTipo: (clave: string, habitacionId: string) => AccionDeFormulario;
  darDeBaja: (habitacionId: string, version: number) => AccionDeFormulario;
  reactivar: (habitacionId: string, version: number) => AccionDeFormulario;
  definirArmados: (habitacionId: string) => AccionDeFormulario;
}>;

export type PropsDePantallaDeHabitaciones = Readonly<{
  lista: ListaDeHabitacionesArmada | null;
  acciones: AccionesDeHabitaciones;
  nuevaClave: () => string;
  /** Las pestañas de Reservas (`armarLasPestanas`); `null` si no hay adónde cambiar. */
  pestanas?: PestanasArmadas | null;
  error?: ReactNode;
}>;

/**
 * «Habitaciones» (PR-RES-1; maqueta aprobada, DEC-RES-030): todas las habitaciones de la sucursal, también las dadas de baja, con su tipo de hoy y sus horas; debajo, un cambio de tipo o una
 * baja cargados para más adelante. Sin tipos activos, en lugar de «Agregar habitación» va el enlace a «Tipos de habitación». Cada botón sale solo con su acción. Con los armados a la vista, cada habitación dice cuáles admite y, con la acción de editar, lleva el botón «Armados» (DEC-RES-040). Sin textos propios.
 */
export function PantallaDeHabitaciones({
  lista,
  acciones,
  nuevaClave,
  pestanas = null,
  error,
}: PropsDePantallaDeHabitaciones) {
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
          <VentanaDeHabitacion
            key={claveDeAlta}
            abrir={lista.agregar.texto}
            titulo={lista.agregar.texto}
            accion={acciones.crear(claveDeAlta)}
            textos={textos}
            nombre=""
            horaEntrada={lista.agregar.horaEntrada}
            horaSalida={lista.agregar.horaSalida}
            tipos={lista.tiposActivos}
            primaria
          />
        </div>
      )}
      {lista.irATipos === null ? null : (
        <div>
          <EnlaceDeAccion href={RUTA_DE_TIPOS_DE_HABITACION}>{lista.irATipos.texto}</EnlaceDeAccion>
        </div>
      )}
      <ul className={estilos["lista"]}>
        {lista.filas.map((fila) => {
          const claveDeCambio = nuevaClave();
          const conAcciones =
            fila.editar !== null ||
            fila.cambiarTipo !== null ||
            fila.armados !== null ||
            fila.darDeBaja !== null ||
            fila.reactivar !== null;
          return (
            <li key={fila.id} className={estilos["fila"]}>
              <div className={estilos["cabecera"]}>
                <span>{fila.nombre}</span>
                {fila.marca === null ? null : <Insignia tono="neutro">{fila.marca}</Insignia>}
              </div>
              <p className={estilos["detalle"]}>{fila.detalle}</p>
              {fila.proximoTipo === null ? null : (
                <p className={estilos["detalle"]}>{fila.proximoTipo}</p>
              )}
              {fila.bajaProgramada === null ? null : (
                <p className={estilos["detalle"]}>{fila.bajaProgramada}</p>
              )}
              {fila.armadosAdmitidos === null ? null : (
                <p className={estilos["detalle"]}>{fila.armadosAdmitidos}</p>
              )}
              {conAcciones ? (
                <div className={estilos["acciones"]}>
                  {fila.editar === null ? null : (
                    <VentanaDeHabitacion
                      key={`editar-${String(fila.version)}`}
                      abrir={fila.editar.texto}
                      titulo={fila.editar.titulo}
                      accion={acciones.editar(fila.id, fila.version)}
                      textos={textos}
                      nombre={fila.editar.nombre}
                      horaEntrada={fila.editar.horaEntrada}
                      horaSalida={fila.editar.horaSalida}
                      tipos={null}
                    />
                  )}
                  {fila.cambiarTipo === null ? null : (
                    <VentanaDeCambioDeTipo
                      key={claveDeCambio}
                      abrir={fila.cambiarTipo.texto}
                      titulo={fila.cambiarTipo.titulo}
                      accion={acciones.cambiarTipo(claveDeCambio, fila.id)}
                      textos={textos}
                      tipos={fila.cambiarTipo.opciones}
                      minimo={lista.hoy}
                    />
                  )}
                  {fila.armados === null ? null : (
                    <VentanaDeArmadosDeLaHabitacion
                      key={`armados-${fila.armados.elegidos.join(",")}`}
                      abrir={fila.armados.texto}
                      titulo={fila.armados.titulo}
                      grupo={fila.armados.grupo}
                      accion={acciones.definirArmados(fila.id)}
                      textos={textos}
                      opciones={fila.armados.opciones}
                      elegidos={fila.armados.elegidos}
                    />
                  )}
                  {fila.darDeBaja === null ? null : (
                    <VentanaDeBaja
                      key={`baja-${String(fila.version)}`}
                      abrir={fila.darDeBaja.texto}
                      titulo={fila.darDeBaja.titulo}
                      accion={acciones.darDeBaja(fila.id, fila.version)}
                      textos={textos}
                      minimo={lista.minimoDeBaja}
                    />
                  )}
                  {fila.reactivar === null ? null : (
                    <VentanaDeReactivar
                      key={`reactivar-${String(fila.version)}`}
                      abrir={fila.reactivar.texto}
                      titulo={fila.reactivar.titulo}
                      detalle={fila.reactivar.detalle}
                      accion={acciones.reactivar(fila.id, fila.version)}
                      textos={textos}
                    />
                  )}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
