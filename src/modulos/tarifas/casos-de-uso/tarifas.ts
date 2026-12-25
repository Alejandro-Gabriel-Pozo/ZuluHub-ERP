import type { ContextoOperativo } from "../../../contexto/contexto";
import { esPasoDeRedondeo } from "../../../primitivas/dinero/variacion-de-tarifa";
import { err, ok } from "../../../primitivas/resultado/resultado";
import { nombreDeTarifaDesdeTexto } from "../../../primitivas/texto/nombre-de-tarifa";
import { esCobroDeConcepto, esUnidadDeCobro } from "../dominio/tarifas";
import type { EstadoDeTarifa, Tarifa } from "../persistencia/repositorio-de-tarifas";
import {
  dejarConstancia,
  esId,
  esVersion,
  exigirLaSucursal,
  grupoBloqueado,
  prepararCaso,
  type R,
} from "./comun";
import type { DependenciasDeTarifas } from "./contrato";
import { traducirErrores } from "./traducir";

export type EntradaDeCrearTarifa = Readonly<{
  /** Lo genera la pantalla por intento: es el id de la tarifa y la clave de idempotencia del alta. */
  id: string;
  sucursalId: string;
  nombre: string;
  unidadDeCobro: string;
  /** Uno de los pasos admitidos (`PASOS_DE_REDONDEO`), obligatorio: nadie lo elige por omisión (DEC-RES-053). */
  redondeo: string;
  /** El primer concepto BASE (el alojamiento), que la tarifa no puede no tener; su `id` también lo genera la pantalla. */
  conceptoBase: Readonly<{ id: string; productoId: string; cobro: string }>;
}>;
export type SalidaDeCrearTarifa = Readonly<{ tarifa: Tarifa; yaExistia: boolean }>;

/**
 * Crear una tarifa (guard `tarifas.crear`; la sucursal en el alcance): nombre único por sucursal, unidad de cobro (inmutable) y redondeo obligatorio. Nace activa y sin períodos (sin
 * período no cotiza ninguna noche), con su concepto base en la misma transacción. Repetición (`CLAVE_DE_IDEMPOTENCIA`, el id que manda la pantalla): el mismo pedido devuelve la tarifa ya creada (`yaExistia`) sin escribir ni auditar;
 * el mismo id con otro contenido es `CLAVE_REUTILIZADA`. Concurrencia: dos altas con el mismo nombre a la vez, entra una (`TARIFA_YA_EXISTE`, índice único).
 */
export function armarCrearTarifa(dependencias: DependenciasDeTarifas) {
  return async function crearTarifa(
    contexto: ContextoOperativo,
    entrada: EntradaDeCrearTarifa,
  ): Promise<R<SalidaDeCrearTarifa>> {
    if (!esId(entrada.id) || !esId(entrada.sucursalId)) return err("IDENTIFICADOR_INVALIDO");
    const nombre = nombreDeTarifaDesdeTexto(entrada.nombre);
    if (!nombre.ok) return err("NOMBRE_INVALIDO");
    if (!esUnidadDeCobro(entrada.unidadDeCobro)) return err("UNIDAD_DE_COBRO_INVALIDA");
    const unidadDeCobro = entrada.unidadDeCobro;
    if (!esPasoDeRedondeo(entrada.redondeo)) return err("REDONDEO_INVALIDO");
    const redondeo = entrada.redondeo;
    const base = entrada.conceptoBase;
    if (!esId(base?.id) || !esId(base?.productoId)) return err("IDENTIFICADOR_INVALIDO");
    if (!esCobroDeConcepto(base.cobro) || base.cobro === "POR_MENOR") {
      return err("CONCEPTO_INVALIDO");
    }
    const cobro = base.cobro;
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeCrearTarifa>> => {
          const previo = await prepararCaso(tx, contexto, dependencias.reglas, "tarifas.crear");
          if (!previo.ok) return previo;
          const alcance = await exigirLaSucursal(tx, contexto, entrada.sucursalId);
          if (!alcance.ok) return alcance;
          const yaCargada = async (): Promise<R<SalidaDeCrearTarifa> | null> => {
            const existente = await tx.tarifas.tarifaPorId(contexto.empresaId, entrada.id);
            if (existente === null) return null;
            const concepto = await tx.tarifas.conceptoPorId(contexto.empresaId, base.id);
            const mismo =
              concepto !== null &&
              concepto.tarifaId === existente.id &&
              concepto.productoId === base.productoId &&
              concepto.cobro === cobro &&
              existente.sucursalId === entrada.sucursalId &&
              existente.nombre === nombre.valor &&
              existente.unidadDeCobro === unidadDeCobro &&
              existente.redondeo === redondeo;
            return mismo ? ok({ tarifa: existente, yaExistia: true }) : err("CLAVE_REUTILIZADA");
          };
          const repetida = await yaCargada();
          if (repetida !== null) return repetida;
          const creada = await tx.tarifas.insertarTarifa(contexto.empresaId, {
            id: entrada.id,
            sucursalId: entrada.sucursalId,
            nombre: nombre.valor,
            unidadDeCobro,
            redondeo,
            creadaEn: contexto.ahora,
            creadaPor: previo.valor.persona,
          });
          // No escribió: otra alta con ese id ganó (se lee lo hecho) o el id es de otra empresa (no se ve: lo trata como reutilizado).
          if (creada === undefined) return (await yaCargada()) ?? err("CLAVE_REUTILIZADA");
          const concepto = await tx.tarifas.insertarConcepto(contexto.empresaId, {
            id: base.id,
            sucursalId: creada.sucursalId,
            tarifaId: creada.id,
            productoId: base.productoId,
            rol: "BASE",
            cobro,
            incluido: false,
            cargadoEn: contexto.ahora,
            cargadoPor: previo.valor.persona,
          });
          // El id del concepto ya existe: es de otro pedido. Un error revierte también la tarifa.
          if (concepto === undefined) return err("CLAVE_REUTILIZADA");
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "TARIFA_CREADA",
            entidad: "tarifa",
            entidadId: creada.id,
            despues: {
              sucursalId: creada.sucursalId,
              nombre: creada.nombre,
              unidadDeCobro: creada.unidadDeCobro,
              redondeo: creada.redondeo,
              conceptoBase: { id: concepto.id, productoId: concepto.productoId, cobro },
            },
          });
          return ok({ tarifa: creada, yaExistia: false });
        },
      ),
      ["TARIFA_YA_EXISTE", "SUCURSAL_NO_ENCONTRADA", "NOMBRE_INVALIDO", "PRODUCTO_NO_VENDIBLE"],
    );
  };
}

export type EntradaDeEditarTarifa = Readonly<{
  tarifaId: string;
  versionEsperada: number;
  nombre: string;
  redondeo: string;
}>;
export type SalidaDeCambioDeTarifa = Readonly<{ tarifa: Tarifa; yaEstaba: boolean }>;

/**
 * Editar el nombre y el redondeo de una tarifa (guard `tarifas.editar`). La unidad de cobro no se edita (D-14). Con la versión esperada (`VERSION_DESACTUALIZADA` si otro la cambió antes).
 * Repetición (`SIN_CAMBIOS`): pedir lo que ya tiene devuelve lo vigente aunque la versión sea vieja, sin escribir ni auditar. Cambiar el redondeo vale para las cotizaciones que vienen;
 * lo ya reservado tiene su precio copiado (T3).
 */
export function armarEditarTarifa(dependencias: DependenciasDeTarifas) {
  return async function editarTarifa(
    contexto: ContextoOperativo,
    entrada: EntradaDeEditarTarifa,
  ): Promise<R<SalidaDeCambioDeTarifa>> {
    if (!esId(entrada.tarifaId)) return err("IDENTIFICADOR_INVALIDO");
    if (!esVersion(entrada.versionEsperada)) return err("VERSION_DESACTUALIZADA");
    const nombre = nombreDeTarifaDesdeTexto(entrada.nombre);
    if (!nombre.ok) return err("NOMBRE_INVALIDO");
    if (!esPasoDeRedondeo(entrada.redondeo)) return err("REDONDEO_INVALIDO");
    const redondeo = entrada.redondeo;
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeCambioDeTarifa>> => {
          const previo = await prepararCaso(tx, contexto, dependencias.reglas, "tarifas.editar");
          if (!previo.ok) return previo;
          const grupo = await grupoBloqueado(tx, contexto, entrada.tarifaId);
          if (!grupo.ok) return grupo;
          const { tarifa, miembros } = grupo.valor;
          if (tarifa.nombre === nombre.valor && tarifa.redondeo === redondeo) {
            return ok({ tarifa, yaEstaba: true });
          }
          if (tarifa.version !== entrada.versionEsperada) return err("VERSION_DESACTUALIZADA");
          // Las vinculadas cambian juntas: todas o ninguna (la base lo exige al confirmar, 0239).
          let editada: Tarifa | null = null;
          for (const miembro of miembros) {
            const cambiada = await tx.tarifas.cambiarTarifa(
              contexto.empresaId,
              miembro.id,
              miembro.version,
              { nombre: nombre.valor, redondeo },
            );
            if (cambiada === null) throw new Error("la tarifa no se pudo cambiar estando tomada");
            if (miembro.id === tarifa.id) editada = cambiada;
            await dejarConstancia(tx, contexto, previo.valor.persona, {
              accion: "TARIFA_EDITADA",
              entidad: "tarifa",
              entidadId: miembro.id,
              antes: { nombre: miembro.nombre, redondeo: miembro.redondeo },
              despues: { nombre: cambiada.nombre, redondeo: cambiada.redondeo },
            });
          }
          if (editada === null) throw new Error("la tarifa editada no está en su grupo");
          return ok({ tarifa: editada, yaEstaba: false });
        },
      ),
      ["TARIFA_YA_EXISTE", "NOMBRE_INVALIDO"],
    );
  };
}

export type EntradaDeCambiarEstadoDeTarifa = Readonly<{
  tarifaId: string;
  versionEsperada: number;
}>;

function armarCambioDeEstado(
  dependencias: DependenciasDeTarifas,
  destino: EstadoDeTarifa,
  accion: "tarifas.pausar" | "tarifas.reactivar",
  constancia: "TARIFA_PAUSADA" | "TARIFA_REACTIVADA",
) {
  return async (
    contexto: ContextoOperativo,
    entrada: EntradaDeCambiarEstadoDeTarifa,
  ): Promise<R<SalidaDeCambioDeTarifa>> => {
    if (!esId(entrada.tarifaId)) return err("IDENTIFICADOR_INVALIDO");
    if (!esVersion(entrada.versionEsperada)) return err("VERSION_DESACTUALIZADA");
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeCambioDeTarifa>> => {
          const previo = await prepararCaso(tx, contexto, dependencias.reglas, accion);
          if (!previo.ok) return previo;
          const grupo = await grupoBloqueado(tx, contexto, entrada.tarifaId);
          if (!grupo.ok) return grupo;
          const { tarifa, miembros } = grupo.valor;
          if (tarifa.estado === destino) return ok({ tarifa, yaEstaba: true });
          if (tarifa.version !== entrada.versionEsperada) return err("VERSION_DESACTUALIZADA");
          let editada: Tarifa | null = null;
          for (const miembro of miembros) {
            const cambiada = await tx.tarifas.cambiarTarifa(
              contexto.empresaId,
              miembro.id,
              miembro.version,
              { estado: destino },
            );
            if (cambiada === null) throw new Error("la tarifa no se pudo cambiar estando tomada");
            if (miembro.id === tarifa.id) editada = cambiada;
            await dejarConstancia(tx, contexto, previo.valor.persona, {
              accion: constancia,
              entidad: "tarifa",
              entidadId: miembro.id,
              antes: { estado: miembro.estado },
              despues: { estado: cambiada.estado },
            });
          }
          if (editada === null) throw new Error("la tarifa editada no está en su grupo");
          return ok({ tarifa: editada, yaEstaba: false });
        },
      ),
      [],
    );
  };
}

/**
 * Pausar una tarifa (guard `tarifas.pausar`): deja de cotizar (`TARIFA_PAUSADA`); lo ya reservado no cambia (tiene su precio copiado). Con la versión esperada. Repetición (`YA_ESTABA`):
 * pausar una pausada devuelve `yaEstaba` sin escribir ni auditar.
 */
export function armarPausarTarifa(dependencias: DependenciasDeTarifas) {
  return armarCambioDeEstado(dependencias, "PAUSADA", "tarifas.pausar", "TARIFA_PAUSADA");
}

/** Reactivar una tarifa pausada (guard `tarifas.reactivar`): vuelve a cotizar. Con la versión esperada. Repetición (`YA_ESTABA`), como pausar. */
export function armarReactivarTarifa(dependencias: DependenciasDeTarifas) {
  return armarCambioDeEstado(dependencias, "ACTIVA", "tarifas.reactivar", "TARIFA_REACTIVADA");
}
