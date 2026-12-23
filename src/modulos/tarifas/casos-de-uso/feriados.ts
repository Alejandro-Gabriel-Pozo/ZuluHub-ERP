import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok } from "../../../primitivas/resultado/resultado";
import { nombreDeFeriadoDesdeTexto } from "../../../primitivas/texto/nombre-de-tarifa";
import { fechaDeFeriado } from "../dominio/tarifas";
import type { Feriado } from "../persistencia/repositorio-de-tarifas";
import { dejarConstancia, esId, exigirLaSucursal, prepararCaso, type R } from "./comun";
import type { DependenciasDeTarifas } from "./contrato";
import { traducirErrores } from "./traducir";

export type EntradaDeCargarFeriado = Readonly<{
  /** Lo genera la pantalla por intento: es el id del feriado y la clave de idempotencia del alta. */
  id: string;
  sucursalId: string;
  fecha: string;
  nombre: string;
}>;
export type SalidaDeCargarFeriado = Readonly<{ feriado: Feriado; yaExistia: boolean }>;

/**
 * Cargar un feriado de la sucursal (guard `tarifas.editar`, DEC-RES-054): a mano, sin lista nacional automática; las reglas de feriado de las tarifas de esa sucursal lo usan al cotizar.
 * Uno vigente por fecha (`FERIADO_YA_EXISTE`, también pedidos a la vez). Repetición (`CLAVE_DE_IDEMPOTENCIA`): el mismo pedido devuelve el feriado ya cargado sin escribir ni auditar; el
 * mismo id con otro contenido es `CLAVE_REUTILIZADA`.
 */
export function armarCargarFeriado(dependencias: DependenciasDeTarifas) {
  return async function cargarFeriado(
    contexto: ContextoOperativo,
    entrada: EntradaDeCargarFeriado,
  ): Promise<R<SalidaDeCargarFeriado>> {
    if (!esId(entrada.id) || !esId(entrada.sucursalId)) return err("IDENTIFICADOR_INVALIDO");
    const fecha = fechaDeFeriado(entrada.fecha);
    if (!fecha.ok) return fecha;
    const nombre = nombreDeFeriadoDesdeTexto(entrada.nombre);
    if (!nombre.ok) return err("NOMBRE_INVALIDO");
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeCargarFeriado>> => {
          const previo = await prepararCaso(tx, contexto, dependencias.reglas, "tarifas.editar");
          if (!previo.ok) return previo;
          const alcance = await exigirLaSucursal(tx, contexto, entrada.sucursalId);
          if (!alcance.ok) return alcance;
          const yaCargado = async (): Promise<R<SalidaDeCargarFeriado> | null> => {
            const existente = await tx.tarifas.feriadoPorId(contexto.empresaId, entrada.id);
            if (existente === null) return null;
            const mismo =
              existente.sucursalId === entrada.sucursalId &&
              existente.fecha === fecha.valor &&
              existente.nombre === nombre.valor;
            return mismo ? ok({ feriado: existente, yaExistia: true }) : err("CLAVE_REUTILIZADA");
          };
          const repetido = await yaCargado();
          if (repetido !== null) return repetido;
          const feriado = await tx.tarifas.insertarFeriado(contexto.empresaId, {
            id: entrada.id,
            sucursalId: entrada.sucursalId,
            fecha: fecha.valor,
            nombre: nombre.valor,
            cargadoEn: contexto.ahora,
            cargadoPor: previo.valor.persona,
          });
          if (feriado === undefined) return (await yaCargado()) ?? err("CLAVE_REUTILIZADA");
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "FERIADO_CARGADO",
            entidad: "feriado",
            entidadId: feriado.id,
            despues: {
              sucursalId: feriado.sucursalId,
              fecha: feriado.fecha,
              nombre: feriado.nombre,
            },
          });
          return ok({ feriado, yaExistia: false });
        },
      ),
      ["FERIADO_YA_EXISTE", "SUCURSAL_NO_ENCONTRADA", "FECHA_INVALIDA", "NOMBRE_INVALIDO"],
    );
  };
}

export type EntradaDeDarDeBajaFeriado = Readonly<{
  feriadoId: string;
  /** La sucursal con la que trabaja quien pide: un feriado de otra sale como inexistente, también para quien tiene las dos en su alcance. */
  sucursalId?: string | undefined;
}>;
export type SalidaDeBajaDeFeriado = Readonly<{ feriado: Feriado; yaEstaba: boolean }>;

/**
 * Dar de baja un feriado (guard `tarifas.editar`; su sucursal en el alcance): deja de valer para cotizar y libera la fecha. Repetición (`YA_ESTABA`): darlo de baja dos veces devuelve
 * `yaEstaba` sin escribir ni auditar. Concurrencia: dos bajas a la vez se serializan en el feriado; la segunda ve lo hecho.
 */
export function armarDarDeBajaFeriado(dependencias: DependenciasDeTarifas) {
  return async function darDeBajaFeriado(
    contexto: ContextoOperativo,
    entrada: EntradaDeDarDeBajaFeriado,
  ): Promise<R<SalidaDeBajaDeFeriado>> {
    if (!esId(entrada.feriadoId)) return err("IDENTIFICADOR_INVALIDO");
    return dependencias.transacciones.ejecutar(
      { contexto },
      async (tx): Promise<R<SalidaDeBajaDeFeriado>> => {
        const previo = await prepararCaso(tx, contexto, dependencias.reglas, "tarifas.editar");
        if (!previo.ok) return previo;
        const feriado = await tx.tarifas.bloquearFeriado(contexto.empresaId, entrada.feriadoId);
        if (feriado === null) return err("FERIADO_NO_ENCONTRADO");
        if (entrada.sucursalId !== undefined && entrada.sucursalId !== feriado.sucursalId) {
          return err("FERIADO_NO_ENCONTRADO");
        }
        const alcance = await exigirLaSucursal(tx, contexto, feriado.sucursalId);
        if (!alcance.ok) return alcance;
        if (!feriado.vigente) return ok({ feriado, yaEstaba: true });
        const dado = await tx.tarifas.darDeBajaFeriado(contexto.empresaId, feriado.id, {
          por: previo.valor.persona,
          en: contexto.ahora,
        });
        // Con el feriado tomado FOR UPDATE nadie lo dio de baja entre medio: si no escribió, es un estado imposible y no se confirma nada.
        if (dado === null) throw new Error("el feriado no se pudo dar de baja estando tomado");
        await dejarConstancia(tx, contexto, previo.valor.persona, {
          accion: "FERIADO_DADO_DE_BAJA",
          entidad: "feriado",
          entidadId: feriado.id,
          antes: { vigente: true },
          despues: { vigente: false },
        });
        return ok({ feriado: dado, yaEstaba: false });
      },
    );
  };
}
