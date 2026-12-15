import "server-only";
import {
  CAMPOS_DE_LA_TARJETA,
  OPCIONALES_DE_LA_TARJETA,
  nombreDeCampo,
  posicionDelCampo,
} from "../ui/plantillas/reservas/tarjetas-de-cargar-reserva";
import { textoDe } from "./formularios-de-caja";

/**
 * Del formulario de «Cargar reserva» al pedido crudo que lee la composición (`leerElPedidoDeCrearReserva`). Pura: sin servidor ni base. Del formulario solo se leen los campos que declara esta lista,
 * por nombre; todo lo demás que mande el navegador (la sucursal, la empresa, la persona, un id) no se mira. La clave de creación y el id de cada estadía los pone la página (se ligan con `.bind`):
 * la habitación de la posición `k` lleva el id `estadiaIds[k]`, así que un doble clic o un reintento mandan el MISMO pedido. Un campo opcional vacío es un campo ausente.
 * Chequeo: `test/web/pedido-de-reserva.test.ts`.
 */

const CAMPOS_OPCIONALES_DEL_HUESPED = [
  "telefono",
  "email",
  "documentoTipo",
  "documentoNumero",
] as const;

/** Las posiciones de las tarjetas que mandó el formulario, de menor a mayor y sin repetir. */
function posicionesDe(datos: FormData): number[] {
  const posiciones = new Set<number>();
  for (const nombre of datos.keys()) {
    const posicion = posicionDelCampo(nombre);
    if (posicion !== null) posiciones.add(posicion);
  }
  return [...posiciones].sort((a, b) => a - b);
}

export function pedidoDeLaReserva(
  reservaId: string,
  estadiaIds: readonly string[],
  datos: FormData,
): Record<string, unknown> {
  const pedido: Record<string, unknown> = {
    claveDeCreacion: reservaId,
    titular: textoDe(datos, "titular"),
  };
  for (const campo of CAMPOS_OPCIONALES_DEL_HUESPED) {
    const valor = textoDe(datos, campo);
    if (valor !== "") pedido[campo] = valor;
  }
  const nota = textoDe(datos, "nota");
  if (nota !== "") pedido["nota"] = nota;
  pedido["habitaciones"] = posicionesDe(datos).map((posicion, k) => {
    const habitacion: Record<string, unknown> = { id: estadiaIds[k] };
    for (const campo of CAMPOS_DE_LA_TARJETA) {
      const valor = textoDe(datos, nombreDeCampo(posicion, campo));
      if (valor !== "" || !OPCIONALES_DE_LA_TARJETA.includes(campo)) habitacion[campo] = valor;
    }
    return habitacion;
  });
  return pedido;
}
