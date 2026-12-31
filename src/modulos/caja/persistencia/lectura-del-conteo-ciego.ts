import type { ClaveDeInterruptor } from "../../../capacidades/planes/interruptores-del-negocio";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { LecturaDeConstancias } from "../../../puertos/auditoria";
import type { RepositorioDeInterruptores } from "../../empresas/publico";
import { ACCION_DE_CONTEO_DECLARADO, INTERRUPTOR_DE_CONTEO_CIEGO } from "../dominio/conteo-ciego";
import type { SesionGuardada } from "./repositorio-de-sesiones";

export type LecturaDelConteoCiego = Readonly<{
  interruptoresDeEmpresa: Pick<RepositorioDeInterruptores, "ultimo">;
  constancias: LecturaDeConstancias;
}>;

export async function conteoCiegoEncendido(
  tx: Pick<LecturaDelConteoCiego, "interruptoresDeEmpresa">,
  empresa: EmpresaId,
): Promise<boolean> {
  // `satisfies`: la clave que se lee tiene que ser la de la lista de interruptores que cambia «Configuración».
  const ultimo = await tx.interruptoresDeEmpresa.ultimo(
    empresa,
    INTERRUPTOR_DE_CONTEO_CIEGO satisfies ClaveDeInterruptor,
  );
  return ultimo?.encendido === true;
}

export type ConteoDeclarado = Readonly<{ intento: string; contado: string }>;

/** Los conteos confirmados del cierre EN CURSO, en orden (`intento` y `contado` como texto JSON). Sin cierre en curso, ninguno: cancelar y volver a contar pide confirmar otra vez. */
export async function declaradosDelCierre(
  tx: Pick<LecturaDelConteoCiego, "constancias">,
  empresa: EmpresaId,
  sesion: SesionGuardada,
): Promise<readonly ConteoDeclarado[]> {
  if (sesion.estado !== "EN_CIERRE" || sesion.cierreIniciadoEn === null) return [];
  const cierre = sesion.cierreIniciadoEn.toISOString();
  const registros = await tx.constancias.deLaEntidad(
    empresa,
    ACCION_DE_CONTEO_DECLARADO,
    "sesion_caja",
    sesion.id,
    sesion.abiertaEn,
  );
  return registros
    .filter((r) => r["cierre"] === cierre)
    .map((r) => ({ intento: JSON.stringify(r["intento"]), contado: JSON.stringify(r["contado"]) }));
}

/**
 * Si se puede mostrar lo esperado de la sesión y cuántos conteos se confirmaron en este cierre. Con el conteo ciego apagado, siempre; encendido, solo con la sesión cerrada o con un conteo confirmado.
 */
export async function visibilidadDelEsperado(
  tx: LecturaDelConteoCiego,
  empresa: EmpresaId,
  sesion: SesionGuardada,
): Promise<Readonly<{ conteoCiego: boolean; declaraciones: number; verEsperado: boolean }>> {
  const conteoCiego = await conteoCiegoEncendido(tx, empresa);
  if (!conteoCiego) return { conteoCiego, declaraciones: 0, verEsperado: true };
  const declaraciones = (await declaradosDelCierre(tx, empresa, sesion)).length;
  return {
    conteoCiego,
    declaraciones,
    verEsperado: sesion.estado === "CERRADA" || declaraciones > 0,
  };
}
