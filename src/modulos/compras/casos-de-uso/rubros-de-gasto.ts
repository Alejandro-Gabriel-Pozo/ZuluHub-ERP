import type { ContextoOperativo } from "../../../contexto/contexto";
import { claveDeNombre } from "../../../primitivas/texto/nombre-de-producto";
import {
  codigoContableDeRubroDesdeTexto,
  nombreDeRubroDeGastoDesdeTexto,
} from "../../../primitivas/texto/nombre-de-rubro-de-gasto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { esUuid } from "../dominio/identificadores";
import type { RubroDeGasto } from "../persistencia/repositorio-de-rubros-de-gasto";
import { autorizar, traducir } from "./comun";
import type { DependenciasDeCompras, TxDeCompras } from "./contrato";
import type { ErrorDeCompras } from "./errores";

type R<S> = Resultado<S, ErrorDeCompras>;

export type EntradaDeCrearRubroDeGasto = Readonly<{
  /** Lo genera la pantalla por intento: es la clave de idempotencia del alta (el mismo pedido repetido trae el mismo id). */
  id: string;
  nombre: string;
  /** Texto libre opcional; ausente o en blanco es «sin código». */
  codigoContable?: string | null;
}>;
export type SalidaDeCrearRubroDeGasto = Readonly<{ rubro: RubroDeGasto; yaExistia: boolean }>;

/**
 * Los rubros son de TODA la empresa (no de una sucursal): quien administra con el alcance acotado a algunas sucursales no los crea ni los desactiva (cierra, no supone), como las presentaciones del catálogo.
 * Se lee dentro de la transacción del caso de uso.
 */
async function exigirAlcanceTotal(
  tx: Pick<TxDeCompras, "autorizacion">,
  contexto: ContextoOperativo,
): Promise<Resultado<null, "SUCURSAL_FUERA_DE_ALCANCE">> {
  return (await tx.autorizacion.sucursalesDelActor(contexto)) === "TODAS"
    ? ok(null)
    : err("SUCURSAL_FUERA_DE_ALCANCE");
}

/**
 * Crear un rubro de gasto (Compras, tramo GS-1; guard `rubros_de_gasto.administrar`, alcance TODAS). El nombre y el código se validan con su lista de permitidos (una primitiva cada uno) y la clave del nombre
 * (NFC y minúsculas) la deriva la aplicación.
 * Repetición (`CLAVE_DE_IDEMPOTENCIA`): el MISMO pedido otra vez (mismo id, mismo contenido) devuelve el rubro ya creado (`yaExistia`) sin escribir ni auditar; el mismo id con otro contenido es `CLAVE_REUTILIZADA`.
 * Concurrencia: dos pedidos con ids distintos y el mismo nombre (dos pestañas) dejan UN rubro: el alta es `INSERT ... ON CONFLICT DO NOTHING` sobre las únicas de la base (el id y empresa + clave del nombre) y quien
 * pierde recibe `RUBRO_DE_GASTO_YA_EXISTE`, sin escribir ni auditar. La auditoría (quién, cuándo y qué) entra en la misma transacción.
 */
export function armarCrearRubroDeGasto(dependencias: DependenciasDeCompras) {
  return async function crearRubroDeGasto(
    contexto: ContextoOperativo,
    entrada: EntradaDeCrearRubroDeGasto,
  ): Promise<R<SalidaDeCrearRubroDeGasto>> {
    const { empresaId } = contexto;
    // Quien actúa tiene que ser una persona (el sistema no administra rubros): sin ella cierra.
    if (contexto.personaId === null) return err("SIN_PERMISO");
    const persona = contexto.personaId;
    if (!esUuid(entrada.id)) return err("IDENTIFICADOR_INVALIDO");
    const nombre = nombreDeRubroDeGastoDesdeTexto(entrada.nombre);
    if (!nombre.ok) return err("RUBRO_DE_GASTO_NOMBRE_INVALIDO");
    const codigo = codigoContableDeRubroDesdeTexto(entrada.codigoContable);
    if (!codigo.ok) return err("RUBRO_DE_GASTO_CODIGO_INVALIDO");
    const nombreClave = claveDeNombre(nombre.valor);
    return traducir(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeCrearRubroDeGasto>> => {
          const permiso = await autorizar(tx, contexto, dependencias.reglas, [
            "rubros_de_gasto.administrar",
          ]);
          if (!permiso.ok) return permiso;
          const alcance = await exigirAlcanceTotal(tx, contexto);
          if (!alcance.ok) return alcance;
          const creado = await tx.rubrosDeGasto.insertar(empresaId, {
            id: entrada.id,
            nombre: nombre.valor,
            nombreClave,
            codigoContable: codigo.valor,
            creadoPor: persona,
          });
          if (creado !== undefined) {
            await tx.auditoria.registrar({
              empresaId,
              actorPersonaId: persona,
              accion: "RUBRO_DE_GASTO_CREADO",
              entidad: "rubro_de_gasto",
              entidadId: creado.id,
              despues: {
                nombre: creado.nombre,
                codigoContable: creado.codigoContable,
              },
            });
            return ok({ rubro: creado, yaExistia: false });
          }
          // No escribió: ya había un rubro con ese id o con ese nombre.
          const mismoId = await tx.rubrosDeGasto.obtener(empresaId, entrada.id);
          if (mismoId !== null) {
            return mismoId.nombreClave === nombreClave && mismoId.codigoContable === codigo.valor
              ? ok({ rubro: mismoId, yaExistia: true })
              : err("CLAVE_REUTILIZADA");
          }
          const mismoNombre = await tx.rubrosDeGasto.porNombreClave(empresaId, nombreClave);
          // Sin ninguno de los dos en esta empresa, el id choca con una fila que no es de ella: no se dice más (aislamiento entre empresas).
          return mismoNombre !== null
            ? err("RUBRO_DE_GASTO_YA_EXISTE")
            : err("IDENTIFICADOR_INVALIDO");
        },
      ),
    );
  };
}

export type EntradaDeDesactivarRubroDeGasto = Readonly<{
  rubroId: string;
  versionEsperada: number;
}>;

/**
 * Desactivar un rubro de gasto (guard `rubros_de_gasto.administrar`, alcance TODAS): no se borra, queda a la vista y deja de poder usarse en renglones nuevos; lo ya cargado no cambia. El rubro se toma
 * bloqueado (`FOR UPDATE`): desactivarlo y usarlo en un renglón a la vez se serializan.
 * Repetición (`YA_ESTABA`): desactivar uno que ya está desactivado devuelve lo vigente aunque la versión esperada sea vieja, sin escribir ni auditar; con la versión vieja sobre uno activo, `VERSION_DESACTUALIZADA`.
 */
export function armarDesactivarRubroDeGasto(dependencias: DependenciasDeCompras) {
  return async function desactivarRubroDeGasto(
    contexto: ContextoOperativo,
    entrada: EntradaDeDesactivarRubroDeGasto,
  ): Promise<R<RubroDeGasto>> {
    const { empresaId } = contexto;
    if (contexto.personaId === null) return err("SIN_PERMISO");
    const persona = contexto.personaId;
    if (!esUuid(entrada.rubroId)) return err("IDENTIFICADOR_INVALIDO");
    return traducir(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<RubroDeGasto>> => {
          const permiso = await autorizar(tx, contexto, dependencias.reglas, [
            "rubros_de_gasto.administrar",
          ]);
          if (!permiso.ok) return permiso;
          const alcance = await exigirAlcanceTotal(tx, contexto);
          if (!alcance.ok) return alcance;
          const actual = await tx.rubrosDeGasto.bloquear(empresaId, entrada.rubroId);
          if (actual === null) return err("RUBRO_DE_GASTO_NO_ENCONTRADO");
          if (!actual.activo) return ok(actual);
          if (actual.version !== entrada.versionEsperada) return err("VERSION_DESACTUALIZADA");
          const desactivado = await tx.rubrosDeGasto.desactivar(
            empresaId,
            actual.id,
            actual.version,
          );
          if (desactivado === null) return err("VERSION_DESACTUALIZADA");
          await tx.auditoria.registrar({
            empresaId,
            actorPersonaId: persona,
            accion: "RUBRO_DE_GASTO_DESACTIVADO",
            entidad: "rubro_de_gasto",
            entidadId: actual.id,
            antes: { activo: true },
            despues: { activo: false },
          });
          return ok(desactivado);
        },
      ),
    );
  };
}
