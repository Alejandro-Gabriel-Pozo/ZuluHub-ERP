import type { Contexto } from "../contexto/contexto";
import type { RepositorioDeInterruptores } from "../modulos/empresas/publico";
import { facturarAntesDeCobrarEncendida } from "../modulos/ventas/publico";
import type { LecturaDeDerechosDeUso } from "../puertos/derechos-de-uso";

/** La perilla `facturar_antes_de_cobrar` de la empresa de la transacción, para quien no recibe el contexto (el control del cierre del día, DEC-1243). Sin contexto de empresa, lanza: falla cerrado. */
export function facturacionSinCobrarEnTx(
  derechos: LecturaDeDerechosDeUso,
  interruptoresDeEmpresa: Pick<RepositorioDeInterruptores, "ultimo">,
  contexto: Contexto,
) {
  return {
    encendida(): Promise<boolean> {
      if (contexto.tipo !== "OPERATIVO") {
        return Promise.reject(new Error("la perilla se lee con un contexto de empresa"));
      }
      return facturarAntesDeCobrarEncendida({ derechos, interruptoresDeEmpresa }, contexto);
    },
  };
}
