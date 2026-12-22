import type {
  DeclaracionDeCaso,
  DeclaracionDeCasoDeUso,
} from "../../../capacidades/permisos/declaracion";

/**
 * La compensación entre las dos cuentas de una parte (C; DEC-CCL-023): qué acción exige cada caso y cómo se repite. Compensar y anular la compensación comparten acción: el mismo permiso hace y deshace (como
 * aplicar y deshacer un saldo a favor).
 */
export const DECLARACIONES_DE_COMPENSACION = {
  compensarCuentas: {
    accion: "cuenta_corriente.compensar",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: "test/integracion/cuenta-corriente-compensacion.test.ts",
        it: "IDEMPOTENCIA: la misma compensación dos veces deja un asiento por lado, sus imputaciones y una sola fila",
      },
    },
  },
  anularCompensacion: {
    accion: "cuenta_corriente.compensar",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: "test/integracion/cuenta-corriente-compensacion.test.ts",
        it: "ANULAR: los dos espejos vuelven abiertas las facturas; repetir con la misma clave no escribe y otra clave dice que ya estaba anulada",
      },
    },
  },
} as const satisfies Record<string, DeclaracionDeCasoDeUso>;

/** La hoja de «Compensar cuentas» (D): solo lectura; la ve quien ve la cuenta (el número de las facturas no pide otro permiso). */
export const DECLARACIONES_DE_CONSULTAS_DE_COMPENSACION = {
  hojaDeLaCompensacion: { accion: "cuenta_corriente.ver" },
} as const satisfies Record<string, DeclaracionDeCaso>;
