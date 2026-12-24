import { finDelDiaEnArgentina } from "../condicion-del-periodo";

/** El nodo que tenía un producto al terminar el día de negocio `AAAA-MM-DD` (hora de Argentina): la última clasificación que empezó hasta entonces; `undefined` si no tenía ninguna. */
export function nodoVigenteAlDia<N>(
  clasificaciones: readonly Readonly<{ vigenteDesde: Date; nodo: N }>[],
  fechaNegocio: string,
): N | undefined {
  const corte = finDelDiaEnArgentina(fechaNegocio).getTime();
  return clasificaciones
    .filter((c) => c.vigenteDesde.getTime() <= corte)
    .sort((a, b) => b.vigenteDesde.getTime() - a.vigenteDesde.getTime())[0]?.nodo;
}
