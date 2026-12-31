import type { ContextoOperativo } from "../../../contexto/contexto";
import type { PersonaId } from "../../../primitivas/identificadores/marca";
import { huellaDeComando } from "../../../primitivas/libro/publico";
import { renglonesFueraDeLasNoches } from "../dominio/precio-pactado";
import type { Estadia } from "../persistencia/repositorio-de-estadias";
import type {
  MotivoDeAnulacionDeRenglon,
  Renglon,
  TipoDePacto,
} from "../persistencia/repositorio-de-precio";
import type { TxDeReservas } from "./contrato";
import { constanciaDePrecio } from "./precio-en-tx";

/**
 * Lo que un cambio de la estadía hace con el precio de sus noches, en la MISMA transacción y con la estadía tomada. No piden permiso de precio: son parte del cambio que ya autorizó el guard
 * del caso de uso. Con el huésped adentro, las noches que se dejan de dormir NO se anulan: se marcan y se siguen cobrando (política de fábrica de salida anticipada, dueño 22/12/2026; una
 * promoción tipo 3x1 mantiene así su total). Sin haber llegado (reprogramar, cancelar, no presentarse) las noches que desaparecen se anulan.
 */

async function pactoDelCambio(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  persona: PersonaId,
  estadia: Estadia,
  dato: Readonly<{
    tipo: Extract<TipoDePacto, "POR_CAMBIO_DE_ESTADIA" | "NOCHES_NO_DORMIDAS">;
    huella: string;
    motivo: string | null;
  }>,
): Promise<string> {
  const pactoId = await tx.renglonesPactados.insertarPacto(contexto.empresaId, {
    sucursalId: estadia.sucursalId,
    estadiaId: estadia.id,
    hechoPor: persona,
    hechoEn: contexto.ahora,
    ...dato,
  });
  // El id lo pone la base: no puede chocar; si no escribió, es un estado imposible y no se confirma nada.
  if (pactoId === undefined) throw new Error("el pacto del cambio de la estadía no se escribió");
  return pactoId;
}

/** Con la estadía tomada FOR UPDATE nadie cambió un renglón entre medio: si la cuenta no coincide no se confirma nada. */
function exigirTodos(cambiados: number, pedidos: readonly string[]): void {
  if (cambiados !== pedidos.length)
    throw new Error("los renglones no se pudieron cambiar estando tomados");
}

async function anular(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  estadia: Estadia,
  renglones: readonly Renglon[],
  pactoId: string,
  motivo: MotivoDeAnulacionDeRenglon,
): Promise<void> {
  const ids = renglones.map((r) => r.id);
  const anulados = await tx.renglonesPactados.anular(contexto.empresaId, estadia.id, ids, {
    pactoId,
    motivo,
  });
  exigirTodos(anulados, ids);
}

/** Las noches que desaparecen de una estadía que no llegó (o toda, si se cae): se anulan. `quedan` es el rango que sigue vigente, o `null` si no queda ninguna. */
export async function anularPorCambio(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  persona: PersonaId,
  estadia: Estadia,
  quedan: Readonly<{ entrada: string; salida: string }> | null,
  motivo: MotivoDeAnulacionDeRenglon,
): Promise<void> {
  const vigentes = await tx.renglonesPactados.vigentes(contexto.empresaId, estadia.id);
  const sobran =
    quedan === null ? vigentes : renglonesFueraDeLasNoches(vigentes, quedan.entrada, quedan.salida);
  if (sobran.length === 0) return;
  const totalAntes = await tx.renglonesPactados.total(contexto.empresaId, estadia.id);
  const ids = sobran.map((r) => r.id);
  const pactoId = await pactoDelCambio(tx, contexto, persona, estadia, {
    tipo: "POR_CAMBIO_DE_ESTADIA",
    huella: huellaDeComando("POR_CAMBIO_DE_ESTADIA", [estadia.id, motivo], [ids]),
    motivo: null,
  });
  await anular(tx, contexto, estadia, sobran, pactoId, motivo);
  await constanciaDePrecio(tx, contexto, persona, {
    accion: "PRECIO_ANULADO_POR_CAMBIO_DE_ESTADIA",
    pactoId,
    estadia,
    totalAntes,
    motivo,
  });
}

/** Salida antes de lo previsto con el huésped adentro: las noches desde la salida nueva quedan vigentes (se cobran igual) y marcadas como no dormidas (no son ocupación). */
export async function marcarLasNoDormidas(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  persona: PersonaId,
  estadia: Estadia,
  salidaNueva: string,
): Promise<void> {
  const vigentes = await tx.renglonesPactados.vigentes(contexto.empresaId, estadia.id);
  const noDormidas = vigentes.filter(
    (r) => r.noDormidaPorPactoId === null && r.noche >= salidaNueva,
  );
  if (noDormidas.length === 0) return;
  const totalAntes = await tx.renglonesPactados.total(contexto.empresaId, estadia.id);
  const ids = noDormidas.map((r) => r.id);
  const motivo = "Salida anticipada";
  const pactoId = await pactoDelCambio(tx, contexto, persona, estadia, {
    tipo: "NOCHES_NO_DORMIDAS",
    huella: huellaDeComando("NOCHES_NO_DORMIDAS", [estadia.id, salidaNueva], [ids]),
    motivo,
  });
  const marcados = await tx.renglonesPactados.marcarNoDormidas(
    contexto.empresaId,
    estadia.id,
    ids,
    pactoId,
  );
  exigirTodos(marcados, ids);
  await constanciaDePrecio(tx, contexto, persona, {
    accion: "NOCHES_NO_DORMIDAS_A_COBRAR",
    pactoId,
    estadia,
    totalAntes,
    motivo,
  });
}

/** La salida se corre para adelante y vuelve a incluir noches marcadas: se anula la marcada y se carga igual sin la marca, al mismo precio. */
export async function volverADormir(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  persona: PersonaId,
  estadia: Estadia,
  salidaNueva: string,
): Promise<void> {
  const vigentes = await tx.renglonesPactados.vigentes(contexto.empresaId, estadia.id);
  const recuperadas = vigentes.filter(
    (r) => r.noDormidaPorPactoId !== null && r.noche < salidaNueva,
  );
  if (recuperadas.length === 0) return;
  const totalAntes = await tx.renglonesPactados.total(contexto.empresaId, estadia.id);
  const pactoId = await pactoDelCambio(tx, contexto, persona, estadia, {
    tipo: "POR_CAMBIO_DE_ESTADIA",
    huella: huellaDeComando(
      "VOLVER_A_DORMIR",
      [estadia.id, salidaNueva],
      [recuperadas.map((r) => r.id)],
    ),
    motivo: null,
  });
  await anular(tx, contexto, estadia, recuperadas, pactoId, "REPROGRAMADA");
  await tx.renglonesPactados.insertarRenglones(
    contexto.empresaId,
    estadia,
    pactoId,
    recuperadas.map((r) => ({ ...r, noDormidaPorPactoId: null })),
  );
  await constanciaDePrecio(tx, contexto, persona, {
    accion: "NOCHES_VUELTAS_A_DORMIR",
    pactoId,
    estadia,
    totalAntes,
  });
}

/**
 * Al deshacer: los renglones vuelven a estar vigentes, sin la marca de no dormida ni pasados a la cuenta. `anulados` ya no rigen (se cargan de nuevo, al mismo precio); `vigentes` se anulan
 * primero. Los cargos de los que estaban pasados se invierten ANTES de llamar a esto.
 */
export async function restaurarRenglones(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  persona: PersonaId,
  estadia: Estadia,
  dato: Readonly<{ anulados: readonly Renglon[]; vigentes: readonly Renglon[] }>,
): Promise<void> {
  const todos = [...dato.anulados, ...dato.vigentes];
  if (todos.length === 0) return;
  const totalAntes = await tx.renglonesPactados.total(contexto.empresaId, estadia.id);
  const pactoId = await pactoDelCambio(tx, contexto, persona, estadia, {
    tipo: "POR_CAMBIO_DE_ESTADIA",
    huella: huellaDeComando("DESHACER_PRECIO", [estadia.id], [todos.map((r) => r.id)]),
    motivo: null,
  });
  if (dato.vigentes.length > 0) {
    await anular(tx, contexto, estadia, dato.vigentes, pactoId, "REPROGRAMADA");
  }
  await tx.renglonesPactados.insertarRenglones(
    contexto.empresaId,
    estadia,
    pactoId,
    todos.map((r) => ({ ...r, noDormidaPorPactoId: null })),
  );
  await constanciaDePrecio(tx, contexto, persona, {
    accion: "PRECIO_RESTAURADO_AL_DESHACER",
    pactoId,
    estadia,
    totalAntes,
  });
}
