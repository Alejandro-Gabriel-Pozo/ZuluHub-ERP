import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { hayNocheGratisSinMotivo } from "../dominio/precio-pactado";
import type { Cuenta } from "../persistencia/repositorio-de-cuenta";
import type { Estadia } from "../persistencia/repositorio-de-estadias";
import type { DatosDelRenglon, Renglon, TipoDePacto } from "../persistencia/repositorio-de-precio";
import type { TxDeReservas } from "./contrato";
import { anularLosCargosEnTx, cargarLasNochesEnTx } from "./cuenta-en-tx";
import type { ErrorDeReservas } from "./errores";
import { constanciaDePrecio, precioActual, type SalidaDePrecio } from "./precio-en-tx";

type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;

/** Cierra una operación de precio: el pacto (con su clave), la anulación de lo viejo y, si hay, los renglones nuevos; todo en la transacción. */
export async function reemplazarEnTx(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  persona: Parameters<typeof constanciaDePrecio>[2],
  operacion: Readonly<{
    clave: string;
    huella: string;
    tipo: Extract<TipoDePacto, "AJUSTAR" | "QUITAR">;
    motivo: string;
    estadia: Estadia;
    cuenta: Cuenta | null;
    viejos: readonly Renglon[];
    nuevos: readonly DatosDelRenglon[];
  }>,
): Promise<R<SalidaDePrecio>> {
  const { estadia } = operacion;
  // Cómo quedarían las noches tocadas: ninguna puede terminar en $ 0 sin cortesía (quitar lo cobrado y dejar el incluido sería regalarla sin permiso ni motivo).
  const salen = new Set(operacion.viejos.map((r) => r.id));
  const tocadas = new Set(operacion.viejos.map((r) => r.noche));
  const vigentes = await tx.renglonesPactados.vigentes(contexto.empresaId, estadia.id);
  const quedan = [...vigentes.filter((r) => !salen.has(r.id)), ...operacion.nuevos];
  if (hayNocheGratisSinMotivo(quedan.filter((r) => tocadas.has(r.noche)))) {
    return err("CORTESIA_SIN_MOTIVO");
  }
  const totalAntes = await tx.renglonesPactados.total(contexto.empresaId, estadia.id);
  const pactoId = await tx.renglonesPactados.insertarPacto(contexto.empresaId, {
    id: operacion.clave,
    sucursalId: estadia.sucursalId,
    estadiaId: estadia.id,
    tipo: operacion.tipo,
    huella: operacion.huella,
    motivo: operacion.motivo,
    hechoPor: persona,
    hechoEn: contexto.ahora,
  });
  if (pactoId === undefined) return err("CLAVE_REUTILIZADA");
  const anulados = await tx.renglonesPactados.anular(
    contexto.empresaId,
    estadia.id,
    operacion.viejos.map((r) => r.id),
    { pactoId, motivo: operacion.tipo === "AJUSTAR" ? "AJUSTE" : "QUITADO" },
  );
  if (anulados !== operacion.viejos.length) return err("VERSION_DESACTUALIZADA");
  const nuevos = await tx.renglonesPactados.insertarRenglones(
    contexto.empresaId,
    estadia,
    pactoId,
    operacion.nuevos,
  );
  // Lo que ya estaba en la cuenta: contraasiento del viejo y cargo del nuevo, en la misma transacción.
  const pasados = operacion.viejos.filter((r) => r.liquidacionId !== null);
  if (pasados.length > 0) {
    if (operacion.cuenta === null) throw new Error("una noche pasada a la cuenta no tiene cuenta");
    const anulados = await anularLosCargosEnTx(
      tx,
      contexto,
      persona,
      operacion.cuenta,
      estadia,
      pasados,
    );
    if (!anulados.ok) return anulados;
    // Los nuevos salen en el orden en que se pidieron: el reemplazo de cada noche pasada vuelve a la cuenta.
    const reemplazos = nuevos.filter((n) =>
      pasados.some(
        (v) => v.noche === n.noche && v.productoId === n.productoId && v.clave === n.clave,
      ),
    );
    if (reemplazos.length > 0) {
      const cargados = await cargarLasNochesEnTx(tx, contexto, persona, {
        cuenta: operacion.cuenta,
        estadia,
        renglones: reemplazos,
      });
      if (!cargados.ok) return cargados;
    }
  }
  await constanciaDePrecio(tx, contexto, persona, {
    accion: operacion.tipo === "AJUSTAR" ? "PRECIO_AJUSTADO" : "PRECIO_QUITADO",
    pactoId,
    estadia,
    totalAntes,
    motivo: operacion.motivo,
  });
  return ok(await precioActual(tx, contexto, estadia.id, false));
}
