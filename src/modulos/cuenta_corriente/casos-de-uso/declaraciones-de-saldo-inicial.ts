import type {
  DeclaracionDeCaso,
  DeclaracionDeCasoDeUso,
} from "../../../capacidades/permisos/declaracion";

/** El saldo inicial de un cliente (0277): cargar y anular comparten acción (gerente o administrador), como hacer y deshacer una compensación. */
export const DECLARACIONES_DE_SALDO_INICIAL = {
  cargarSaldoInicial: {
    accion: "cuenta_corriente.cargar_saldo_inicial",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: "test/integracion/cuenta-corriente-saldo-inicial.test.ts",
        it: "el mismo pedido dos veces a la vez deja un solo cargo; con otro importe la misma clave se rechaza",
      },
    },
  },
  anularSaldoInicial: {
    accion: "cuenta_corriente.cargar_saldo_inicial",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: "test/integracion/cuenta-corriente-saldo-inicial.test.ts",
        it: "anular deja el espejo y permite cargar de nuevo; repetir la anulación no duplica el espejo",
      },
    },
  },
} as const satisfies Record<string, DeclaracionDeCasoDeUso>;

/** La pantalla del saldo inicial: solo lectura, para quien puede cargarlo. */
export const DECLARACIONES_DE_CONSULTAS_DE_SALDO_INICIAL = {
  hojaDelSaldoInicial: { accion: "cuenta_corriente.cargar_saldo_inicial" },
} as const satisfies Record<string, DeclaracionDeCaso>;
