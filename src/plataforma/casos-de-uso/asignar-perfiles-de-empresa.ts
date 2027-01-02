import type { ContextoDePlataforma } from "../../contexto/contexto";
import {
  decidirAsignacionDePerfiles,
  traducirErroresDePlanes,
  type ErrorAlDecidirAsignacion,
} from "../../modulos/planes/publico";
import { empresaId as comoEmpresaId, type EmpresaId } from "../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../primitivas/resultado/resultado";
import type { DeclaracionDeAccionDePlataforma } from "../consultas/declaraciones";
import { validarLargoDelMotivo, validarNumeroEsperado } from "../dominio/formas-de-entrada";
import { uuidDesdeTexto } from "../dominio/soporte/consulta";
import {
  aplanarError,
  auditarEnLasEmpresas,
  ejecutarCasoDeMarcasYPlanes,
  type DependenciasDeMarcasYPlanes,
  type ErrorComunDeMarcasYPlanes,
  type ErrorPlano,
} from "./marcas-y-planes-comun";

/** La operación con la que se guarda la clave de idempotencia (la tabla exige `^[a-z_.]+$`). */
export const OPERACION_ASIGNAR_PERFILES = "perfiles.asignar";

export const DECLARACION_DE_ASIGNAR_PERFILES_DE_EMPRESA = {
  accion: "perfiles.asignar",
} as const satisfies DeclaracionDeAccionDePlataforma;

export type EntradaDeAsignarPerfilesDeEmpresa = Readonly<{
  claveDeIdempotencia: string;
  empresaId: string;
  /** Códigos de rubro en orden (gana el primero). Vacía: la empresa vuelve a los textos base. */
  perfiles: readonly string[];
  motivo: string;
  /** El número de la última asignación de esta empresa que vio quien decide, o `null` si no había. */
  numeroEsperado: number | null;
}>;

export type SalidaDeAsignarPerfilesDeEmpresa = Readonly<{ numero: number }>;

const MOTIVOS_QUE_ADMITE = [
  "EMPRESA_NO_ENCONTRADA",
  "PERFIL_NO_ENCONTRADO",
  "MOTIVO_OBLIGATORIO",
  "VERSION_DESACTUALIZADA",
] as const;

type ErrorPropio =
  | ErrorAlDecidirAsignacion
  | "EMPRESA_NO_ENCONTRADA"
  | "ID_INVALIDO"
  | "NUMERO_ESPERADO_INVALIDO"
  | "MOTIVO_DEMASIADO_LARGO";

export type ErrorAlAsignarPerfiles = ErrorPlano<
  ErrorComunDeMarcasYPlanes | ErrorPropio | (typeof MOTIVOS_QUE_ADMITE)[number]
>;

type Pedido = Readonly<{
  empresaId: EmpresaId;
  perfiles: readonly string[];
  motivo: string;
  numeroEsperado: number | null;
}>;

/**
 * Asignar los perfiles de rubro de una empresa (0450). Contexto de PLATAFORMA, solo ADMIN. Solo inserción:
 * «la última decisión manda». Cambia las PALABRAS que ve la empresa; no enciende ni apaga módulos (eso lo
 * hace el alta, y después mandan los módulos activos). Dos asignaciones desde el mismo `numeroEsperado`: una
 * gana y la otra es `VERSION_DESACTUALIZADA`. Deja la constancia en la plataforma y en la empresa.
 */
export function armarAsignarPerfilesDeEmpresa(dependencias: DependenciasDeMarcasYPlanes) {
  return async function asignarPerfilesDeEmpresa(
    contexto: ContextoDePlataforma,
    entrada: EntradaDeAsignarPerfilesDeEmpresa,
  ): Promise<Resultado<SalidaDeAsignarPerfilesDeEmpresa, ErrorAlAsignarPerfiles>> {
    const resultado = await ejecutarCasoDeMarcasYPlanes<
      SalidaDeAsignarPerfilesDeEmpresa,
      Pedido,
      ErrorPropio
    >(dependencias, {
      contexto,
      accion: DECLARACION_DE_ASIGNAR_PERFILES_DE_EMPRESA.accion,
      operacion: OPERACION_ASIGNAR_PERFILES,
      claveDeIdempotencia: entrada.claveDeIdempotencia,
      validar: () => {
        const empresa = uuidDesdeTexto(entrada.empresaId);
        if (!empresa.ok) return empresa;
        const motivo = validarLargoDelMotivo(entrada.motivo);
        if (!motivo.ok) return motivo;
        const numero = validarNumeroEsperado(entrada.numeroEsperado);
        if (!numero.ok) return numero;
        const pedido = {
          perfiles: [...entrada.perfiles],
          motivo: motivo.valor.trim(),
          numeroEsperado: numero.valor,
        };
        return ok({
          entrada: { ...pedido, empresaId: empresa.valor },
          valor: { ...pedido, empresaId: comoEmpresaId(empresa.valor) },
        });
      },
      trabajar: async (tx, pedido) => {
        if ((await tx.planes.tenantDeLaEmpresa(pedido.empresaId)) === null) {
          return err("EMPRESA_NO_ENCONTRADA");
        }
        const actual = await tx.planes.ultimaAsignacionDePerfiles(pedido.empresaId);
        const decision = decidirAsignacionDePerfiles(
          pedido,
          actual,
          await tx.planes.codigosDePerfilPublicados(pedido.perfiles),
        );
        if (!decision.ok) return err(decision.error);
        const asignada = await tx.planes.asignarPerfiles({
          empresaId: pedido.empresaId,
          numero: decision.valor.numero,
          perfiles: pedido.perfiles,
          motivo: decision.valor.motivo,
        });
        const constancia = {
          accion: "PERFILES_ASIGNADOS",
          entidad: "perfil_de_empresa",
          entidadId: asignada.id,
          antes: actual === null ? null : { numero: actual.numero, perfiles: [...actual.perfiles] },
          despues: {
            empresaId: pedido.empresaId,
            numero: asignada.numero,
            perfiles: [...pedido.perfiles],
            motivo: decision.valor.motivo,
          },
        } as const;
        await auditarEnLasEmpresas(tx, [pedido.empresaId], constancia);
        return ok({ salida: { numero: asignada.numero }, constancias: [constancia] });
      },
      comoRepeticion: (guardado) => guardado,
    });
    return aplanarError(traducirErroresDePlanes(resultado, MOTIVOS_QUE_ADMITE));
  };
}
