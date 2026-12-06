import { Insignia } from "../../componentes/Insignia";
import { Pila } from "../../primitivas/Pila";
import { Texto } from "../../primitivas/Texto";
import type { TextosDeAnonimizar } from "./textos-de-anonimizar";

export type PropsDeVistaDePersonaAnonimizada = Readonly<{ textos: TextosDeAnonimizar }>;

/**
 * Cómo se ve una persona ya anonimizada (DEC-CLI-001, 06/12/2026; maqueta `directorio-anonimizar-una-persona.html`, estado «hecha»): el estado «Anonimizada», que sus datos personales ya no están
 * y que los comprobantes ya emitidos se conservan. No muestra ningún dato de la persona (no los hay) y no ofrece editar nada: anonimizar no se deshace.
 */
export function VistaDePersonaAnonimizada({ textos }: PropsDeVistaDePersonaAnonimizada) {
  return (
    <Pila separacion={3}>
      <Insignia tono="neutro">{textos.hechaEstado}</Insignia>
      <Texto>{`${textos.hechaDatosPersonales}: ${textos.hechaEliminados}`}</Texto>
      <Texto variante="suave">{textos.hechaComprobantes}</Texto>
    </Pila>
  );
}
