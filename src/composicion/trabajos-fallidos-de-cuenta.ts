import { contextoDeSistema } from "../modulos/fiscal/publico";
import type { EmpresaId } from "../primitivas/identificadores/marca";
import { ok } from "../primitivas/resultado/resultado";
import { TRABAJO_CARGAR_FACTURA_A_CUENTA } from "./barrido-de-facturas-a-cuenta";
import type { Conexiones } from "./conexiones";
import { TRABAJO_APLICAR_NOTA_DE_CREDITO } from "./notas-de-credito-a-cuenta";
import { tipoDeFalla } from "./tipo-de-falla";

/**
 * Los trabajos que cargan facturas y aplican notas de crédito a la cuenta del cliente (A y B) se reintentan solos y, si no hay caso (la persona que emitió el comprobante ya no tiene acceso, o los datos están rotos), quedan
 * FALLIDOS. La carga de una factura (y su nota de crédito, una vez cargada) se reintenta una vez por día (`reintento-diario.ts`), así que este conteo es de intentos fallidos, no de facturas; la factura sin cargar además sale en «Para revisar». El cron los CUENTA en cada pasada, por empresa y por tipo, y los devuelve en su respuesta: solo identificadores y
 * números (nunca el error completo, los datos del trabajo ni datos de personas). Contar no frena nada ni vuelve fallido al cron.
 * Previene: una factura o una nota que no llegó a la cuenta del cliente sin que nadie lo sepa. Chequeo: `test/integracion/trabajos-fallidos-de-cuenta.test.ts`.
 */
export type FallidosDeUnaEmpresa = Readonly<{
  empresaId: EmpresaId;
  tipo: string;
  total: number;
  /** De ellos, los que terminaron porque quien emitió el comprobante ya no tiene acceso. */
  sinAcceso: number;
}>;

export type ResumenDeFallidosDeCuenta = Readonly<{
  /** Solo las empresas que tienen algo fallido (cero filas: nada que mirar). */
  porEmpresa: readonly FallidosDeUnaEmpresa[];
  /** Empresas cuyo conteo no se pudo hacer (el tipo de la falla, nunca su mensaje). */
  fallas: readonly string[];
}>;

const TIPOS = [TRABAJO_CARGAR_FACTURA_A_CUENTA, TRABAJO_APLICAR_NOTA_DE_CREDITO] as const;

export async function contarFallidosDeCuenta(
  conexiones: Conexiones,
  empresas: readonly EmpresaId[],
  ahora: Date,
): Promise<ResumenDeFallidosDeCuenta> {
  const porEmpresa: FallidosDeUnaEmpresa[] = [];
  const fallas: string[] = [];
  for (const empresa of empresas) {
    try {
      const r = await conexiones
        .transaccionesDeApp()
        .ejecutar({ contexto: contextoDeSistema(empresa, ahora) }, async (tx) => {
          const filas: FallidosDeUnaEmpresa[] = [];
          for (const tipo of TIPOS) {
            const c = await tx.trabajos.contarFallidos(empresa, tipo);
            if (c.total > 0) filas.push({ empresaId: empresa, tipo, ...c });
          }
          return ok(filas);
        });
      if (r.ok) porEmpresa.push(...r.valor);
      else fallas.push(r.error.tipo);
    } catch (error) {
      fallas.push(tipoDeFalla(error));
    }
  }
  return { porEmpresa, fallas: [...new Set(fallas)].sort() };
}
