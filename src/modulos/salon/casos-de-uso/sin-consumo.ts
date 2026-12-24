import type { ContextoOperativo } from "../../../contexto/contexto";
import { accionesDeCaso } from "../../../capacidades/permisos/declaracion";
import type { PersonaId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { anularItemEnviadoEnTx } from "../../comandas/publico";
import {
  anularCuentaEnTx,
  anularLineaEnTx,
  cuentaPorId,
  idDerivado,
  lineasDeCuenta,
  motivoDeAnulacion,
} from "../../ventas/publico";
import { liberarLoQueDepende } from "./cobro";
import { armarComando, exigirAlcance, exigirUuid } from "./comun";
import type { DependenciasDeSalon, TxDeSalon } from "./contrato";
import { claseDeCuenta, exigirCuentaUsable, rotuloDeLaCuenta } from "./cuenta-de-mesa";
import { DECLARACIONES } from "./declaraciones";
import type { ErrorDeSalon } from "./errores";

type R<S> = Resultado<S, ErrorDeSalon>;

export type EntradaDeCerrarSinConsumo = Readonly<{
  cuentaId: string;
  motivo: string;
  /** Los platos vigentes que vio quien confirma: si ahora son otros (alguien agregó o anuló), no se cierra nada (`CUENTA_CAMBIO`). */
  lineasVistas: readonly string[];
  /** La sucursal con la que trabaja quien cierra (la fija el servidor): una cuenta de otra es como si no existiera. */
  sucursalDeTrabajo: string;
}>;

/** Un aviso «no preparar» que salió (por cada plato que ya estaba en cocina). */
export type AvisoDelCierre = Readonly<{
  avisoId: string;
  trabajoId: string;
  sinImpresora: boolean;
}>;
export type SalidaDeCerrarSinConsumo = Readonly<{
  avisos: readonly AvisoDelCierre[];
  yaExistia: boolean;
}>;

/** El id del aviso de cocina de cada plato: derivado, para que repetir no avise dos veces. */
const idDelAviso = (contexto: ContextoOperativo, cuentaId: string, lineaId: string): string =>
  idDerivado("salon.sin_consumo", contexto.empresaId, cuentaId, lineaId);

const mismos = (a: readonly string[], b: readonly string[]): boolean => {
  const de = new Set(a);
  return de.size === a.length && a.length === b.length && b.every((x) => de.has(x));
};

/**
 * `cerrarSinConsumo` (DEC-SAL-021): cierra la cuenta de una mesa (o una hija de una división) sin cobrar nada, en UNA transacción serializable. Guard
 * `salon.cerrar_sin_consumo` (es la ÚNICA acción: es el permiso que la autoriza). Registra lo que se deja de cobrar ANTES de anular; anula cada plato como se
 * anula hoy (lo que ya fue a cocina avisa «no preparar»; el stock no se mueve porque no hay ticket), anula la cuenta con el motivo y libera lo que dependía de
 * ella (la mesa, si era la última abierta). Una cuenta cobrada se rechaza (`CUENTA_CERRADA`). Repetir devuelve `yaExistia` sin escribir. Audita
 * `CUENTA_CERRADA_SIN_CONSUMO`.
 */
async function cerrar(
  tx: TxDeSalon,
  contexto: ContextoOperativo,
  persona: PersonaId,
  entrada: EntradaDeCerrarSinConsumo,
): Promise<R<SalidaDeCerrarSinConsumo>> {
  const { empresaId } = contexto;
  const ids = exigirUuid(entrada.cuentaId, ...entrada.lineasVistas);
  if (!ids.ok) return ids;
  const motivo = motivoDeAnulacion(entrada.motivo);
  if (!motivo.ok) return motivo;
  const cuenta = await cuentaPorId(tx, empresaId, entrada.cuentaId);
  if (cuenta === null) return err("CUENTA_NO_ENCONTRADA");
  const alcance = await exigirAlcance(tx, contexto, cuenta.sucursalId);
  if (!alcance.ok) return alcance;
  if (entrada.sucursalDeTrabajo !== cuenta.sucursalId) return err("CUENTA_NO_ENCONTRADA");
  const clase = exigirCuentaUsable(await claseDeCuenta(tx, contexto, cuenta), true);
  if (!clase.ok) return clase;

  const lineas = await lineasDeCuenta(tx, empresaId, cuenta.id);
  // Repetir no escribe ni vuelve a avisar: como al anular un plato, el papel ya salió o lo pidió quien cerró.
  if (await tx.cierresSinConsumo.existe(empresaId, cuenta.id)) {
    return ok({ avisos: [], yaExistia: true });
  }
  if (cuenta.estado !== "ABIERTA") return err("CUENTA_CERRADA");
  const vigentes = lineas.filter((l) => l.estado === "VIGENTE");
  if (
    !mismos(
      entrada.lineasVistas,
      vigentes.map((l) => l.id),
    )
  ) {
    return err("CUENTA_CAMBIO");
  }
  // La parte de un plato compartido (lleva importe fijo) todavía no se anula sola: avisaría a cocina un plato que otra cuenta sigue teniendo, y si es la parte que descuenta el stock, la otra se cobraría sin descontarlo.
  if (vigentes.some((l) => l.importeFijo !== null)) return err("PLATO_COMPARTIDO");
  const rotulo = await rotuloDeLaCuenta(tx, contexto, cuenta, clase.valor);
  if (!rotulo.ok) return rotulo;

  // El total se anota ANTES de anular: la base exige que sea el de este momento.
  await tx.cierresSinConsumo.insertar(empresaId, {
    sucursalId: cuenta.sucursalId,
    cuentaId: cuenta.id,
    importe: { moneda: "ARS", monto: cuenta.totalProvisorio },
    motivo: motivo.valor,
    cerradaPor: persona,
    cerradaEn: contexto.ahora,
  });

  const avisos: AvisoDelCierre[] = [];
  for (const linea of vigentes) {
    const fila = await tx.envios.filaDeComanda(empresaId, linea.id);
    if (fila !== null && fila.envioId !== null) {
      const anulado = await anularItemEnviadoEnTx(tx, contexto, persona, {
        cuentaId: cuenta.id,
        lineaId: linea.id,
        cantidad: linea.cantidad,
        motivo: motivo.valor,
        avisoId: idDelAviso(contexto, cuenta.id, linea.id),
        rotulo: rotulo.valor,
      });
      if (!anulado.ok) return anulado;
      avisos.push({
        avisoId: anulado.valor.avisoId,
        trabajoId: anulado.valor.trabajoId,
        sinImpresora: anulado.valor.sinImpresora,
      });
    } else {
      const anulada = await anularLineaEnTx(tx, contexto, persona, {
        cuentaId: cuenta.id,
        lineaId: linea.id,
        motivo: motivo.valor,
      });
      if (!anulada.ok) return anulada;
    }
  }
  const anulada = await anularCuentaEnTx(tx, contexto, persona, {
    cuentaId: cuenta.id,
    motivo: motivo.valor,
  });
  if (!anulada.ok) return anulada;
  const liberada = await liberarLoQueDepende(tx, contexto, persona, cuenta.id);
  if (!liberada.ok) return liberada;
  await tx.auditoria.registrar({
    empresaId,
    actorPersonaId: persona,
    accion: "CUENTA_CERRADA_SIN_CONSUMO",
    entidad: "cuenta_consumo",
    entidadId: cuenta.id,
    antes: { estado: "ABIERTA", totalProvisorio: cuenta.totalProvisorio },
    despues: { estado: "ANULADA", motivo: motivo.valor, platos: vigentes.length },
  });
  return ok({ avisos, yaExistia: false });
}

export function armarSinConsumo(dependencias: DependenciasDeSalon) {
  const comando = armarComando(dependencias);
  return {
    cerrarSinConsumo: comando(accionesDeCaso(DECLARACIONES.cerrarSinConsumo), cerrar),
  };
}
