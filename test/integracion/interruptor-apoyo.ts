import type { ReglasDeEmpresa } from "../../src/capacidades/permisos/empresa";
import { crearConfiguracionDeLaEmpresa } from "../../src/modulos/empresas/publico";
import type { MundoDeVentas } from "./ventas-apoyo";

/** La configuración de la empresa sobre la base de prueba, como la arma la composición. */
export function configuracionDePrueba(m: MundoDeVentas, reglas: ReglasDeEmpresa = m.reglas) {
  return crearConfiguracionDeLaEmpresa({ transacciones: m.entorno, reglas });
}
