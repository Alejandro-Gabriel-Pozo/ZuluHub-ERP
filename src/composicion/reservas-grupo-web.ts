import { z } from "zod";
import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import { identificador, leer } from "./entradas-de-facturacion-lectura";
import { DIGITOS, FECHA } from "./entradas-de-reservas";
import { accionDeReservas } from "./errores-de-reservas";
import type { DependenciasDeReservasWeb } from "./reservas-web-listas";

/**
 * El consejo para un grupo en «Cargar reserva» y en «Editar»: si no entra en la habitación elegida y qué tipos libres hay. Es una LECTURA: no escribe ni audita. El permiso es de la consulta
 * (`habitaciones.ver`); la empresa y la sucursal las pone el servidor y sale solo lo de la lista.
 */

const FORMA_DEL_PEDIDO = z.object({
  habitacionId: identificador,
  entrada: FECHA,
  salida: FECHA,
  adultos: DIGITOS,
  menores: DIGITOS,
});

export type TipoAconsejado = Readonly<{
  tipoId: string;
  nombre: string;
  maximoAdultos: number;
  maximoMenores: number;
  plazas: number;
  habitacionesLibres: readonly string[];
  habitacionesNecesarias: number | null;
}>;

export type ConsejoDelGrupo = Readonly<{
  exceso: Readonly<{
    nombre: string;
    maximoAdultos: number;
    maximoMenores: number;
    plazas: number;
  }> | null;
  /** En orden de conveniencia; `null` si el rango es demasiado largo para mirar la disponibilidad. */
  tipos: readonly TipoAconsejado[] | null;
}>;

const leerElPedido = (
  crudo: unknown,
): Resultado<z.output<typeof FORMA_DEL_PEDIDO>, "PEDIDO_INVALIDO"> => {
  const forma = leer(FORMA_DEL_PEDIDO, crudo);
  return forma.ok ? ok(forma.valor) : err("PEDIDO_INVALIDO");
};

export function verElConsejoDelGrupo(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<ConsejoDelGrupo>> {
  return accionDeReservas(
    d.respuesta,
    sucursalId,
    crudo,
    leerElPedido,
    (p) =>
      d.consultas().tiposParaElGrupo(contexto, {
        sucursalId,
        habitacionId: p.habitacionId,
        entrada: p.entrada,
        salida: p.salida,
        adultos: Number(p.adultos),
        menores: Number(p.menores),
      }),
    (s): ConsejoDelGrupo => ({
      exceso:
        s.exceso === null
          ? null
          : {
              nombre: s.exceso.nombre,
              maximoAdultos: s.exceso.maximoAdultos,
              maximoMenores: s.exceso.maximoMenores,
              plazas: s.exceso.plazas,
            },
      tipos:
        s.tipos === null
          ? null
          : s.tipos.map((t) => ({
              tipoId: t.tipoId,
              nombre: t.nombre,
              maximoAdultos: t.topes.maximoAdultos,
              maximoMenores: t.topes.maximoMenores,
              plazas: t.topes.plazas,
              habitacionesLibres: t.habitacionesLibres,
              habitacionesNecesarias: t.habitacionesNecesarias,
            })),
    }),
  );
}
