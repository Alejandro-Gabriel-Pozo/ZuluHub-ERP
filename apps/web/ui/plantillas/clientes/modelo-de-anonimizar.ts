import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";
import type { TextosDeAnonimizar } from "./textos-de-anonimizar";

/**
 * El modelo de vista de «Anonimizar» una persona (DEC-CLI-001, 06/12/2026): puro, sin React ni servidor. La UI no importa `src/modulos`: los motivos de anonimización y de impedimento
 * llegan de la página (que los lee de la lista cerrada del dominio) y acá solo se les pone su texto aprobado.
 *
 *  - **Los motivos del pedido** salen de la lista cerrada que manda la página; uno que no tenga texto no se ofrece (no se inventa un texto).
 *  - **Un mensaje por motivo de impedimento**, sin repetir y sin datos de la persona ni de la operación; ningún código interno llega a la vista. Un motivo que no se conoce se muestra
 *    como «Tiene operaciones pendientes.» (el texto genérico aprobado): nunca como el código.
 *  - **El botón solo se ofrece** si la persona puede (ayuda: el servidor decide), la persona no está anonimizada y el servidor tiene todas las fuentes de impedimento (`disponible`).
 */

export type OpcionDeMotivo = Readonly<{ valor: string; etiqueta: string }>;

/** La etiqueta aprobada de cada motivo de anonimización; lo que no está acá no se ofrece. */
const ETIQUETA_DE_MOTIVO = (
  textos: TextosDeAnonimizar,
): Readonly<Record<string, string | undefined>> => ({
  PEDIDO_DEL_TITULAR: textos.motivoPedidoDelTitular,
  BAJA_DE_EMPRESA: textos.motivoBajaDeLaEmpresa,
});

export function opcionesDeMotivo(
  motivos: readonly string[],
  textos: TextosDeAnonimizar,
): readonly OpcionDeMotivo[] {
  const etiquetas = ETIQUETA_DE_MOTIVO(textos);
  return motivos.flatMap((valor) => {
    // `hasOwn`: un motivo como «toString» no puede salir de la herencia del objeto.
    const etiqueta = Object.hasOwn(etiquetas, valor) ? etiquetas[valor] : undefined;
    return etiqueta === undefined ? [] : [{ valor, etiqueta }];
  });
}

/** El texto de cada motivo de impedimento, en el orden que llegan y sin repetir. */
export function mensajesDeImpedimento(
  motivos: readonly string[],
  textos: TextosDeAnonimizar,
): readonly string[] {
  const mensajes = motivos.map((motivo) =>
    motivo === "SALDO_DISTINTO_DE_CERO"
      ? textos.impedidaSaldo
      : motivo === "CUENTA_CORRIENTE_DEL_CLIENTE"
        ? textos.impedidaCuentaCorriente
        : textos.impedidaOperacionesPendientes,
  );
  return mensajes.filter((m, i) => mensajes.indexOf(m) === i);
}

/** Si la ficha ofrece «Anonimizar»: puede la persona, no está anonimizada y el servidor tiene todas sus fuentes. Todo lo que no sea exactamente `true` cierra. */
export function ofreceAnonimizar(
  situacion: Readonly<{
    puede: boolean | undefined;
    anonimizada: boolean | undefined;
    disponible: boolean | undefined;
  }>,
): boolean {
  return (
    situacion.puede === true && situacion.anonimizada === false && situacion.disponible === true
  );
}

/** Lo que devuelve la acción de anonimizar (la misma forma que `ResultadoDeAnonimizarLaParte` de la composición, que la UI no importa): hecha, impedida por motivos o el error ya traducido. */
export type ResultadoParaLaHoja =
  | Readonly<{ estado: "HECHA" }>
  | Readonly<{ estado: "IMPEDIDA"; motivos: readonly string[] }>
  | Readonly<{ estado: "ERROR"; error: ErrorPublico }>;
