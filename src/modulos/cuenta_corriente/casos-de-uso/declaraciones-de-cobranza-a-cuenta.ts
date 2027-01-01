import type {
  DeclaracionDeCaso,
  DeclaracionDeCasoDeUso,
} from "../../../capacidades/permisos/declaracion";

/**
 * La cobranza a cuenta del cliente y su saldo a favor (T1b; CC-013 del dueño, DEC-CCL-014): qué acción exige cada caso y cómo se repite. Cobrar exige además `ingresos_de_dinero.registrar` de Caja
 * (lo mira el caso de uso). Aplicar y deshacer comparten acción: el mismo permiso hace y deshace.
 */
export const DECLARACIONES_DE_COBRANZA_A_CUENTA = {
  cobrarACuenta: {
    accion: "cuenta_corriente.cobrar_a_cuenta",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: "test/integracion/cuenta-corriente-cobranza-a-cuenta.test.ts",
        it: "IDEMPOTENCIA: la misma cobranza dos veces deja un solo ingreso, un asiento por clase y una imputación",
      },
    },
  },
  cobrarDeuda: {
    accion: "cuenta_corriente.cobrar_a_cuenta",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: "test/integracion/cuenta-corriente-cobranza-a-cuenta.test.ts",
        it: "COBRAR DEUDA, IDEMPOTENCIA: el mismo pedido dos veces (seguidas o a la vez) cobra una; con otras deudas marcadas es otra clave reutilizada",
      },
    },
  },
  anularCobranzaACuenta: {
    accion: "cuenta_corriente.anular_cobranza_a_cuenta",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: "test/integracion/cuenta-corriente-cobranza-a-cuenta.test.ts",
        it: "ANULAR: espejo en el libro y en la caja, los cargos vuelven a quedar abiertos; repetir con la misma clave no escribe",
      },
    },
  },
  aplicarSaldoAFavor: {
    accion: "cuenta_corriente.aplicar_saldo_a_favor",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: "test/integracion/cuenta-corriente-cobranza-a-cuenta.test.ts",
        it: "APLICAR Y DESHACER: el saldo a favor baja la deuda y vuelve; repetir con la misma clave no aplica dos veces",
      },
    },
  },
  deshacerAplicacionDeSaldoAFavor: {
    accion: "cuenta_corriente.deshacer_saldo_a_favor",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: "test/integracion/cuenta-corriente-cobranza-a-cuenta.test.ts",
        it: "APLICAR Y DESHACER: el saldo a favor baja la deuda y vuelve; repetir con la misma clave no aplica dos veces",
      },
    },
  },
  // Dueño, 31/12/2026: se puede deshacer lo que una seña cubrió de una factura; quién lo hace lo decide el negocio (cerrado y delegable).
  deshacerSenaAplicada: {
    accion: "cuenta_corriente.deshacer_sena_aplicada",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: "test/integracion/facturacion-factura-de-estadia.test.ts",
        it: "repetir o tocar dos veces a la vez deshace una sola vez; el mismo identificador con otros datos se rechaza",
      },
    },
  },
} as const satisfies Record<string, DeclaracionDeCasoDeUso>;

/** T1b-2a: la vista previa del reparto (solo lectura) la ve quien puede cobrar a cuenta; el saldo a favor, quien ve la cuenta. */
export const DECLARACIONES_DE_CONSULTAS_DE_COBRANZA_A_CUENTA = {
  previsualizarCobranzaACuenta: { accion: "cuenta_corriente.cobrar_a_cuenta" },
  saldoAFavorDelCliente: { accion: "cuenta_corriente.ver" },
  // La hoja de «Aplicar saldo a favor» pide la acción de aplicar, no la de ver la cuenta (recepción, A-119): solo deudas abiertas y saldo a favor de sus sucursales.
  hojaParaAplicarSaldo: { accion: "cuenta_corriente.aplicar_saldo_a_favor" },
} as const satisfies Record<string, DeclaracionDeCaso>;

/** Las señas aplicadas a facturas, para deshacerlas: las ve quien ve la cuenta (DEC-CCL-058). */
export const DECLARACIONES_DE_SENAS_APLICADAS = {
  senasAplicadasDelCliente: { accion: "cuenta_corriente.ver" },
} as const satisfies Record<string, DeclaracionDeCaso>;

/** «Cobrar deuda» (DEC-CCL-030): buscar quién debe y ver su hoja piden la acción de cobrar a cuenta, no la de ver la cuenta. */
export const DECLARACIONES_DE_LECTURAS_DE_COBRAR_DEUDA = {
  buscarClientesConDeuda: { accion: "cuenta_corriente.cobrar_a_cuenta" },
  deudaParaCobrar: { accion: "cuenta_corriente.cobrar_a_cuenta" },
  previsualizarCobrarDeuda: { accion: "cuenta_corriente.cobrar_a_cuenta" },
  cobroDeDeudaPorClave: { accion: "cuenta_corriente.cobrar_a_cuenta" },
  cobroReciente: { accion: "cuenta_corriente.cobrar_a_cuenta" },
} as const satisfies Record<string, DeclaracionDeCaso>;
