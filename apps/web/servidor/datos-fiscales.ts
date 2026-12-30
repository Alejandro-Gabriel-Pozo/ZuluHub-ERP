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
  return conLaEmpresa((contexto) => confirmarLosDatosFiscales(dependencias, contexto, pedido));
}
