import { formatearImporte } from "../../patrones/formato-fiscal";
import { nombreDeLaLinea, type HojaDeDevolver } from "./modelo-de-devolver";
import estilos from "./TicketsDelDia.module.css";

/** Por qué medio salió la plata de UNA devolución: con un solo medio, su nombre (el importe es el de arriba); con varios, un renglón por medio con su importe. */
export function MediosDeUnaDevolucion({
  porMedio,
}: Readonly<{ porMedio: HojaDeDevolver["devoluciones"][number]["porMedio"] }>) {
  return porMedio.map((l) => (
    <span
      key={`${l.medioTipo}:${l.medioNombre ?? ""}:${l.cuentaNombre ?? ""}`}
      className={estilos["detalle"]}
      data-medio-de-la-devolucion
    >
      {porMedio.length === 1
        ? nombreDeLaLinea(l)
        : `${nombreDeLaLinea(l)} · ${formatearImporte(l.importe.monto)}`}
    </span>
  ));
}
