import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok } from "../../../primitivas/resultado/resultado";
import type { Tarifa } from "../persistencia/repositorio-de-tarifas";
import { dejarConstancia, esId, esVersion, exigirLaSucursal, prepararCaso, type R } from "./comun";
import type { DependenciasDeTarifas, TxDeTarifas } from "./contrato";
import { copiarContenido, leerContenido, tiposSinAsignar } from "./copia-de-tarifa";
import { traducirErrores } from "./traducir";

/** Cuántas sucursales puede tener una tarifa compartida (dueño, maqueta «Tarifas»: «Se pueden vincular hasta 10 sucursales.»). */
export const MAXIMO_DE_SUCURSALES_VINCULADAS = 10;
/** SUPUESTO (DEC-RES-087): cuántos precios y reglas se copian como mucho en una sola vinculación. */
export const MAXIMO_DE_PRECIOS_COPIADOS = 5000;

export type EntradaDeVincularTarifa = Readonly<{
  /** La tarifa de origen: su contenido se copia a las otras sucursales. */
  tarifaId: string;
  versionEsperada: number;
  /** Lo genera la pantalla por intento: el id de la compartida si el origen todavía no tiene. */
  compartidaId: string;
  /** Cada sucursal destino y el id (de la pantalla) de la tarifa nueva: la clave de idempotencia. */
  destinos: readonly Readonly<{ sucursalId: string; tarifaId: string }>[];
}>;
export type SalidaDeVincularTarifa = Readonly<{
  compartidaId: string;
  tarifas: readonly Tarifa[];
  yaExistia: boolean;
}>;

function destinosValidos(destinos: unknown): destinos is EntradaDeVincularTarifa["destinos"] {
  if (!Array.isArray(destinos) || destinos.length === 0) return false;
  const lista = destinos as EntradaDeVincularTarifa["destinos"];
  return (
    lista.every((d) => esId(d.sucursalId) && esId(d.tarifaId)) &&
    new Set(lista.map((d) => d.sucursalId)).size === lista.length &&
    new Set(lista.map((d) => d.tarifaId)).size === lista.length
  );
}

/** La tarifa de origen y las que ya van con ella, tomadas `FOR UPDATE` en orden de id (así dos vinculaciones a la vez no se traban entre sí). */
async function bloquearElGrupo(
  tx: TxDeTarifas,
  contexto: ContextoOperativo,
  tarifaId: string,
): Promise<R<Readonly<{ tarifa: Tarifa; miembros: readonly Tarifa[] }>>> {
  const { empresaId } = contexto;
  const vista = await tx.tarifas.tarifaPorId(empresaId, tarifaId);
  if (vista === null) return err("TARIFA_NO_ENCONTRADA");
  const ids =
    vista.compartidaId === null
      ? [vista.id]
      : await tx.tarifas.miembrosDe(empresaId, vista.compartidaId);
  const tomadas: Tarifa[] = [];
  for (const id of [...ids].sort()) {
    const tomada = await tx.tarifas.bloquearTarifa(empresaId, id);
    if (tomada === null) return err("TARIFA_NO_ENCONTRADA");
    tomadas.push(tomada);
  }
  const tarifa = tomadas.find((t) => t.id === tarifaId);
  // Entre mirar y tomar cambió de grupo: la persona vio otra cosa.
  if (tarifa === undefined || tarifa.compartidaId !== vista.compartidaId) {
    return err("VERSION_DESACTUALIZADA");
  }
  for (const miembro of tomadas) {
    const alcance = await exigirLaSucursal(tx, contexto, miembro.sucursalId);
    if (!alcance.ok) return alcance;
  }
  return ok({ tarifa, miembros: tomadas });
}

/**
 * Vincular sucursales (guard `tarifas.editar`, con alcance en TODAS las vinculadas y las destino): crea en cada destino una tarifa con el mismo nombre y redondeo y copia conceptos, temporadas,
 * precios y reglas vigentes; el tipo de habitación se traduce por el tipo de la empresa (un destino sin ese tipo se queda sin esos precios). No copia feriados ni toca lo pactado.
 * Los tipos con precio del origen tienen que estar asignados (`TIPOS_SIN_ASIGNAR`). Repetición (`CLAVE_DE_IDEMPOTENCIA`): las tarifas destino ya creadas y vinculadas devuelven `yaExistia`.
 * Todo en UNA transacción: o quedan todas, o ninguna.
 */
export function armarVincularTarifa(dependencias: DependenciasDeTarifas) {
  return async function vincularTarifa(
    contexto: ContextoOperativo,
    entrada: EntradaDeVincularTarifa,
  ): Promise<R<SalidaDeVincularTarifa>> {
    const { empresaId } = contexto;
    if (!esId(entrada.tarifaId) || !esId(entrada.compartidaId))
      return err("IDENTIFICADOR_INVALIDO");
    if (!destinosValidos(entrada.destinos)) return err("DESTINOS_INVALIDOS");
    if (!esVersion(entrada.versionEsperada)) return err("VERSION_DESACTUALIZADA");
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeVincularTarifa>> => {
          const previo = await prepararCaso(tx, contexto, dependencias.reglas, "tarifas.editar");
          if (!previo.ok) return previo;
          const grupo = await bloquearElGrupo(tx, contexto, entrada.tarifaId);
          if (!grupo.ok) return grupo;
          const { tarifa, miembros } = grupo.valor;
          for (const destino of entrada.destinos) {
            const alcance = await exigirLaSucursal(tx, contexto, destino.sucursalId);
            if (!alcance.ok) return alcance;
          }
          const hechas = await Promise.all(
            entrada.destinos.map((d) => tx.tarifas.tarifaPorId(empresaId, d.tarifaId)),
          );
          if (hechas.some((h) => h !== null)) {
            const repetida = entrada.destinos.every((d, i) => {
              const h = hechas[i];
              return (
                h !== null &&
                h !== undefined &&
                h.sucursalId === d.sucursalId &&
                h.compartidaId !== null &&
                h.compartidaId === tarifa.compartidaId
              );
            });
            if (!repetida || tarifa.compartidaId === null) return err("CLAVE_REUTILIZADA");
            return ok({
              compartidaId: tarifa.compartidaId,
              tarifas: hechas.filter((h): h is Tarifa => h !== null),
              yaExistia: true,
            });
          }
          if (tarifa.version !== entrada.versionEsperada) return err("VERSION_DESACTUALIZADA");
          const sucursales = new Set(miembros.map((t) => t.sucursalId));
          if (entrada.destinos.some((d) => sucursales.has(d.sucursalId))) {
            return err("DESTINOS_INVALIDOS");
          }
          if (miembros.length + entrada.destinos.length > MAXIMO_DE_SUCURSALES_VINCULADAS) {
            return err("DEMASIADAS_SUCURSALES");
          }
          const contenido = await leerContenido(tx, empresaId, tarifa);
          const asignaciones = await tx.tiposPorSucursal.bloquearAsignaciones(empresaId, [
            tarifa.sucursalId,
            ...entrada.destinos.map((d) => d.sucursalId),
          ]);
          if (tiposSinAsignar(contenido, asignaciones).length > 0) return err("TIPOS_SIN_ASIGNAR");
          if (
            (contenido.valores.length + contenido.reglas.length) * entrada.destinos.length >
            MAXIMO_DE_PRECIOS_COPIADOS
          ) {
            return err("DEMASIADOS_PRECIOS");
          }
          const compartidaId = tarifa.compartidaId ?? entrada.compartidaId;
          if (tarifa.compartidaId === null) {
            const creada = await tx.tarifas.crearCompartida(empresaId, {
              id: compartidaId,
              creadaEn: contexto.ahora,
              creadaPor: previo.valor.persona,
            });
            if (!creada) return err("CLAVE_REUTILIZADA");
          }
          const nuevas: string[] = [];
          for (const destino of entrada.destinos) {
            const nueva = await tx.tarifas.insertarTarifa(empresaId, {
              id: destino.tarifaId,
              sucursalId: destino.sucursalId,
              nombre: tarifa.nombre,
              unidadDeCobro: tarifa.unidadDeCobro,
              redondeo: tarifa.redondeo,
              creadaEn: contexto.ahora,
              creadaPor: previo.valor.persona,
            });
            if (nueva === undefined) return err("CLAVE_REUTILIZADA");
            const copiada = await copiarContenido(tx, contexto, previo.valor.persona, {
              contenido,
              asignaciones,
              sucursalDeOrigen: tarifa.sucursalId,
              destino: nueva,
            });
            // Ya se comprobó antes de crear nada: fallar acá sería un estado imposible y no se confirma nada.
            if (!copiada.ok) throw new Error("la sucursal destino quedó fuera del alcance");
            // Una pausada se copia pausada: recién creada nace activa.
            if (tarifa.estado === "PAUSADA") {
              const pausada = await tx.tarifas.cambiarTarifa(empresaId, nueva.id, nueva.version, {
                estado: "PAUSADA",
              });
              if (pausada === null) throw new Error("la tarifa nueva no se pudo pausar");
            }
            nuevas.push(nueva.id);
          }
          const aVincular = tarifa.compartidaId === null ? [tarifa.id, ...nuevas] : nuevas;
          await tx.tarifas.vincular(empresaId, aVincular, compartidaId);
          const todas: Tarifa[] = [];
          for (const id of nuevas) {
            const hecha = await tx.tarifas.tarifaPorId(empresaId, id);
            if (hecha === null) throw new Error("la tarifa vinculada no está");
            todas.push(hecha);
          }
          for (const id of aVincular) {
            await dejarConstancia(tx, contexto, previo.valor.persona, {
              accion: "TARIFA_VINCULADA",
              entidad: "tarifa",
              entidadId: id,
              despues: { compartidaId, origen: tarifa.id },
            });
          }
          return ok({ compartidaId, tarifas: todas, yaExistia: false });
        },
      ),
      ["TARIFA_YA_EXISTE", "SUCURSAL_NO_ENCONTRADA"],
    );
  };
}

export type EntradaDeDesvincularTarifa = Readonly<{ tarifaId: string; versionEsperada: number }>;

/**
 * Desvincular (guard `tarifas.editar`, con alcance en TODAS las vinculadas): la sucursal se queda con lo que tiene hoy y deja de recibir cambios. SUPUESTO (DEC-RES-087): si queda una sola, también
 * se le quita el vínculo. Repetición (`YA_ESTABA`): una que no está vinculada devuelve `yaEstaba` sin escribir ni auditar.
 */
export function armarDesvincularTarifa(dependencias: DependenciasDeTarifas) {
  return async function desvincularTarifa(
    contexto: ContextoOperativo,
    entrada: EntradaDeDesvincularTarifa,
  ): Promise<R<Readonly<{ tarifa: Tarifa; yaEstaba: boolean }>>> {
    const { empresaId } = contexto;
    if (!esId(entrada.tarifaId)) return err("IDENTIFICADOR_INVALIDO");
    if (!esVersion(entrada.versionEsperada)) return err("VERSION_DESACTUALIZADA");
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<Readonly<{ tarifa: Tarifa; yaEstaba: boolean }>>> => {
          const previo = await prepararCaso(tx, contexto, dependencias.reglas, "tarifas.editar");
          if (!previo.ok) return previo;
          const grupo = await bloquearElGrupo(tx, contexto, entrada.tarifaId);
          if (!grupo.ok) return grupo;
          const { tarifa, miembros } = grupo.valor;
          if (tarifa.compartidaId === null) return ok({ tarifa, yaEstaba: true });
          if (tarifa.version !== entrada.versionEsperada) return err("VERSION_DESACTUALIZADA");
          const salen = miembros.length <= 2 ? miembros.map((t) => t.id) : [tarifa.id];
          await tx.tarifas.desvincular(empresaId, salen);
          for (const id of salen) {
            await dejarConstancia(tx, contexto, previo.valor.persona, {
              accion: "TARIFA_DESVINCULADA",
              entidad: "tarifa",
              entidadId: id,
              antes: { compartidaId: tarifa.compartidaId },
            });
          }
          const despues = await tx.tarifas.tarifaPorId(empresaId, tarifa.id);
          if (despues === null) throw new Error("la tarifa desvinculada no está");
          return ok({ tarifa: despues, yaEstaba: false });
        },
      ),
      [],
    );
  };
}
