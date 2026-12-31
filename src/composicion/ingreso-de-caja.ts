import type { ReglasDeEmpresa } from "../capacidades/permisos/empresa";
import { exigirSucursal } from "../capacidades/permisos/alcance";
import { cajaParaCompras, claveDeEgreso } from "../modulos/caja/publico";
import { importeATexto } from "../primitivas/dinero/importe";
import type { CodigoDeIngresoDeCaja, IngresoDeCaja } from "../modulos/compras/publico";
import { comoTxDeCaja, rechazoSinModuloDeCaja } from "./egreso-de-caja";

/**
 * El ingreso de efectivo a la caja para el reintegro de un proveedor (Compras CP-4b): compras declara el puerto `IngresoDeCaja` y esta composición lo implementa con caja, que compras no puede importar. Es el espejo de
 * `crearEgresoDeCaja`: la transacción de compras es la compuesta, que trae los repositorios de caja sobre la MISMA conexión (el reintegro y el ingreso son una sola transacción; si faltan, se aborta antes de escribir).
 * La caja se resuelve acá y su sucursal tiene que estar dentro del alcance de quien opera (falla cerrado, sin escribir). Los errores de caja se traducen a los códigos de compras.
 */
type ErrorAlIngresar = Extract<
  Awaited<ReturnType<typeof cajaParaCompras.registrarIngresoEnTx>>,
  { ok: false }
>["error"];
type ErrorAlAnularIngreso = Extract<
  Awaited<ReturnType<typeof cajaParaCompras.anularIngresoEnTx>>,
  { ok: false }
>["error"];

function codigoDeIngreso(error: ErrorAlIngresar): CodigoDeIngresoDeCaja {
  // La caja elegida es de otra sucursal que la del efectivo que salió (el importe lo sacó compras de las líneas del mismo pago).
  if (error === "INGRESO_NO_COINCIDE_CON_EL_EGRESO") return "CAJA_DE_OTRA_SUCURSAL";
  if (typeof error === "object") {
    return error.codigo === "SIN_SESION_ABIERTA" ? "SIN_SESION_ABIERTA" : "CAJA_EN_CIERRE";
  }
  switch (error) {
    case "CAJA_NO_ENCONTRADA":
    case "CAJA_INACTIVA":
    case "CAJA_DE_OTRA_SUCURSAL":
    case "CLAVE_REUTILIZADA":
    case "SIN_PERMISO":
      return error;
    case "JORNADA_EN_AUDITORIA":
    case "JORNADA_CERRADA":
      return "JORNADA_DE_CAJA_NO_ABIERTA";
    default:
      return "INGRESO_DE_CAJA_RECHAZADO";
  }
}

function codigoDeAnulacionDeIngreso(error: ErrorAlAnularIngreso): CodigoDeIngresoDeCaja {
  if (error === "SESION_CERRADA") return "CAJA_CERRADA_PARA_ANULAR";
  return error === "SIN_PERMISO" || error === "CAJA_SIN_EFECTIVO_SUFICIENTE"
    ? error
    : "INGRESO_DE_CAJA_NO_ANULABLE";
}

export function crearIngresoDeCaja(reglas: Pick<ReglasDeEmpresa, "catalogo">): IngresoDeCaja {
  /** Mete efectivo de un origen de compras en una caja abierta. Sin el módulo Caja activo no entra (mismo criterio que la salida). */
  const entrar = async (
    tx: Parameters<IngresoDeCaja["registrar"]>[0],
    contexto: Parameters<IngresoDeCaja["registrar"]>[1],
    entrada: Readonly<{ cajaId: string; importe: string; motivo: string }>,
    origen: Parameters<typeof cajaParaCompras.registrarIngresoEnTx>[2]["origen"],
  ): ReturnType<IngresoDeCaja["registrar"]> => {
    const sinCaja = await rechazoSinModuloDeCaja(reglas, tx, contexto);
    if (sinCaja !== null) return { ok: false, error: sinCaja };
    const txDeCaja = comoTxDeCaja(tx);
    // La sucursal es la de la propia caja y tiene que estar dentro del alcance de quien opera: sin caja o fuera del alcance, falla cerrado y no se escribe nada.
    const caja = await txDeCaja.cajas.obtener(contexto.empresaId, entrada.cajaId);
    if (caja === null) return { ok: false, error: "CAJA_NO_ENCONTRADA" };
    if (!exigirSucursal(await tx.autorizacion.sucursalesDelActor(contexto), caja.sucursalId).ok) {
      return { ok: false, error: "CAJA_DE_OTRA_SUCURSAL" };
    }
    const r = await cajaParaCompras.registrarIngresoEnTx(txDeCaja, contexto, {
      cajaId: entrada.cajaId,
      sucursalId: caja.sucursalId,
      origen,
      importe: { moneda: "ARS", monto: entrada.importe },
      motivo: entrada.motivo,
    });
    return r.ok
      ? { ok: true, valor: { movimientoId: r.valor.movimientoId, yaExistia: r.valor.yaExistia } }
      : { ok: false, error: codigoDeIngreso(r.error) };
  };
  return {
    // Chequeo: `test/integracion/compras-pago-sin-caja.test.ts`.
    registrar: (tx, contexto, entrada) =>
      entrar(tx, contexto, entrada, { tipo: "REINTEGRO_DE_PROVEEDOR", id: entrada.reintegroId }),
    async dondeSalio(tx, contexto, entrada) {
      const txDeCaja = comoTxDeCaja(tx);
      const clave = claveDeEgreso({ tipo: "PAGO_A_PROVEEDOR", id: entrada.pagoId });
      const guardado = await txDeCaja.movimientos.obtenerPorClave(contexto.empresaId, clave);
      if (guardado === null) return null;
      const egreso = await txDeCaja.movimientos.obtener(contexto.empresaId, guardado.id);
      if (egreso === null) throw new Error("invariante rota: un egreso sin su movimiento");
      return {
        sucursalId: egreso.sucursalId,
        // El egreso es negativo: lo que vuelve, en positivo.
        efectivo: importeATexto({ ...egreso.importe, unidades: -egreso.importe.unidades }),
      };
    },
    devolverPago: (tx, contexto, entrada) =>
      entrar(tx, contexto, entrada, {
        tipo: "ANULACION_DE_PAGO_A_PROVEEDOR",
        id: entrada.pagoId,
      }),
    async anular(tx, contexto, entrada) {
      const txDeCaja = comoTxDeCaja(tx);
      const r = await cajaParaCompras.anularIngresoEnTx(txDeCaja, contexto, {
        origen: { tipo: "REINTEGRO_DE_PROVEEDOR", id: entrada.reintegroId },
        motivo: entrada.motivo,
      });
      if (!r.ok) return { ok: false, error: codigoDeAnulacionDeIngreso(r.error) };
      if (r.valor.anulacionId !== null) {
        // La plata sale de la sesión del ingreso, de una caja de una sucursal que tiene que estar dentro del alcance de quien anula: si no, falla cerrado y la transacción entera se deshace.
        const anulacion = await txDeCaja.movimientos.obtener(
          contexto.empresaId,
          r.valor.anulacionId,
        );
        if (anulacion === null)
          throw new Error("invariante rota: una anulación de caja sin su movimiento");
        if (
          !exigirSucursal(await tx.autorizacion.sucursalesDelActor(contexto), anulacion.sucursalId)
            .ok
        ) {
          return { ok: false, error: "CAJA_DE_OTRA_SUCURSAL" };
        }
      }
      return { ok: true, valor: { anulacionId: r.valor.anulacionId } };
    },
  };
}
