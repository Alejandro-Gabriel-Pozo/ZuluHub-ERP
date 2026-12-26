import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import { exigirAcciones } from "../../../capacidades/permisos/exigir";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { comprobarQueOpera, type EmpresaNoOpera } from "../../../contexto/estados";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { Auditoria } from "../../../puertos/auditoria";
import type { CargaDeAutorizacion } from "../../../puertos/autorizacion";
import {
  esErrorDePersistencia,
  type ErrorDePersistencia,
  type Transacciones,
} from "../../../puertos/transacciones";
import { cargarEstadosDeLaEmpresa } from "../../empresas/publico";
import {
  listaDeMotivosDesdeTexto,
  textoDeMotivoDesdeTexto,
  tipoDeMotivoDesdeTexto,
  type ListaDeMotivos,
} from "../dominio/motivo";
import type { MotivoDeEmpresa, RepositorioDeMotivos } from "../persistencia/repositorio-de-motivos";

export type TxDeMotivos = Readonly<{
  motivos: RepositorioDeMotivos;
  autorizacion: CargaDeAutorizacion;
  auditoria: Auditoria;
}> &
  Parameters<typeof cargarEstadosDeLaEmpresa>[0];

export type DependenciasDeMotivos = Readonly<{
  transacciones: Transacciones<TxDeMotivos>;
  reglas: ReglasDeEmpresa;
}>;

export type ErrorDeMotivos =
  | MotivoDeRechazo
  | EmpresaNoOpera
  | ErrorDePersistencia
  | "SIN_PERMISO"
  | "SUCURSAL_FUERA_DE_ALCANCE"
  | "IDENTIFICADOR_INVALIDO"
  | "LISTA_INVALIDA"
  | "TIPO_INVALIDO"
  | "MOTIVO_TEXTO_INVALIDO"
  | "MOTIVO_YA_EXISTE"
  | "MOTIVO_NO_ENCONTRADO"
  | "MOTIVO_FIJO"
  | "MOTIVO_ULTIMO_DEL_TIPO"
  | "VERSION_DESACTUALIZADA"
  | "CLAVE_REUTILIZADA";

type R<S> = Resultado<S, ErrorDeMotivos>;
type Detalle = NonNullable<Parameters<Auditoria["registrar"]>[0]["despues"]>;

/** Lo que la base frena y el usuario puede provocar (también con una carrera). Lo demás sale como el error de persistencia que es. */
const POR_RESTRICCION: Readonly<Record<string, ErrorDeMotivos>> = {
  motivo_texto_activo_uk: "MOTIVO_YA_EXISTE",
  motivo_otro_fijo: "MOTIVO_FIJO",
  motivo_ultimo_del_tipo: "MOTIVO_ULTIMO_DEL_TIPO",
};

function traducir<T>(resultado: R<T>): R<T> {
  if (resultado.ok || !esErrorDePersistencia(resultado.error)) return resultado;
  const restriccion = "restriccion" in resultado.error ? resultado.error.restriccion : null;
  const codigo = restriccion === null ? undefined : POR_RESTRICCION[restriccion];
  return codigo === undefined ? resultado : err(codigo);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Primer paso de todo: el guard del servidor, que la empresa opere y alcance sobre TODAS las sucursales (los motivos son de toda la
 * empresa). Todo se lee dentro de la transacción.
 */
async function autorizar(
  tx: TxDeMotivos,
  contexto: ContextoOperativo,
  reglas: ReglasDeEmpresa,
): Promise<R<string>> {
  if (contexto.personaId === null) return err("SIN_PERMISO");
  const permiso = await exigirAcciones(reglas, ["motivos.administrar"], () =>
    tx.autorizacion.delActor(contexto),
  );
  if (!permiso.ok) return permiso;
  const opera = comprobarQueOpera(
    contexto.empresaId,
    await cargarEstadosDeLaEmpresa(tx, contexto.empresaId),
  );
  if (!opera.ok) return opera;
  return (await tx.autorizacion.sucursalesDelActor(contexto)) === "TODAS"
    ? ok(contexto.personaId)
    : err("SUCURSAL_FUERA_DE_ALCANCE");
}

async function auditar(
  tx: TxDeMotivos,
  contexto: ContextoOperativo,
  persona: string,
  accion: string,
  motivo: MotivoDeEmpresa,
  antes?: Detalle,
  despues?: Detalle,
) {
  await tx.auditoria.registrar({
    empresaId: contexto.empresaId,
    actorPersonaId: persona as NonNullable<ContextoOperativo["personaId"]>,
    accion,
    entidad: "motivo",
    entidadId: motivo.id,
    ...(antes === undefined ? {} : { antes }),
    despues: { lista: motivo.lista, ...despues },
  });
}

export function crearCasosDeUsoDeMotivos(d: DependenciasDeMotivos) {
  const ejecutar = async <T>(
    contexto: ContextoOperativo,
    trabajo: (tx: TxDeMotivos, persona: string) => Promise<R<T>>,
  ): Promise<R<T>> =>
    traducir(
      await d.transacciones.ejecutar({ contexto }, async (tx): Promise<R<T>> => {
        const persona = await autorizar(tx, contexto, d.reglas);
        return persona.ok ? trabajo(tx, persona.valor) : persona;
      }),
    );

  return {
    /** Los motivos de una lista, desactivados incluidos. Solo lee. */
    listarMotivos(
      contexto: ContextoOperativo,
      entrada: Readonly<{ lista: string }>,
    ): Promise<R<readonly MotivoDeEmpresa[]>> {
      const lista = listaDeMotivosDesdeTexto(entrada.lista);
      if (!lista.ok) return Promise.resolve(lista);
      return ejecutar(contexto, async (tx) =>
        ok(await tx.motivos.listar(contexto.empresaId, lista.valor)),
      );
    },

    /** El mismo pedido otra vez (mismo id y contenido) devuelve el motivo ya creado, sin escribir ni auditar. */
    async crearMotivo(
      contexto: ContextoOperativo,
      entrada: Readonly<{ id: string; lista: string; tipo: string; texto: string }>,
    ): Promise<R<Readonly<{ motivo: MotivoDeEmpresa; yaExistia: boolean }>>> {
      if (!UUID.test(entrada.id)) return err("IDENTIFICADOR_INVALIDO");
      const lista = listaDeMotivosDesdeTexto(entrada.lista);
      if (!lista.ok) return lista;
      const tipo = tipoDeMotivoDesdeTexto(lista.valor, entrada.tipo);
      if (!tipo.ok) return tipo;
      const texto = textoDeMotivoDesdeTexto(entrada.texto);
      if (!texto.ok) return texto;
      return ejecutar<{ motivo: MotivoDeEmpresa; yaExistia: boolean }>(
        contexto,
        async (tx, persona) => {
          const previo = await tx.motivos.obtener(contexto.empresaId, entrada.id);
          if (previo !== null) {
            return previo.lista === lista.valor &&
              previo.tipo === tipo.valor &&
              previo.texto === texto.valor
              ? ok({ motivo: previo, yaExistia: true })
              : err("CLAVE_REUTILIZADA");
          }
          const existentes = await tx.motivos.listar(contexto.empresaId, lista.valor);
          const creado = await tx.motivos.insertar(contexto.empresaId, {
            id: entrada.id,
            lista: lista.valor,
            tipo: tipo.valor,
            texto: texto.valor,
            orden: Math.max(0, ...existentes.map((m) => m.orden)) + 1,
            creadoPor: persona,
          });
          if (creado === undefined) return err("MOTIVO_YA_EXISTE");
          await auditar(tx, contexto, persona, "MOTIVO_CREADO", creado, undefined, {
            tipo: creado.tipo,
            texto: creado.texto,
          });
          return ok({ motivo: creado, yaExistia: false });
        },
      );
    },

    /** Para errores de escritura: lo ya guardado en las operaciones conserva el texto de su momento. */
    async corregirMotivo(
      contexto: ContextoOperativo,
      entrada: Readonly<{ motivoId: string; texto: string; versionEsperada: number }>,
    ): Promise<R<MotivoDeEmpresa>> {
      if (!UUID.test(entrada.motivoId)) return err("IDENTIFICADOR_INVALIDO");
      const texto = textoDeMotivoDesdeTexto(entrada.texto);
      if (!texto.ok) return texto;
      return ejecutar(contexto, async (tx, persona) => {
        const actual = await tx.motivos.bloquear(contexto.empresaId, entrada.motivoId);
        if (actual === null) return err("MOTIVO_NO_ENCONTRADO");
        if (actual.fijo) return err("MOTIVO_FIJO");
        if (actual.texto === texto.valor) return ok(actual);
        const nuevo = await tx.motivos.cambiar(
          contexto.empresaId,
          actual.id,
          entrada.versionEsperada,
          { texto: texto.valor },
        );
        if (nuevo === null) return err("VERSION_DESACTUALIZADA");
        await auditar(
          tx,
          contexto,
          persona,
          "MOTIVO_CORREGIDO",
          nuevo,
          { texto: actual.texto },
          { texto: nuevo.texto },
        );
        return ok(nuevo);
      });
    },

    /** Desactivar o reactivar. Pedir el estado que ya tiene es éxito sin escribir, aunque la versión sea vieja. */
    async activarMotivo(
      contexto: ContextoOperativo,
      entrada: Readonly<{ motivoId: string; activo: boolean; versionEsperada: number }>,
    ): Promise<R<MotivoDeEmpresa>> {
      if (!UUID.test(entrada.motivoId)) return err("IDENTIFICADOR_INVALIDO");
      return ejecutar(contexto, async (tx, persona) => {
        const actual = await tx.motivos.bloquear(contexto.empresaId, entrada.motivoId);
        if (actual === null) return err("MOTIVO_NO_ENCONTRADO");
        if (actual.activo === entrada.activo) return ok(actual);
        if (actual.fijo) return err("MOTIVO_FIJO");
        const nuevo = await tx.motivos.cambiar(
          contexto.empresaId,
          actual.id,
          entrada.versionEsperada,
          { activo: entrada.activo },
        );
        if (nuevo === null) return err("VERSION_DESACTUALIZADA");
        await auditar(
          tx,
          contexto,
          persona,
          entrada.activo ? "MOTIVO_REACTIVADO" : "MOTIVO_DESACTIVADO",
          nuevo,
          { activo: actual.activo },
          { activo: nuevo.activo },
        );
        return ok(nuevo);
      });
    },

    /**
     * «Subir» y «Bajar»: la pantalla manda el orden completo de los ACTIVOS. Si ya no son esos (alguien agregó o desactivó),
     * `VERSION_DESACTUALIZADA`. El mismo orden otra vez no escribe ni audita.
     */
    async ordenarMotivos(
      contexto: ContextoOperativo,
      entrada: Readonly<{ lista: string; ids: readonly string[] }>,
    ): Promise<R<readonly MotivoDeEmpresa[]>> {
      const lista: Resultado<ListaDeMotivos, "LISTA_INVALIDA"> = listaDeMotivosDesdeTexto(
        entrada.lista,
      );
      if (!lista.ok) return lista;
      return ejecutar(contexto, async (tx, persona) => {
        const todos = await tx.motivos.listar(contexto.empresaId, lista.valor);
        const activos = todos.filter((m) => m.activo);
        const pedidos = new Set(entrada.ids);
        if (
          pedidos.size !== entrada.ids.length ||
          pedidos.size !== activos.length ||
          !activos.every((m) => pedidos.has(m.id))
        ) {
          return err("VERSION_DESACTUALIZADA");
        }
        if (activos.every((m, i) => entrada.ids[i] === m.id)) return ok(todos);
        const porId = new Map(activos.map((m) => [m.id, m]));
        for (const [i, id] of entrada.ids.entries()) {
          const m = porId.get(id) as MotivoDeEmpresa;
          if (m.orden === i + 1) continue;
          const cambiado = await tx.motivos.cambiar(contexto.empresaId, id, m.version, {
            orden: i + 1,
          });
          // La transacción es serializable: una carrera la repite; esto no debería pasar y, si pasa, no queda a medias.
          if (cambiado === null) throw new Error("un motivo cambió mientras se ordenaba");
        }
        const [primero] = activos;
        if (primero !== undefined) {
          await auditar(
            tx,
            contexto,
            persona,
            "MOTIVOS_ORDENADOS",
            primero,
            { orden: activos.map((m) => m.id) },
            { orden: entrada.ids },
          );
        }
        return ok(await tx.motivos.listar(contexto.empresaId, lista.valor));
      });
    },
  };
}
