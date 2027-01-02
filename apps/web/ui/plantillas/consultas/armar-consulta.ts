import { hoyEnArgentina } from "../../../../../src/primitivas/tiempo/fecha-civil-hasta-hoy";
import { fechaYHoraParaMostrar } from "../../../../../src/primitivas/tiempo/instante-para-mostrar";
import type { FichaDeConsulta } from "./PantallaDeLaConsulta";

/** Lo que de una consulta hace falta para dibujarla. */
type ConsultaLeida = Readonly<
  Omit<FichaDeConsulta, "recibidaEl" | "sucursal" | "entradaPasada"> & {
    sucursalId: string;
    recibidaEn: Date;
  }
>;

/** De lo que da el servidor a lo que se dibuja. «Hoy» es el de Argentina. */
export function armarConsulta(
  c: ConsultaLeida,
  sucursales: readonly Readonly<{ id: string; nombre: string }>[],
  ahora: Date,
): FichaDeConsulta {
  const hoy = hoyEnArgentina(ahora);
  const abierta = c.estado === "NUEVA" || c.estado === "EN_SEGUIMIENTO";
  return {
    id: c.id,
    nombre: c.nombre,
    telefono: c.telefono,
    email: c.email,
    mensaje: c.mensaje,
    motivoDeDescarte: c.motivoDeDescarte,
    entrada: c.entrada,
    salida: c.salida,
    adultos: c.adultos,
    menores: c.menores,
    estado: c.estado,
    recibidaEl: fechaYHoraParaMostrar(c.recibidaEn.toISOString()),
    sucursal:
      sucursales.length > 1
        ? (sucursales.find((s) => s.id === c.sucursalId)?.nombre ?? null)
        : null,
    entradaPasada: abierta && hoy.ok && c.entrada < hoy.valor,
  };
}
