import type { ContextoOperativo } from "../../../contexto/contexto";
import { accionesDeCaso } from "../../../capacidades/permisos/declaracion";
import type { PersonaId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { bloquearCuentas, cuentaPorId } from "../../ventas/publico";
import { comensalesDeCuenta, excedeLasSillas, type CapacidadDeCuenta } from "../dominio/capacidad";
import type { OcupacionDeMesa } from "../persistencia/repositorio-de-ocupaciones";
import { armarComando, exigirAlcance, exigirUuid } from "./comun";
import type { DependenciasDeSalon, TxDeSalon } from "./contrato";
import { claseDeCuenta } from "./cuenta-de-mesa";
import { DECLARACIONES } from "./declaraciones";
import type { ErrorDeSalon } from "./errores";

type R<S> = Resultado<S, ErrorDeSalon>;

/** Lo que se ve de la ocupación de una cuenta de mesa (nulo = la cuenta es anterior a este registro). */
export type OcupacionVista = Readonly<{
  comensales: number | null;
  sillas: number | null;
  excedeLasSillas: boolean;
}>;

export const SIN_OCUPACION: OcupacionVista = {
  comensales: null,
  sillas: null,
  excedeLasSillas: false,
};

export const vistaDeLaOcupacion = (o: OcupacionDeMesa | null): OcupacionVista =>
  o === null
    ? SIN_OCUPACION
    : { comensales: o.comensales, sillas: o.sillas, excedeLasSillas: o.excede };

/** Lo que se audita de una ocupación: lo mismo antes y después, para ver qué cambió. */
export const ocupacionParaAuditar = (
  o: Readonly<{ comensales: number; sillas: number | null }>,
) => ({
  comensales: o.comensales,
  sillas: o.sillas,
  excede: excedeLasSillas(o.comensales, o.sillas),
});

/**
 * Lo que se sabe de la capacidad de una cuenta de mesa: sus comensales y sillas si ya tiene ocupación; si no (cuenta anterior a la 0128), sin comensales y con las sillas de su mesa.
 * Lo usan unir y cambiar de mesa. Corre dentro de la transacción, con la cuenta ya bloqueada.
 */
export async function capacidadDeLaCuenta(
  tx: TxDeSalon,
  contexto: ContextoOperativo,
  cuentaId: string,
  mesaId: string,
): Promise<Readonly<{ fila: OcupacionDeMesa | null; capacidad: CapacidadDeCuenta }>> {
  const fila = await tx.ocupaciones.obtener(contexto.empresaId, cuentaId);
  if (fila !== null)
    return { fila, capacidad: { comensales: fila.comensales, sillas: fila.sillas } };
  const mesa = await tx.mesas.obtener(contexto.empresaId, mesaId);
  return { fila: null, capacidad: { comensales: null, sillas: mesa?.sillas ?? null } };
}

export type EntradaDeCorregirComensales = Readonly<{
  cuentaId: string;
  comensales: number;
  /** La versión de la ocupación que la persona vio (si la cuenta ya tenía): con una vieja se rechaza sin escribir. */
  versionEsperada?: number | undefined;
}>;

export type SalidaDeCorregirComensales = OcupacionVista &
  Readonly<{ cuentaId: string; version: number; yaExistia: boolean }>;

/**
 * `corregirComensales` (dueño, 02/12/2026: «Sí, corregir comensales; aprobado»): cambia los comensales de una cuenta de mesa ABIERTA. Guard: el de abrir la cuenta (`cuentas.abrir`). Valida el número
 * (entero de 1 a 99) ANTES de leer nada. La cuenta es de la mesa o de una mesa dividida (los comensales quedan en la cuenta madre); la de reserva de una unión no los lleva (están en el destino) y
 * una hija de una división tampoco. Bloquea la cuenta (el mismo orden de bloqueo que unir y cambiar de mesa) y controla la versión de la ocupación: dos correcciones a la vez, gana una y la otra recibe
 * `VERSION_DESACTUALIZADA`. Con el mismo número devuelve lo vigente sin escribir (`yaExistia`). Una cuenta abierta antes de la 0128 no tiene ocupación: acá se da de alta con las sillas de su mesa.
 * Audita `COMENSALES_CORREGIDOS` (o `COMENSALES_REGISTRADOS` el alta) con antes y después.
 */
async function corregir(
  tx: TxDeSalon,
  contexto: ContextoOperativo,
  persona: PersonaId,
  entrada: EntradaDeCorregirComensales,
): Promise<R<SalidaDeCorregirComensales>> {
  const { empresaId } = contexto;
  const comensales = comensalesDeCuenta(entrada.comensales);
  if (!comensales.ok) return comensales;
  const ids = exigirUuid(entrada.cuentaId);
  if (!ids.ok) return ids;
  const bloqueada = (await bloquearCuentas(tx, empresaId, [entrada.cuentaId]))[0] ?? null;
  const cuenta = bloqueada ?? (await cuentaPorId(tx, empresaId, entrada.cuentaId));
  if (cuenta === null) return err("CUENTA_NO_ENCONTRADA");
  const alcance = await exigirAlcance(tx, contexto, cuenta.sucursalId);
  if (!alcance.ok) return alcance;
  const clase = await claseDeCuenta(tx, contexto, cuenta);
  if (clase.clase === "AJENA") return err("CUENTA_NO_ES_DE_MESA");
  if (clase.clase === "HIJA") return err("MESA_DIVIDIDA");
  if (clase.clase === "RESERVA_DE_UNION") return err("MESA_UNIDA");
  if (cuenta.estado !== "ABIERTA") return err("CUENTA_NO_ABIERTA");

  const actual = await tx.ocupaciones.obtener(empresaId, cuenta.id);
  if (actual === null) {
    const mesa = await tx.mesas.obtener(empresaId, clase.mesaId);
    if (mesa === null) return err("MESA_NO_ENCONTRADA");
    const alta = {
      cuentaId: cuenta.id,
      sucursalId: cuenta.sucursalId,
      mesaId: mesa.id,
      comensales: comensales.valor,
      sillas: mesa.sillas,
      registradaPor: persona,
      registradaEn: contexto.ahora,
    };
    if (!(await tx.ocupaciones.insertar(empresaId, alta))) return err("VERSION_DESACTUALIZADA");
    await tx.auditoria.registrar({
      empresaId,
      actorPersonaId: persona,
      accion: "COMENSALES_REGISTRADOS",
      entidad: "cuenta_consumo",
      entidadId: cuenta.id,
      despues: { mesaId: mesa.id, ...ocupacionParaAuditar(alta) },
    });
    return ok({
      cuentaId: cuenta.id,
      version: 1,
      yaExistia: false,
      comensales: alta.comensales,
      sillas: alta.sillas,
      excedeLasSillas: excedeLasSillas(alta.comensales, alta.sillas),
    });
  }

  const sinCambios = actual.comensales === comensales.valor;
  if (entrada.versionEsperada !== undefined && entrada.versionEsperada !== actual.version) {
    return sinCambios
      ? ok({
          cuentaId: cuenta.id,
          version: actual.version,
          yaExistia: true,
          ...vistaDeLaOcupacion(actual),
        })
      : err("VERSION_DESACTUALIZADA");
  }
  if (sinCambios) {
    return ok({
      cuentaId: cuenta.id,
      version: actual.version,
      yaExistia: true,
      ...vistaDeLaOcupacion(actual),
    });
  }
  const cambiada = await tx.ocupaciones.cambiar(
    empresaId,
    cuenta.id,
    {
      mesaId: actual.mesaId,
      comensales: comensales.valor,
      sillas: actual.sillas,
      actualizadaPor: persona,
      actualizadaEn: contexto.ahora,
    },
    actual.version,
  );
  if (!cambiada) return err("VERSION_DESACTUALIZADA");
  await tx.auditoria.registrar({
    empresaId,
    actorPersonaId: persona,
    accion: "COMENSALES_CORREGIDOS",
    entidad: "cuenta_consumo",
    entidadId: cuenta.id,
    antes: ocupacionParaAuditar(actual),
    despues: ocupacionParaAuditar({ comensales: comensales.valor, sillas: actual.sillas }),
  });
  return ok({
    cuentaId: cuenta.id,
    version: actual.version + 1,
    yaExistia: false,
    comensales: comensales.valor,
    sillas: actual.sillas,
    excedeLasSillas: excedeLasSillas(comensales.valor, actual.sillas),
  });
}

export function armarOcupacion(dependencias: DependenciasDeSalon) {
  const comando = armarComando(dependencias);
  return {
    corregirComensales: comando(accionesDeCaso(DECLARACIONES.corregirComensales), corregir),
  };
}
