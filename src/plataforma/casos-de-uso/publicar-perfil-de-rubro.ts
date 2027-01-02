import { validarVocabulario } from "../../capacidades/vocabulario/vocabulario";
import type { ContextoDePlataforma } from "../../contexto/contexto";
import {
  decidirPublicacionDePerfil,
  traducirErroresDePlanes,
  type ErrorAlDecidirPublicacion,
} from "../../modulos/planes/publico";
import { err, ok, type Resultado } from "../../primitivas/resultado/resultado";
import type { DeclaracionDeAccionDePlataforma } from "../consultas/declaraciones";
import { validarLargoDelMotivo, validarNumeroEsperado } from "../dominio/formas-de-entrada";
import {
  aplanarError,
  ejecutarCasoDeMarcasYPlanes,
  type DependenciasDeMarcasYPlanes,
  type ErrorComunDeMarcasYPlanes,
  type ErrorPlano,
} from "./marcas-y-planes-comun";

/** La operación con la que se guarda la clave de idempotencia (la tabla exige `^[a-z_.]+$`). */
export const OPERACION_PUBLICAR_PERFIL_DE_RUBRO = "perfiles.publicar";

export const DECLARACION_DE_PUBLICAR_PERFIL_DE_RUBRO = {
  accion: "perfiles.publicar",
} as const satisfies DeclaracionDeAccionDePlataforma;

export type EntradaDePublicarPerfilDeRubro = Readonly<{
  claveDeIdempotencia: string;
  /** El rubro (`barberia`). Publicar de nuevo el mismo código es una versión nueva. */
  codigo: string;
  nombre: string;
  /** Clave de texto → palabra del rubro. Solo claves del catálogo, con los mismos marcadores. */
  vocabulario: Readonly<Record<string, string>>;
  /** Los módulos que el perfil enciende al dar de alta una empresa. */
  modulos: readonly string[];
  motivo: string;
  /** El número de la última versión de este código que vio quien publica, o `null` si no había. */
  numeroEsperado: number | null;
}>;

/** `alcanzaAEmpresas`: a cuántas empresas les cambian las palabras con esta versión. */
export type SalidaDePublicarPerfilDeRubro = Readonly<{ numero: number; alcanzaAEmpresas: number }>;

const MOTIVOS_QUE_ADMITE = [
  "CODIGO_DE_PERFIL_INVALIDO",
  "NOMBRE_DE_PERFIL_INVALIDO",
  "MOTIVO_OBLIGATORIO",
  "VERSION_DESACTUALIZADA",
] as const;

type ErrorDeTexto = Extract<ReturnType<typeof validarVocabulario>, { ok: false }>["error"];
type ErrorPropio =
  ErrorAlDecidirPublicacion | ErrorDeTexto | "NUMERO_ESPERADO_INVALIDO" | "MOTIVO_DEMASIADO_LARGO";

export type ErrorAlPublicarPerfilDeRubro = ErrorPlano<
  ErrorComunDeMarcasYPlanes | ErrorPropio | (typeof MOTIVOS_QUE_ADMITE)[number]
>;

type Pedido = Readonly<{
  codigo: string;
  nombre: string;
  vocabulario: Readonly<Record<string, string>>;
  modulos: readonly string[];
  motivo: string;
  numeroEsperado: number | null;
}>;

/** El vocabulario como pares: un objeto con las claves de texto por campos podría parecer un secreto a la auditoría. */
const comoPares = (vocabulario: Readonly<Record<string, string>>) =>
  Object.keys(vocabulario)
    .sort()
    .map((texto) => ({ texto, reemplazo: vocabulario[texto] as string }));

/**
 * Publicar una versión de un perfil de rubro (0450). Contexto de PLATAFORMA, solo ADMIN. Solo inserción: la
 * versión nueva vale para toda empresa que tenga ese perfil (DEC-DOM-002). Dos publicaciones desde el mismo
 * `numeroEsperado`: una gana y la otra es `VERSION_DESACTUALIZADA`.
 */
export function armarPublicarPerfilDeRubro(dependencias: DependenciasDeMarcasYPlanes) {
  return async function publicarPerfilDeRubro(
    contexto: ContextoDePlataforma,
    entrada: EntradaDePublicarPerfilDeRubro,
  ): Promise<Resultado<SalidaDePublicarPerfilDeRubro, ErrorAlPublicarPerfilDeRubro>> {
    const resultado = await ejecutarCasoDeMarcasYPlanes<
      SalidaDePublicarPerfilDeRubro,
      Pedido,
      ErrorPropio
    >(dependencias, {
      contexto,
      accion: DECLARACION_DE_PUBLICAR_PERFIL_DE_RUBRO.accion,
      operacion: OPERACION_PUBLICAR_PERFIL_DE_RUBRO,
      claveDeIdempotencia: entrada.claveDeIdempotencia,
      validar: () => {
        const vocabulario = validarVocabulario(entrada.vocabulario);
        if (!vocabulario.ok) return vocabulario;
        const motivo = validarLargoDelMotivo(entrada.motivo);
        if (!motivo.ok) return motivo;
        const numero = validarNumeroEsperado(entrada.numeroEsperado);
        if (!numero.ok) return numero;
        const pedido = {
          codigo: entrada.codigo,
          nombre: entrada.nombre,
          modulos: [...entrada.modulos],
          motivo: motivo.valor.trim(),
          numeroEsperado: numero.valor,
        };
        return ok({
          entrada: { ...pedido, vocabulario: comoPares(vocabulario.valor) },
          valor: { ...pedido, vocabulario: vocabulario.valor },
        });
      },
      trabajar: async (tx, pedido) => {
        const actual = await tx.planes.ultimaVersionDePerfil(pedido.codigo);
        const decision = decidirPublicacionDePerfil(
          pedido,
          actual,
          new Set(Object.keys(dependencias.catalogoDeModulos)),
        );
        if (!decision.ok) return err(decision.error);
        const publicada = await tx.planes.publicarPerfil({
          codigo: pedido.codigo,
          numero: decision.valor.numero,
          nombre: pedido.nombre,
          vocabulario: pedido.vocabulario,
          modulos: decision.valor.modulos,
          motivo: decision.valor.motivo,
        });
        const constancia = {
          accion: "PERFIL_DE_RUBRO_PUBLICADO",
          entidad: "perfil_de_rubro",
          entidadId: publicada.id,
          antes:
            actual === null
              ? null
              : { numero: actual.numero, nombre: actual.nombre, modulos: [...actual.modulos] },
          despues: {
            codigo: pedido.codigo,
            numero: publicada.numero,
            nombre: pedido.nombre,
            modulos: [...decision.valor.modulos],
            vocabulario: comoPares(pedido.vocabulario),
            motivo: decision.valor.motivo,
          },
        } as const;
        const alcanzaAEmpresas = await tx.planes.empresasConElPerfil(pedido.codigo);
        return ok({
          salida: { numero: publicada.numero, alcanzaAEmpresas },
          constancias: [constancia],
        });
      },
      comoRepeticion: (guardado) => guardado,
    });
    return aplanarError(traducirErroresDePlanes(resultado, MOTIVOS_QUE_ADMITE));
  };
}
