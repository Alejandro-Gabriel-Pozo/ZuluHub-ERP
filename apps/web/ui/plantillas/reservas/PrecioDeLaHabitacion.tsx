import { BotonesDeLaNoche, type AccionesDeLaNoche } from "./VentanasDelPrecio.cliente";
import type { PrecioDeLaTarjeta } from "./vista-de-la-reserva";
import estilos from "./Reserva.module.css";

/** El precio de una habitación en la ficha (DEC-RES-082): cada noche con su importe y lo que se puede hacer con ella, y el total. `acciones` va por noche (`AAAA-MM-DD`). */
export function PrecioDeLaHabitacion({
  titulo,
  precio,
  acciones,
}: Readonly<{
  /** «Habitación 101»: el título de cada ventana lo lleva. */
  titulo: string;
  precio: PrecioDeLaTarjeta;
  acciones: Readonly<Record<string, AccionesDeLaNoche>>;
}>) {
  const hayBotones = precio.noches.some((n) => n.editar || n.quitar || n.copiar || n.cortesia);
  return (
    <table className={estilos["precio"]}>
      <caption>{precio.titulo}</caption>
      <tbody>
        {precio.noches.map((n) => (
          <tr key={n.noche}>
            <th scope="row">{n.fecha}</th>
            <td>{n.importe}</td>
            {!hayBotones ? null : (
              <td>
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
      <tfoot>
        <tr>
          <th scope="row">{precio.total.rotulo}</th>
          <td>{precio.total.importe}</td>
          {!hayBotones ? null : <td />}
        </tr>
      </tfoot>
    </table>
  );
}
