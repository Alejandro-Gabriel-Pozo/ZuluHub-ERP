import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { ROL } from "../cuenta-corriente/roles-de-tabla";
import { BotonesDeLaNoche, type AccionesDeLaNoche } from "./VentanasDelPrecio.cliente";
import { VentanaDePonerPrecio } from "./VentanaDePonerPrecio.cliente";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import type { PrecioDeLaTarjeta, VerElReparto } from "./vista-de-la-reserva";
import estilos from "./Reserva.module.css";

/** El precio de una habitación en la ficha (DEC-RES-082): cada noche con su importe y lo que se puede hacer con ella, y el total. `acciones` va por noche (`AAAA-MM-DD`). */
export function PrecioDeLaHabitacion({
  titulo,
  precio,
  acciones,
  alPoner,
  verElReparto,
}: Readonly<{
  /** «Habitación 101»: el título de cada ventana lo lleva. */
  titulo: string;
  precio: PrecioDeLaTarjeta;
  acciones: Readonly<Record<string, AccionesDeLaNoche>>;
  /** «Poner precio», ya ligada. */
  alPoner?: AccionDeFormulario | undefined;
  /** El reparto de un total a mano, ya ligado a la estadía. */
  verElReparto?: VerElReparto | undefined;
}>) {
  const hayBotones = precio.noches.some((n) => n.editar || n.quitar || n.copiar || n.cortesia);
  const { poner } = precio;
  const tabla = (
    <table {...ROL.tabla} className={estilos["precio"]}>
      <caption>{precio.titulo}</caption>
      <tbody {...ROL.grupo}>
        {precio.noches.map((n) => (
          <tr {...ROL.fila} key={n.noche}>
            <th {...ROL.encabezadoDeFila} scope="row">
              {n.fecha}
            </th>
            <td {...ROL.celda}>{n.importe}</td>
            {!hayBotones ? null : (
              <td {...ROL.celda}>
                <div className={estilos["acciones"]}>
                  <BotonesDeLaNoche
                    titulo={titulo}
                    noche={n}
                    acciones={acciones[n.noche] ?? {}}
                    textos={precio.textos}
                  />
                </div>
              </td>
            )}
          </tr>
        ))}
      </tbody>
      <tfoot {...ROL.grupo}>
        <tr {...ROL.fila}>
          <th {...ROL.encabezadoDeFila} scope="row">
            {precio.total.rotulo}
          </th>
          <td {...ROL.celda}>{precio.total.importe}</td>
          {!hayBotones ? null : <td {...ROL.celda} />}
        </tr>
      </tfoot>
    </table>
  );
  return (
    <>
      {tabla}
      {poner?.tipo === "AVISO" ? <p className={estilos["suave"]}>{poner.aviso}</p> : null}
      {poner?.tipo === "AVISO" && poner.enlace !== undefined ? (
        <EnlaceDeAccion variante="secundaria" href={poner.enlace.href}>
          {poner.enlace.texto}
        </EnlaceDeAccion>
      ) : null}
      {poner?.tipo !== "VENTANA" || alPoner === undefined || verElReparto === undefined ? null : (
        <div className={estilos["acciones"]}>
          <VentanaDePonerPrecio
            titulo={titulo}
            poner={poner}
            accion={alPoner}
            textos={precio.textos}
            verElReparto={verElReparto}
          />
        </div>
      )}
    </>
  );
}
