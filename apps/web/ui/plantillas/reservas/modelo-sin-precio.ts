import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { fechaParaMostrar } from "../../../../../src/primitivas/tiempo/fecha-para-mostrar";
import { civil } from "./fechas-del-calendario";
import { rutaDeLaReserva } from "./rutas-de-reservas";

/** Lo que dibuja «Sin precio»: una fila por habitación a la que le falta el precio de alguna noche. Solo da formato. Sin textos nuevos. */
export type SinPrecioArmadas = Readonly<{
  titulo: string;
  columnas: Readonly<{ habitacion: string; titular: string; entrada: string; salida: string }>;
  vacio: string | null;
  verReserva: string;
  filas: readonly Readonly<{
    clave: string;
    href: string;
    habitacion: string;
    titular: string;
    entrada: string;
    salida: string;
  }>[];
}>;

export function armarLasSinPrecio(
  datos: Readonly<{
    filas: readonly Readonly<{
      estadiaId: string;
      reservaId: string;
      habitacion: string;
      titular: string;
      entrada: string;
      salida: string;
    }>[];
  }>,
  d: DiccionarioResuelto = {},
): SinPrecioArmadas {
  return {
    titulo: texto(d, "catalogo.precio.sin_precio"),
    columnas: {
      habitacion: texto(d, "reservas.calendario.habitacion"),
      titular: texto(d, "fiscal.pantalla.config_cert_titular"),
      entrada: texto(d, "stock.accion.entrada"),
      salida: texto(d, "stock.accion.salida"),
    },
    vacio: datos.filas.length === 0 ? texto(d, "catalogo.lista.sin_resultados") : null,
    verReserva: texto(d, "reservas.reserva.ver_reserva"),
    filas: datos.filas.map((f) => ({
      clave: f.estadiaId,
      href: rutaDeLaReserva(f.reservaId),
      habitacion: f.habitacion,
      titular: f.titular,
      entrada: fechaParaMostrar(civil(f.entrada)),
      salida: fechaParaMostrar(civil(f.salida)),
    })),
  };
}
