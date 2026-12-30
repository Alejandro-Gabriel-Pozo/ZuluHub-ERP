import { estadoDeModulos } from "../capacidades/modulos/activos";
import type { ReglasDeEmpresa } from "../capacidades/permisos/empresa";
import { exigirSucursal } from "../capacidades/permisos/alcance";
import { cajaParaCompras } from "../modulos/caja/publico";
import type { ErrorAlAnularEgreso, ErrorAlEgresar, TxDeCaja } from "../modulos/caja/publico";
import type {
  AvisoDeCajaBajoCero,
  CodigoDeEgresoDeCaja,
  EgresoDeCaja,
  TxDeCompras,
} from "../modulos/compras/publico";

/**
 * El egreso de efectivo de caja para compras (E9 T10b, D-E9-7): compras declara el puerto y esta composición lo implementa con caja, que compras no puede
 * importar. La transacción de compras es, en la aplicación, la compuesta (`TxDeApp`), que además trae los repositorios de caja sobre la MISMA conexión: por eso el
 * pago y el egreso son una sola transacción. Si por un defecto de armado no los trae, se aborta antes de escribir (nunca se paga sin descontar).
 * Los errores de caja se traducen a los códigos de compras; lo que caja no distingue para esta operación (importe o motivo mal formados) es `EGRESO_DE_CAJA_RECHAZADO`.
 */
const PIEZAS_DE_CAJA = ["movimientos", "sesiones", "cajas", "mediosDePago", "cobros"] as const;

export function comoTxDeCaja(tx: TxDeCompras): TxDeCaja {
  for (const pieza of PIEZAS_DE_CAJA) {
    if (!Object.hasOwn(tx, pieza)) {
      throw new Error(`la transacción de compras no trae la pieza de caja «${pieza}»`);
    }
  }
  return tx as unknown as TxDeCaja;
}

function codigoDeEgreso(error: ErrorAlEgresar): CodigoDeEgresoDeCaja | AvisoDeCajaBajoCero {
  if (typeof error === "object") {
    if (error.codigo === "CONTROL_REQUIERE_CONFIRMACION") return error;
    return error.codigo === "SIN_SESION_ABIERTA" ? "SIN_SESION_ABIERTA" : "CAJA_EN_CIERRE";
  }
  switch (error) {
    case "CAJA_NO_ENCONTRADA":
    case "CAJA_INACTIVA":
    case "CAJA_DE_OTRA_SUCURSAL":
    case "CLAVE_REUTILIZADA":
    case "SIN_PERMISO":
    case "CAJA_SIN_EFECTIVO_SUFICIENTE":
      return error;
    case "JORNADA_EN_AUDITORIA":
    case "JORNADA_CERRADA":
      return "JORNADA_DE_CAJA_NO_ABIERTA";
    default:
      return "EGRESO_DE_CAJA_RECHAZADO";
  }
}

function codigoDeAnulacion(error: ErrorAlAnularEgreso): CodigoDeEgresoDeCaja {
  if (error === "SIN_PERMISO") return "SIN_PERMISO";
  return error === "SESION_CERRADA" ? "CAJA_CERRADA_PARA_ANULAR" : "EGRESO_DE_CAJA_NO_ANULABLE";
}

/**
 * ¿Puede entrar o salir efectivo de una caja por compras? Solo con el módulo Caja ACTIVO (dueño, «10 A», 24/12/2026); ante la duda, rechaza. `null` = puede. Una regla, un lugar: la usan el egreso de un pago y el ingreso de un
 * reintegro. Anular no la mira.
 */
export async function rechazoSinModuloDeCaja(
  reglas: Pick<ReglasDeEmpresa, "catalogo">,
  tx: TxDeCompras,
  contexto: Parameters<TxDeCompras["autorizacion"]["delActor"]>[0],
): Promise<"MODULO_NO_ACTIVO" | "MODULO_EN_SOLO_LECTURA" | null> {
  const datos = await tx.autorizacion.delActor(contexto);
  const modulos = estadoDeModulos(
    reglas.catalogo,
    datos.modulosActivados,
    datos.modulosHabilitados,
  );
  if (modulos.modulosActivos.has("caja")) return null;
  return modulos.modulosEnSoloLectura.has("caja") ? "MODULO_EN_SOLO_LECTURA" : "MODULO_NO_ACTIVO";
}

export function crearEgresoDeCaja(reglas: Pick<ReglasDeEmpresa, "catalogo">): EgresoDeCaja {
  return {
    async registrar(tx, contexto, entrada) {
      // Sin el módulo Caja ACTIVO no sale efectivo, aunque haya quedado una sesión abierta y el pedido venga armado a mano. Es el ÚNICO lugar por donde compras saca plata de una caja: cubre el pago de la factura, el pago a
      // cuenta y el anticipo. Anular un egreso (`anular`) sigue permitido: es una corrección. Chequeo: `test/integracion/compras-pago-sin-caja.test.ts`.
      const sinCaja = await rechazoSinModuloDeCaja(reglas, tx, contexto);
      if (sinCaja !== null) return { ok: false, error: sinCaja };
      const txDeCaja = comoTxDeCaja(tx);
      let sucursalId = entrada.sucursalId;
      if (sucursalId === null) {
        // Un gasto (GS-3): la sucursal es la de la propia caja y tiene que estar dentro del alcance de quien paga. Sin caja o fuera del alcance, falla cerrado y no se escribe nada.
        const caja = await txDeCaja.cajas.obtener(contexto.empresaId, entrada.cajaId);
        if (caja === null) return { ok: false, error: "CAJA_NO_ENCONTRADA" };
        if (
          !exigirSucursal(await tx.autorizacion.sucursalesDelActor(contexto), caja.sucursalId).ok
        ) {
          return { ok: false, error: "CAJA_DE_OTRA_SUCURSAL" };
        }
        sucursalId = caja.sucursalId;
      }
      const r = await cajaParaCompras.registrarEgresoEnTx(txDeCaja, contexto, {
        cajaId: entrada.cajaId,
        sucursalId,
        origen: { tipo: "PAGO_A_PROVEEDOR", id: entrada.pagoId },
        importe: { moneda: "ARS", monto: entrada.importe },
        motivo: entrada.motivo,
        // Con la lista (aunque vacía) Caja avisa en vez de bloquear; si la empresa puso el control en «bloquear», sigue bloqueando.
        confirmaciones: entrada.confirmaciones ?? [],
      });
      return r.ok
        ? { ok: true, valor: { movimientoId: r.valor.movimientoId, yaExistia: r.valor.yaExistia } }
        : { ok: false, error: codigoDeEgreso(r.error) };
    },
    async anular(tx, contexto, entrada) {
      if (entrada.cajaId !== undefined) {
        // El efectivo vuelve a la caja de la que salió: tiene que estar dentro del alcance de quien anula (falla cerrado, sin escribir).
        const caja = await comoTxDeCaja(tx).cajas.obtener(contexto.empresaId, entrada.cajaId);
        if (caja === null) return { ok: false, error: "CAJA_NO_ENCONTRADA" };
        if (
          !exigirSucursal(await tx.autorizacion.sucursalesDelActor(contexto), caja.sucursalId).ok
        ) {
          return { ok: false, error: "CAJA_DE_OTRA_SUCURSAL" };
        }
      }
      const r = await cajaParaCompras.anularEgresoEnTx(comoTxDeCaja(tx), contexto, {
        origen: { tipo: "PAGO_A_PROVEEDOR", id: entrada.pagoId },
        motivo: entrada.motivo,
      });
      return r.ok
        ? { ok: true, valor: { anulacionId: r.valor.anulacionId } }
        : { ok: false, error: codigoDeAnulacion(r.error) };
    },
  };
}
