import "server-only";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  confirmarLosDatosFiscales,
  listarSinConfirmar,
  type DependenciasDeDatosFiscalesWeb,
  type SinConfirmarParaLaPantalla,
} from "../../../src/composicion/datos-fiscales-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { errorConElPermisoQueFalta } from "./permisos-de-la-persona";
import { dependenciasDeSesion } from "./sesion";

const dependencias: DependenciasDeDatosFiscalesWeb = {
  consultas: web.consultasDeCompras,
  casosDeUso: web.casosDeUsoDeCompras,
  respuesta: dependenciasDeSesion.respuesta,
};

export function cargarLoSinConfirmar(
  contexto: ContextoOperativo,
): Promise<Respuesta<SinConfirmarParaLaPantalla>> {
  return listarSinConfirmar(dependencias, contexto);
}

export function confirmarLosDatosFiscalesDelFormulario(
  pedido: unknown,
): ReturnType<typeof confirmarLosDatosFiscales> {
  return conLaEmpresa(async (contexto) => {
    const r = await confirmarLosDatosFiscales(dependencias, contexto, pedido);
    // Sin el permiso (lo perdió con la hoja abierta) se nombra cuál falta (DEC-PAN-138).
    return r.ok
      ? r
      : {
          ok: false,
          error: await errorConElPermisoQueFalta(contexto, r.error, ["compras.corregir"]),
        };
  });
}
