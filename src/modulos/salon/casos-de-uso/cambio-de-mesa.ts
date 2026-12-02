import type { ContextoOperativo } from "../../../contexto/contexto";
import type { PersonaId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import {
  bloquearCuentas,
  cuentaAbiertaPorAncla,
  cuentaPorId,
  reanclarCuentaEnTx,
} from "../../ventas/publico";
import { excedeLasSillas } from "../dominio/capacidad";
import { exigirAlcance, exigirUuid, prepararComando, traducir } from "./comun";
import type { DependenciasDeSalon, TxDeSalon } from "./contrato";
import { ANCLA_DE_MESA, claseDeCuenta, exigirCuentaUsable } from "./cuenta-de-mesa";
import type { ErrorDeSalon } from "./errores";
import { ocupacionParaAuditar } from "./ocupacion";

type R<S> = Resultado<S, ErrorDeSalon>;

export type EntradaDeCambiarDeMesa = Readonly<{ cuentaId: string; mesaDestinoId: string }>;
export type SalidaDeCambiarDeMesa = Readonly<{
  yaExistia: boolean;
  /** Más comensales que sillas en la mesa nueva: avisa y queda registrado, no bloquea. `false` si la cuenta no tiene comensales cargados. */
  excedeLasSillas: boolean;
}>;

/**
 * `cambiarDeMesa` (E7 §3.4, D59): la cuenta pasa ENTERA (lo enviado y lo no enviado) a una mesa LIBRE de la misma sucursal. Guard (`salon.cambiar_mesa`).
 * No se cambia la cuenta de reserva de una unión ni una cuenta dividida. Mesa ocupada: `MESA_NO_LIBRE`, también si otro mozo la ocupó a la vez (lo decide
 * el índice de ancla de la base: gana uno). Los envíos ya hechos conservan su rótulo original (son una foto). Mismo destino otra vez: `yaExistia`.
 * Los comensales de la cuenta se conservan y toma las sillas de la mesa nueva (si ya recibió una unión conserva las de la unión); se recalcula el exceso y se audita. Bloquea la cuenta (el orden
 * de unir y de corregir comensales). Audita `MESA_CAMBIADA` con la mesa de origen y la de destino.
 */
async function cambiar(
  tx: TxDeSalon,
  contexto: ContextoOperativo,
  persona: PersonaId,
  entrada: EntradaDeCambiarDeMesa,
): Promise<R<SalidaDeCambiarDeMesa>> {
  const { empresaId } = contexto;
  const ids = exigirUuid(entrada.cuentaId, entrada.mesaDestinoId);
  if (!ids.ok) return ids;
  const cuenta =
    (await bloquearCuentas(tx, empresaId, [entrada.cuentaId]))[0] ??
    (await cuentaPorId(tx, empresaId, entrada.cuentaId));
  if (cuenta === null) return err("CUENTA_NO_ENCONTRADA");
  const alcance = await exigirAlcance(tx, contexto, cuenta.sucursalId);
  if (!alcance.ok) return alcance;
  const clase = exigirCuentaUsable(await claseDeCuenta(tx, contexto, cuenta), false);
  if (!clase.ok) return clase;
  if (cuenta.estado !== "ABIERTA") return err("CUENTA_NO_ABIERTA");
  const destino = await tx.mesas.obtener(empresaId, entrada.mesaDestinoId);
  if (destino === null) return err("MESA_NO_ENCONTRADA");
  if (destino.sucursalId !== cuenta.sucursalId) return err("SUCURSAL_DISTINTA");
  if (!destino.activa) return err("MESA_INACTIVA");
  if (cuenta.ancla !== null && cuenta.ancla.id === destino.id) {
    const vigente = await tx.ocupaciones.obtener(empresaId, cuenta.id);
    return ok({
      yaExistia: true,
      excedeLasSillas: vigente !== null && vigente.excede,
    });
  }
  const ancla = { tipo: ANCLA_DE_MESA, id: destino.id };
  if ((await cuentaAbiertaPorAncla(tx, empresaId, ancla)) !== null) return err("MESA_NO_LIBRE");
  const movida = await reanclarCuentaEnTx(tx, contexto, persona, { cuentaId: cuenta.id, ancla });
  if (!movida.ok) return movida.error === "ANCLA_OCUPADA" ? err("MESA_NO_LIBRE") : movida;
  // La ocupación sigue a la cuenta: mismos comensales, las sillas de la mesa nueva (o las de la unión, si la cuenta ya recibió una).
  const ocupacion = await tx.ocupaciones.obtener(empresaId, cuenta.id);
  let comensales: number | null = null;
  let sillas: number | null = null;
  if (ocupacion !== null && !movida.valor.yaExistia) {
    const conUnion =
      (await tx.unionesYDivisiones.unionesDeDestino(empresaId, cuenta.id)).length > 0;
    comensales = ocupacion.comensales;
    sillas = conUnion ? ocupacion.sillas : destino.sillas;
    const cambiada = await tx.ocupaciones.cambiar(
      empresaId,
      cuenta.id,
      {
        mesaId: destino.id,
        comensales,
        sillas,
        actualizadaPor: persona,
        actualizadaEn: contexto.ahora,
      },
      ocupacion.version,
    );
    if (!cambiada) return err("VERSION_DESACTUALIZADA");
  }
  await tx.auditoria.registrar({
    empresaId,
    actorPersonaId: persona,
    accion: "MESA_CAMBIADA",
    entidad: "cuenta_consumo",
    entidadId: cuenta.id,
    antes: {
      mesaId: cuenta.ancla === null ? null : cuenta.ancla.id,
      ...(ocupacion === null ? {} : ocupacionParaAuditar(ocupacion)),
    },
    despues: {
      mesaId: destino.id,
      numero: destino.numero,
      ...(comensales === null ? {} : ocupacionParaAuditar({ comensales, sillas })),
    },
  });
  return ok({
    yaExistia: movida.valor.yaExistia,
    excedeLasSillas: comensales !== null && excedeLasSillas(comensales, sillas),
  });
}

export function armarCambioDeMesa(dependencias: DependenciasDeSalon) {
  return {
    async cambiarDeMesa(
      contexto: ContextoOperativo,
      entrada: EntradaDeCambiarDeMesa,
    ): Promise<R<SalidaDeCambiarDeMesa>> {
      const resultado = await dependencias.transacciones.ejecutar({ contexto }, async (tx) => {
        const persona = await prepararComando(tx, contexto, dependencias.reglas, [
          "salon.cambiar_mesa",
        ]);
        if (!persona.ok) return persona;
        return cambiar(tx, contexto, persona.valor, entrada);
      });
      return traducir(resultado, dependencias.stock);
    },
  };
}
