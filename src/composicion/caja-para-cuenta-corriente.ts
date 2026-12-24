import {
  anularIngresoDeDineroEnTx,
  registrarIngresoDeDineroEnTx,
  type TxDeCaja,
} from "../modulos/caja/publico";
import type {
  CajaParaCuentaCorriente,
  CodigoDeCajaParaCuentaCorriente,
} from "../modulos/cuenta_corriente/publico";
import { importeDesdeJson } from "../primitivas/dinero/importe";
import { sinAusentes } from "./sin-ausentes";

/**
 * El puerto de Caja de la cobranza a cuenta del cliente (T1b, DEC-CCL-011 y 013): Cuenta corriente lo declara y esta composición lo implementa con Caja, que Cuenta corriente no importa. La
 * transacción es la compuesta de la app, que trae los repositorios de Caja y del libro sobre la MISMA conexión: el ingreso y los asientos son una sola transacción. Si por un defecto de armado no
 * los trae, se aborta antes de escribir. Los errores de Caja se traducen a los códigos del puerto; lo que la cobranza no distingue es `INGRESO_RECHAZADO`.
 */
const PIEZAS_DE_CAJA = [
  "movimientos",
  "movimientosDeDinero",
  "sesiones",
  "cajas",
  "mediosDePago",
  "cobros",
] as const;

function comoTxDeCajaDeLaCobranza(tx: object): TxDeCaja {
  for (const pieza of PIEZAS_DE_CAJA) {
    if (!Object.hasOwn(tx, pieza)) {
      throw new Error(`la transacción de la cobranza a cuenta no trae la pieza de caja «${pieza}»`);
    }
  }
  return tx as unknown as TxDeCaja;
}

const DISTINGUIDOS: ReadonlySet<string> = new Set<CodigoDeCajaParaCuentaCorriente>([
  "CAJA_NO_ENCONTRADA",
  "SUCURSAL_FUERA_DE_ALCANCE",
  "CAJA_SIN_EFECTIVO_SUFICIENTE",
  "COBRO_CON_FACTURA_VINCULADA",
  "IMPORTE_INVALIDO",
  "MOTIVO_INVALIDO",
  "CLAVE_REUTILIZADA",
]);

function codigoDeCaja(error: unknown): CodigoDeCajaParaCuentaCorriente {
  if (typeof error === "object" && error !== null && "codigo" in error) {
    const codigo = error.codigo;
    if (codigo === "SIN_SESION_ABIERTA" || codigo === "CAJA_EN_CIERRE") return codigo;
    return "INGRESO_RECHAZADO";
  }
  if (error === "JORNADA_EN_AUDITORIA" || error === "JORNADA_CERRADA") {
    return "JORNADA_DE_CAJA_NO_ABIERTA";
  }
  return typeof error === "string" && DISTINGUIDOS.has(error)
    ? (error as CodigoDeCajaParaCuentaCorriente)
    : "INGRESO_RECHAZADO";
}

export function crearCajaParaCuentaCorriente<Tx extends object>(): CajaParaCuentaCorriente<Tx> {
  return {
    async registrarIngresoEnTx(tx, contexto, persona, entrada) {
      const txDeCaja = comoTxDeCajaDeLaCobranza(tx);
      const r = await registrarIngresoDeDineroEnTx(txDeCaja, contexto, persona, {
        claveDeIdempotencia: entrada.clave,
        cajaId: entrada.cajaId,
        tercero: { nombre: entrada.terceroNombre },
        cobros: entrada.cobros.map((c) => ({
          medioDePagoId: c.medioDePagoId,
          cuentaDeCobroId: c.cuentaDeCobroId,
          importe: c.importe,
          ...(c.datos === undefined ? {} : { datos: sinAusentes(c.datos) }),
        })),
      });
      if (!r.ok) return { ok: false, error: codigoDeCaja(r.error) };
      const acto = await txDeCaja.movimientosDeDinero.obtener(
        contexto.empresaId,
        r.valor.movimientoDeDineroId,
      );
      if (acto === null)
        throw new Error("invariante rota: un ingreso recién registrado que no se lee");
      return {
        ok: true,
        valor: {
          ingresoId: r.valor.movimientoDeDineroId,
          sucursalId: acto.sucursalId,
          total: importeDesdeJson(r.valor.importe),
          yaExistia: r.valor.yaExistia,
        },
      };
    },
    async anularIngresoEnTx(tx, contexto, persona, entrada) {
      // Quien anula una cobranza a cuenta ya tiene su acción (gerente y administrador): anula el ingreso aunque lo haya cargado otro. `desdeElLibro`: el libro lo espeja quien llama.
      const r = await anularIngresoDeDineroEnTx(
        comoTxDeCajaDeLaCobranza(tx),
        contexto,
        persona,
        {
          claveDeIdempotencia: entrada.clave,
          movimientoDeDineroId: entrada.ingresoId,
          motivo: entrada.motivo,
        },
        {
          puedeAnularDeOtros: true,
          // Anular una cobranza a cuenta sigue pidiendo solo su permiso: la regla del efectivo para este camino espera al dueño (DEC-CAJ-143).
          puedeDevolver: true,
          desdeElLibro: true,
        },
      );
      return r.ok
        ? { ok: true, valor: { yaExistia: r.valor.yaExistia } }
        : { ok: false, error: codigoDeCaja(r.error) };
    },
  };
}
