import { exigirAccion } from "../../../capacidades/permisos/exigir";
import { importeDesdeJson } from "../../../primitivas/dinero/importe";
import { precioUnitarioDesdeTexto } from "../../../primitivas/dinero/precio-unitario";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { PersonaId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { traducirErroresDelCobro } from "../../caja/publico";
import { platosPendientesEnTx } from "../../comandas/publico";
import {
  anularCuentaEnTx,
  cerrarYCobrarEnTx,
  cuentaPorId,
  lineasDeCuenta,
  REINTENTOS_AL_COBRAR,
  type EntradaDeCobrar,
  type SalidaDeVenderYCobrar,
} from "../../ventas/publico";
import { exigirAlcance, exigirUuid, prepararComando, traducir } from "./comun";
import type { DependenciasDeSalon, TxDeSalon } from "./contrato";
import {
  claseDeCuenta,
  exigirCuentaUsable,
  MOTIVO_DIVISION_COBRADA,
  MOTIVO_UNIDA_COBRADA,
} from "./cuenta-de-mesa";
import type { ErrorDeSalon } from "./errores";
import { accionesDeCaso } from "../../../capacidades/permisos/declaracion";
import { DECLARACIONES } from "./declaraciones";

type R<S> = Resultado<S, ErrorDeSalon>;

export type EntradaDeCobrarMesa = Readonly<{
  /** `^[A-Za-z0-9_-]{16,128}$`, la genera la pantalla por intento de cobro (idempotencia). */
  claveIdempotencia: string;
  cuentaId: string;
  /** El id del ejemplar ORIGINAL del ticket. */
  ejemplarId: string;
  /** Lo que vio quien cobra: si el total de ahora es otro, no se cobra nada (`TOTAL_CAMBIO`). */
  totalEsperado: Readonly<{ moneda: string; monto: string }>;
  confirmaciones?: readonly string[] | undefined;
  cobro: Pick<EntradaDeCobrar, "cajaId" | "cobros">;
  /** La sucursal con la que trabaja quien cobra (la fija el servidor): una cuenta de OTRA, o sin sucursal de trabajo, es como si no existiera (`CUENTA_NO_ENCONTRADA`): no se cobra ni se consume un número de ticket. */
  sucursalDeTrabajo: string;
}>;

/**
 * Libera lo que depende de esta cuenta ya cobrada (E7 §3.7 punto 5): las cuentas de reserva de las uniones cuyo destino es esta (motivo interno
 * `UNIDA_COBRADA`) y, si es la ÚLTIMA cuenta hija de una división, la cuenta madre (`DIVISION_COBRADA`). Con eso la mesa queda libre. Idempotente: anular
 * una cuenta ya anulada no escribe.
 */
export async function liberarLoQueDepende(
  tx: TxDeSalon,
  contexto: ContextoOperativo,
  persona: PersonaId,
  cuentaId: string,
): Promise<R<null>> {
  const { empresaId } = contexto;
  for (const union of await tx.unionesYDivisiones.unionesDeDestino(empresaId, cuentaId)) {
    const anulada = await anularCuentaEnTx(tx, contexto, persona, {
      cuentaId: union.cuentaOrigenId,
      motivoDelSistema: MOTIVO_UNIDA_COBRADA,
    });
    if (!anulada.ok) return anulada;
  }
  const hija = await tx.unionesYDivisiones.divisionPorHija(empresaId, cuentaId);
  if (hija !== null) {
    const partes = await tx.unionesYDivisiones.partesDeDivision(empresaId, hija.division.id);
    let todasCobradas = true;
    for (const parte of partes) {
      const c = await cuentaPorId(tx, empresaId, parte.cuentaId);
      if (c === null || c.estado === "ABIERTA") todasCobradas = false;
    }
    if (todasCobradas) {
      const anulada = await anularCuentaEnTx(tx, contexto, persona, {
        cuentaId: hija.division.cuentaMadreId,
        motivoDelSistema: MOTIVO_DIVISION_COBRADA,
      });
      if (!anulada.ok) return anulada;
    }
  }
  return ok(null);
}

/**
 * Cerrar en $ 0 una cuenta que el cliente ya vio con importe (se le sacó algo después de mostrarla) pide quien pueda cambiar precios (gerente y administrador de fábrica, delegable): dueño,
 * «si la cuenta ya se le mostró al cliente con importe […] pide autorización» (A-113 p. 33). SUPUESTO de quién autoriza (DEC-VEN-193), hasta que exista la autorización del 25/12 (DEC-AUD-009).
 */
async function autorizarElCierreEnCero(
  tx: TxDeSalon,
  dependencias: DependenciasDeSalon,
  contexto: ContextoOperativo,
  entrada: EntradaDeCobrarMesa,
): Promise<R<null>> {
  if (importeDesdeJson(entrada.totalEsperado).unidades !== 0n) return ok(null);
  const { empresaId } = contexto;
  const vista = await tx.cuentasMostradas.primeraVez(empresaId, entrada.cuentaId);
  if (vista === null) return ok(null);
  const lineas = await lineasDeCuenta(tx, empresaId, entrada.cuentaId);
  const seSacoConImporte = lineas.some(
    (l) =>
      l.anuladaEn !== null &&
      l.anuladaEn >= vista &&
      precioUnitarioDesdeTexto(l.precioUnitario).unidades > 0n,
  );
  if (!seSacoConImporte) return ok(null);
  const permiso = await exigirAccion(dependencias.reglas, "productos.cambiar_precio", () =>
    tx.autorizacion.delActor(contexto),
  );
  return permiso.ok ? ok(null) : err("CUENTA_MOSTRADA_CON_IMPORTE");
}

/**
 * `cobrarMesa` (E7 §3.7): cobra la cuenta de una mesa (o de una hija de una división) en UNA transacción serializable, atómica: o se cobra y la mesa
 * queda libre, o no pasa nada. Guard de TODAS las acciones que usa por dentro (`cuentas.cerrar`, `tickets.cobrar`, `cuentas.anular`). Regla D86 y D114: si
 * queda algún plato vigente sin enviar o en espera, `HAY_PLATOS_SIN_ENVIAR` y no se escribe nada (la pantalla lo comunica con el estado del botón; el
 * servidor igual lo rechaza). Después, el cierre y el cobro de ventas (`cerrarYCobrarEnTx`: ticket con su número, ejemplar, cobranza, cobros de caja, stock
 * y auditoría, con la fecha de negocio de la sesión de caja), y se libera lo que dependía de esta cuenta. Repetir tras perder la respuesta devuelve la
 * misma venta (`yaExistia`). Audita `MESA_COBRADA`. Sin propina (D152); el vuelto, solo en efectivo, es de caja.
 */
async function cobrar(
  tx: TxDeSalon,
  dependencias: DependenciasDeSalon,
  contexto: ContextoOperativo,
  persona: PersonaId,
  entrada: EntradaDeCobrarMesa,
): Promise<R<SalidaDeVenderYCobrar>> {
  const { empresaId } = contexto;
  const ids = exigirUuid(entrada.cuentaId);
  if (!ids.ok) return ids;
  const cuenta = await cuentaPorId(tx, empresaId, entrada.cuentaId);
  if (cuenta === null) return err("CUENTA_NO_ENCONTRADA");
  const alcance = await exigirAlcance(tx, contexto, cuenta.sucursalId);
  if (!alcance.ok) return alcance;
  if (entrada.sucursalDeTrabajo !== cuenta.sucursalId) {
    return err("CUENTA_NO_ENCONTRADA");
  }
  const usable = exigirCuentaUsable(await claseDeCuenta(tx, contexto, cuenta), true);
  if (!usable.ok) return usable;
  if (cuenta.estado === "ABIERTA") {
    const pendientes = await platosPendientesEnTx(tx, empresaId, cuenta.id);
    if (pendientes.paraEnviar > 0 || pendientes.enEspera > 0) return err("HAY_PLATOS_SIN_ENVIAR");
    const autorizada = await autorizarElCierreEnCero(tx, dependencias, contexto, entrada);
    if (!autorizada.ok) return autorizada;
  }
  const vendida = await cerrarYCobrarEnTx(
    tx,
    contexto,
    persona,
    {
      claveIdempotencia: entrada.claveIdempotencia,
      cuentaId: entrada.cuentaId,
      ejemplarId: entrada.ejemplarId,
      totalEsperado: entrada.totalEsperado,
      confirmaciones: entrada.confirmaciones,
      cobro: entrada.cobro,
    },
    { stock: dependencias.stock },
  );
  if (!vendida.ok) return vendida;
  // «Cobrada sin haber sido mostrada» se lee de acá: hay marca COBRO y ninguna de pantalla ni de impresión.
  await tx.cuentasMostradas.registrar(empresaId, {
    cuentaId: cuenta.id,
    sucursalId: cuenta.sucursalId,
    origen: "COBRO",
    por: persona,
    en: contexto.ahora,
  });
  const liberada = await liberarLoQueDepende(tx, contexto, persona, cuenta.id);
  if (!liberada.ok) return liberada;
  if (!vendida.valor.yaExistia) {
    await tx.auditoria.registrar({
      empresaId,
      actorPersonaId: persona,
      accion: "MESA_COBRADA",
      entidad: "ticket",
      entidadId: vendida.valor.ticketId,
      despues: {
        cuentaId: cuenta.id,
        numero: vendida.valor.numero,
        total: vendida.valor.total.monto,
      },
    });
  }
  return vendida;
}

export function armarCobro(dependencias: DependenciasDeSalon) {
  return {
    async cobrarMesa(
      contexto: ContextoOperativo,
      entrada: EntradaDeCobrarMesa,
    ): Promise<R<SalidaDeVenderYCobrar>> {
      const resultado = await dependencias.transacciones.ejecutar(
        { contexto, reintentos: REINTENTOS_AL_COBRAR },
        async (tx) => {
          const persona = await prepararComando(
            tx,
            contexto,
            dependencias.reglas,
            accionesDeCaso(DECLARACIONES.cobrarMesa),
          );
          if (!persona.ok) return persona;
          return cobrar(tx, dependencias, contexto, persona.valor, entrada);
        },
      );
      // Un error de la base en la transacción (caja) sale con su código de negocio; el resto, como el módulo lo traduce.
      return traducir(traducirErroresDelCobro(resultado), dependencias.stock);
    },
  };
}
