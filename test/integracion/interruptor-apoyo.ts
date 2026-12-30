import type { ContextoOperativo } from "../../src/contexto/contexto";
import type { ReglasDeEmpresa } from "../../src/capacidades/permisos/empresa";
import { crearConfiguracionDeLaEmpresa } from "../../src/modulos/empresas/publico";
import { valorDe, type MundoDeVentas } from "./ventas-apoyo";

/** La configuración de la empresa sobre la base de prueba, como la arma la composición. */
export function configuracionDePrueba(m: MundoDeVentas, reglas: ReglasDeEmpresa = m.reglas) {
  return crearConfiguracionDeLaEmpresa({ transacciones: m.entorno, reglas });
}

/** El gerente enciende el «Cobro de señas» desde la configuración (además, el plan lo tiene que incluir). Repetirlo no hace nada. */
export async function encenderCobroDeSenas(
  m: MundoDeVentas,
  gerente: ContextoOperativo,
): Promise<void> {
  const config = configuracionDePrueba(m);
  valorDe(
    await config.cambiarInterruptor(gerente, {
      clave: "cobro_de_senas",
      encendido: true,
      numeroVisto: 0,
    }),
  );
}
