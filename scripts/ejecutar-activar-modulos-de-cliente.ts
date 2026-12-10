import { createHash } from "node:crypto";
import {
  describirFallaDeBase,
  ocultarSecretos,
} from "../src/adaptadores/postgres/describir-falla-de-base";
import { PEDERNAL_CLAVE_CONTEXTO } from "../src/adaptadores/postgres/contexto-firmado";
import type {
  EstadoDeModulos,
  VersionDePlanLeida,
} from "../src/adaptadores/postgres/estado-de-modulos";
import type { EstadoDePerillas } from "../src/adaptadores/postgres/estado-de-perillas";
import { CATALOGO_DE_MODULOS } from "../src/capacidades/modulos/catalogo";
import { CATALOGO_DE_PERILLAS } from "../src/capacidades/planes/perillas";
import { PEDERNAL_DB_PLATAFORMA } from "../src/composicion/entorno-de-plataforma";
import {
  codigoDelCliente,
  modulosDisponibles,
  modulosParaActivar,
  ordenarPorRequisitos,
} from "./ejecutar-alta-de-cliente";
import { ajustarPerillasDeCliente } from "./ejecutar-ajustar-perillas-de-cliente";
import { VARIABLE_DE_LA_CADENA } from "./ejecutar-crear-primer-admin";
import type { EjecutorDeCaso, Salida } from "./ejecutar-preparar-empresa-de-pruebas";
import { VARIABLE_DEL_HOST_DE_LA_BASE, hostDeLaBaseCoincide } from "./host-de-la-base";

/**
 * Activar (o desactivar) módulos de un cliente con base propia (workflow `activar-modulos-de-cliente.yml`; PRIMER-DESPLIEGUE.md, H.13). Existe porque el alta del cliente corre UNA vez y no cambia el
 * plan después: un módulo que pasó a `disponible` más tarde no llega solo, y el hotel no tiene consola de plataforma. Usa SOLO casos de plataforma que ya existen y están en la lista cerrada de
 * `pedido-de-caso.ts`: `guardarBorradorDePlan`, `publicarVersionDePlan`, `asignarPlan`, `activarModuloDeEmpresa` y `desactivarModuloDeEmpresa`. No toca perillas, marca ni dominios.
 *
 * Qué hace `aplicar`, en este orden y de manera idempotente (cada paso mira el estado real antes de actuar; repetir no cambia nada):
 *  1. Si el plan que rige NO trae los módulos pedidos: guarda el borrador (módulos del plan que rige ∪ la selección, mismo nombre y mismas perillas), lo publica y se lo asigna al tenant. Publicar NO mueve a
 *     nadie: lo que mueve al tenant es `asignarPlan`, y una SUBA de plan exige los días de anticipación de la política vigente (hoy 1). Por eso el plan nuevo rige DESDE EL DÍA SIGUIENTE (00:00, hora de
 *     Argentina) y ese día hay que correr `aplicar` de nuevo: el flujo informa desde cuándo rige y no activa nada hasta entonces (el caso de activar rechaza un módulo fuera del plan que rige).
 *  2. Si el plan que rige ya los trae: activa cada módulo pedido en la empresa, en el orden de sus `requiere`.
 *  `desactivar` es el espejo: desactiva los módulos de la selección en el orden inverso y NO toca el plan (una versión publicada queda congelada; el módulo queda fuera de uso, con sus datos intactos).
 * Cerraduras: los módulos salen de la LISTA CERRADA que se calcula del catálogo (`listaCerradaDeModulos`: disponibles y no obligatorios); `aplicar` y `desactivar` reciben una SELECCIÓN explícita (subconjunto de esa lista; vacía, repetida o con un módulo de afuera se rechaza); `ver` diagnostica toda la lista; un solo tenant y una sola
 * empresa en la base; un borrador del plan DISTINTO al que armaría este flujo no se pisa; un cambio de plan programado que no sirve frena todo; el candado de host de la base. Las claves de
 * idempotencia salen del contenido del plan (hash) y, para cada módulo, de su `version` en la empresa (así activar de nuevo después de desactivar no se confunde con un reintento).
 * Salida: 0 hecho (o «ya estaba», o plan programado), 1 rechazo o falla, 2 datos o uso incorrectos.
 */

/**
 * LA LISTA CERRADA: todos los módulos del catálogo vigente que están `disponible` y NO son obligatorios (los que el alta activa por paso: `modulosDisponibles` y `modulosParaActivar` del alta, una sola regla). Se
 * calcula del catálogo en cada corrida: lo que se abra o cierre en `main` entra o sale solo, y un módulo `en_desarrollo` u obligatorio nunca está. Es el techo de lo que este flujo puede tocar.
 */
export function listaCerradaDeModulos(): readonly string[] {
  return modulosParaActivar(modulosDisponibles());
}

export type ModoDeModulos = "ver" | "aplicar" | "desactivar" | "todo";

/**
 * Las perillas de tipo INTERRUPTOR que `todo` NO enciende, cada una con su motivo. LISTA CERRADA y hoy VACÍA: una perilla nueva que NO deba encenderse sola se agrega acá, con decisión del dueño. Decisión asumida
 * (dueño, 10/12/2026, decisión asumida: «es un negocio mío, no cobro esas funciones, y se puede facturar antes de cobrar»): `facturar_antes_de_cobrar` ENTRA en `todo`; «se puede» = autorizado a encenderla, y si el dueño la quiere
 * apagada se revierte con un ajuste. Cambia el flujo de cobro: `ver` la marca (`PERILLAS_QUE_CAMBIAN_EL_COBRO`). Los LÍMITES nunca se tocan.
 */
export const PERILLAS_QUE_TODO_NO_ENCIENDE: Readonly<Record<string, string>> = {};

/** Perillas que `ver` marca como «cambia el flujo de cobro» antes de aplicar. */
export const PERILLAS_QUE_CAMBIAN_EL_COBRO: readonly string[] = ["facturar_antes_de_cobrar"];

type DefinicionDeModulo = Readonly<{
  estado: string;
  obligatorio: boolean;
  requiere: readonly string[];
}>;

type DefinicionDePerilla = Readonly<{ tipo: string }>;

/** Qué haría `todo` con las perillas del catálogo vigente, dado lo que el plan que rige ya trae encendido. */
export function perillasParaTodo(
  perillasDelPlan: Readonly<Record<string, unknown>>,
  catalogo: Readonly<Record<string, DefinicionDePerilla>> = CATALOGO_DE_PERILLAS as Readonly<
    Record<string, DefinicionDePerilla>
  >,
  excepciones: Readonly<Record<string, string>> = PERILLAS_QUE_TODO_NO_ENCIENDE,
): Readonly<{
  enciende: readonly string[];
  yaEnElPlan: readonly string[];
  afuera: ReadonlyArray<readonly [string, string]>;
  limites: readonly string[];
}> {
  const enElPlan = (perilla: string): boolean => {
    const valor = Object.hasOwn(perillasDelPlan, perilla) ? perillasDelPlan[perilla] : undefined;
    return (
      typeof valor === "object" &&
      valor !== null &&
      (valor as { encendida?: unknown }).encendida === true
    );
  };
  const claves = Object.keys(catalogo);
  const interruptores = claves.filter((c) => catalogo[c]?.tipo === "INTERRUPTOR");
  return {
    enciende: interruptores.filter((c) => !Object.hasOwn(excepciones, c) && !enElPlan(c)),
    yaEnElPlan: interruptores.filter((c) => !Object.hasOwn(excepciones, c) && enElPlan(c)),
    afuera: interruptores
      .filter((c) => Object.hasOwn(excepciones, c))
      .map((c) => [c, excepciones[c] as string] as const),
    limites: claves.filter((c) => catalogo[c]?.tipo === "LIMITE"),
  };
}

/** La selección que se pidió (texto separado por comas, de la entrada del workflow): solo los nombres con la forma de una clave de módulo; la revisión contra la lista cerrada es aparte. */
export function leerLaSeleccion(texto: string | undefined): readonly string[] | null {
  const limpio = (texto ?? "").trim();
  if (limpio === "") return [];
  if (!/^[a-z][a-z0-9_]{1,39}(,[a-z][a-z0-9_]{1,39})*$/.test(limpio)) return null;
  return limpio.split(",");
}

/** Revisa la selección contra la lista cerrada: no vacía, sin repetidos y cada módulo dentro de ella (uno desconocido, `en_desarrollo` u obligatorio no está). Devuelve los problemas, sin valores libres más allá del nombre. */
export function revisarLaSeleccion(
  seleccion: readonly string[],
  cerrada: readonly string[],
): readonly string[] {
  const problemas: string[] = [];
  if (seleccion.length === 0) problemas.push("no se eligió ningún módulo");
  const vistos = new Set<string>();
  for (const modulo of seleccion) {
    if (vistos.has(modulo)) problemas.push(`«${modulo}» está repetido`);
    vistos.add(modulo);
    if (!cerrada.includes(modulo))
      problemas.push(
        `«${modulo}» no está entre los módulos que se pueden activar (disponibles y no obligatorios)`,
      );
  }
  return problemas;
}

const DIA_EN_MS = 86_400_000;
/** Argentina no tiene horario de verano: el día civil empieza a las 03:00 UTC (regla permanente del proyecto, UTC-3). */
const DESFASAJE_DE_ARGENTINA_EN_HORAS = 3;

/** 00:00 de Argentina del día de `hoy` más `dias` días, o `ahora` si ese instante ya pasó (una asignación no puede ser retroactiva). */
export function primerInstanteDeVigencia(ahora: Date, dias: number): Date {
  const hoyEnArgentina = new Date(ahora.getTime() - DESFASAJE_DE_ARGENTINA_EN_HORAS * 3_600_000);
  const inicioDeHoyUtc =
    Date.UTC(
      hoyEnArgentina.getUTCFullYear(),
      hoyEnArgentina.getUTCMonth(),
      hoyEnArgentina.getUTCDate(),
    ) +
    DESFASAJE_DE_ARGENTINA_EN_HORAS * 3_600_000;
  const desde = new Date(inicioDeHoyUtc + dias * DIA_EN_MS);
  return desde.getTime() > ahora.getTime() ? desde : ahora;
}

const ordenado = (modulos: readonly string[]): string[] => [...modulos].sort();
const mismosModulos = (a: readonly string[], b: readonly string[]): boolean =>
  JSON.stringify(ordenado(a)) === JSON.stringify(ordenado(b));
/** Compara las perillas por contenido (las claves de un JSON de la base vienen en otro orden). */
const canonico = (valor: unknown): string => {
  if (Array.isArray(valor)) return `[${valor.map(canonico).join(",")}]`;
  if (typeof valor === "object" && valor !== null) {
    return `{${Object.entries(valor as Record<string, unknown>)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([k, v]) => `${JSON.stringify(k)}:${canonico(v)}`)
      .join(",")}}`;
  }
  return JSON.stringify(valor);
};
const mismoContenido = (a: VersionDePlanLeida, b: VersionDePlanLeida): boolean =>
  a.nombreComercial === b.nombreComercial &&
  mismosModulos(a.modulos, b.modulos) &&
  canonico(a.perillas) === canonico(b.perillas);

export type EntradaDeActivarModulos = Readonly<{
  ambiente: string | undefined;
  modo: ModoDeModulos | undefined;
  entorno: Readonly<Record<string, string | undefined>>;
  leerEstado: (cadena: string) => Promise<EstadoDeModulos>;
  /** El lector de estado de las perillas (el mismo del flujo de perillas): lo usa `todo` y el diagnóstico de `ver`. */
  leerEstadoDePerillas: (cadena: string) => Promise<EstadoDePerillas>;
  ejecutarCaso: EjecutorDeCaso;
  /** La selección de módulos (texto separado por comas): obligatoria para `aplicar` y `desactivar`; `ver` la ignora y mira toda la lista cerrada. */
  seleccion: string | undefined;
  ahora?: () => Date;
  info: (linea: string) => void;
  error: (linea: string) => void;
  comando: (linea: string) => void;
}>;

export async function activarModulosDeCliente(entrada: EntradaDeActivarModulos): Promise<number> {
  const { entorno } = entrada;
  const tapados: Array<string | undefined> = [
    entorno[VARIABLE_DE_LA_CADENA]?.trim(),
    entorno[PEDERNAL_DB_PLATAFORMA]?.trim(),
    entorno[PEDERNAL_CLAVE_CONTEXTO]?.trim().split(":")[1],
  ];
  const tapar = (linea: string) =>
    tapados.reduce<string>((texto, secreto) => ocultarSecretos(texto, secreto), linea);
  const info = (linea: string) => entrada.info(tapar(linea));
  const error = (linea: string) => entrada.error(tapar(linea));
  const salida: Salida = { info, error };

  const codigo = codigoDelCliente(entrada.ambiente);
  const modo = entrada.modo;
  if (
    codigo === null ||
    (modo !== "ver" && modo !== "aplicar" && modo !== "desactivar" && modo !== "todo")
  ) {
    error(
      "ERROR: hace falta un cliente de la lista cerrada y el modo «ver», «aplicar», «desactivar» o «todo». No se hizo nada.",
    );
    return 2;
  }
  const cerrada = listaCerradaDeModulos();
  // `ver` mira toda la lista cerrada; `aplicar` y `desactivar` actúan solo sobre la selección explícita (un subconjunto de ella).
  let lista: readonly string[] = cerrada;
  if (modo === "todo" && (entrada.seleccion ?? "").trim() !== "") {
    error(
      "ERROR: el modo «todo» no recibe selección (usa toda la lista cerrada). No se hizo nada.",
    );
    return 2;
  }
  if (modo === "aplicar" || modo === "desactivar") {
    const seleccionada = leerLaSeleccion(entrada.seleccion);
    const problemas =
      seleccionada === null
        ? ["la selección tiene que ser nombres de módulos separados por comas"]
        : revisarLaSeleccion(seleccionada, cerrada);
    if (seleccionada === null || problemas.length > 0) {
      error("ERROR: la selección de módulos no sirve:");
      for (const problema of problemas) error(`  - ${problema}`);
      error("No se hizo nada.");
      return 2;
    }
    lista = seleccionada;
  }
  const exigidas =
    modo === "ver"
      ? [VARIABLE_DE_LA_CADENA, VARIABLE_DEL_HOST_DE_LA_BASE]
      : [
          VARIABLE_DE_LA_CADENA,
          VARIABLE_DEL_HOST_DE_LA_BASE,
          PEDERNAL_DB_PLATAFORMA,
          PEDERNAL_CLAVE_CONTEXTO,
        ];
  const faltan = exigidas.filter((n) => (entorno[n] ?? "").trim() === "");
  if (faltan.length > 0) {
    error(
      `ERROR: faltan estas variables (solo se nombran): ${faltan.join(", ")}. No se hizo nada.`,
    );
    return 2;
  }
  const cadena = (entorno[VARIABLE_DE_LA_CADENA] ?? "").trim();
  if (!hostDeLaBaseCoincide(cadena, entorno[VARIABLE_DEL_HOST_DE_LA_BASE])) {
    error(
      `ERROR: el host de ${VARIABLE_DE_LA_CADENA} no es el declarado en ${VARIABLE_DEL_HOST_DE_LA_BASE}. No se hizo nada.`,
    );
    return 2;
  }

  const leer = async (): Promise<EstadoDeModulos | null> => {
    try {
      return await entrada.leerEstado(cadena);
    } catch (falla) {
      error(
        `ERROR: no se pudo leer el estado de los módulos: ${describirFallaDeBase(falla, cadena)}`,
      );
      return null;
    }
  };
  let estado = await leer();
  if (estado === null) return 1;
  const [tenantId, ...otrosTenants] = estado.tenants;
  const [empresaId, ...otrasEmpresas] = estado.empresas;
  if (tenantId === undefined || otrosTenants.length > 0) {
    error("ERROR: tiene que haber exactamente un tenant en la base del cliente. No se hizo nada.");
    return 1;
  }
  if (empresaId === undefined || otrasEmpresas.length > 0) {
    error(
      "ERROR: tiene que haber exactamente una empresa en la base del cliente (no se sabe en cuál activar). No se hizo nada.",
    );
    return 1;
  }
  const [admin] = estado.administradores;
  if (admin === undefined) {
    error("ERROR: no hay un administrador de plataforma ADMIN activo. No se hizo nada.");
    return 1;
  }
  tapados.push(admin);
  if (entorno["GITHUB_ACTIONS"] === "true") entrada.comando(`::add-mask::${admin}`);

  const catalogo = CATALOGO_DE_MODULOS as unknown as Readonly<Record<string, DefinicionDeModulo>>;
  const ordenados = ordenarPorRequisitos(lista);
  // Cada `requiere` queda cubierto: es obligatorio (siempre está), va en la selección o ya está activo en la empresa.
  const activosAhora = (e: EstadoDeModulos) =>
    new Set(e.modulos.filter((m) => m.empresaId === empresaId && m.activo).map((m) => m.modulo));
  for (const modulo of modo === "aplicar" ? ordenados : []) {
    for (const requerido of catalogo[modulo]?.requiere ?? []) {
      if (
        catalogo[requerido]?.obligatorio !== true &&
        !lista.includes(requerido) &&
        !activosAhora(estado).has(requerido)
      ) {
        error(
          `ERROR: «${modulo}» requiere «${requerido}», que no está activo en la empresa ni va en la selección. No se hizo nada.`,
        );
        return 1;
      }
    }
  }

  const ahora = (entrada.ahora ?? (() => new Date()))();

  /** Qué plan rige hoy para el tenant, qué cambios hay programados y el borrador del plan. */
  const situacion = (e: EstadoDeModulos) => {
    const porId = new Map(e.versiones.map((v) => [v.id, v]));
    const vigentes = e.asignaciones.filter((a) => a.vigenteDesde.getTime() <= ahora.getTime());
    const rige = vigentes.reduce<(typeof vigentes)[number] | null>(
      (mejor, a) => (mejor === null || a.numero > mejor.numero ? a : mejor),
      null,
    );
    const version = rige === null ? null : (porId.get(rige.versionDePlanId) ?? null);
    const programadas = e.asignaciones
      .filter((a) => a.vigenteDesde.getTime() > ahora.getTime())
      .map((a) => ({ asignacion: a, version: porId.get(a.versionDePlanId) ?? null }));
    const borrador =
      version === null
        ? null
        : (e.versiones.find((v) => v.estado === "BORRADOR" && v.planId === version.planId) ?? null);
    return { rige, version, programadas, borrador };
  };
  const faltanEnElPlan = (version: VersionDePlanLeida | null): string[] =>
    lista.filter((m) => version === null || !version.modulos.includes(m));
  const estadoDe = (modulo: string) =>
    estado === null
      ? undefined
      : estado.modulos.find((m) => m.empresaId === empresaId && m.modulo === modulo);

  const inicial = situacion(estado);
  if (inicial.version === null) {
    error("ERROR: el tenant no tiene un plan que rija hoy. No se hizo nada.");
    return 1;
  }
  info(
    `Plan que rige: ${inicial.version.planCodigo} v${String(inicial.version.numero)} (${inicial.version.modulos.join(", ")}).`,
  );
  for (const p of inicial.programadas) {
    info(
      `Cambio de plan PROGRAMADO: asignación ${String(p.asignacion.numero)} desde ${p.asignacion.vigenteDesde.toISOString()}${
        p.version === null ? "" : ` (v${String(p.version.numero)}: ${p.version.modulos.join(", ")})`
      }.`,
    );
  }
  if (inicial.borrador !== null)
    info(`Hay un borrador del plan (${inicial.borrador.modulos.join(", ")}).`);
  for (const modulo of ordenados) {
    const enElPlan = inicial.version.modulos.includes(modulo);
    const activo = estadoDe(modulo)?.activo === true;
    info(
      `${modulo}: ${enElPlan ? "en el plan vigente" : "FUERA del plan vigente"}; ${
        activo ? "activado" : "no activado"
      } en la empresa; estado: ${activo ? (enElPlan ? "ACTIVO" : "SOLO LECTURA") : "NO ACTIVO"}.`,
    );
  }

  const correr = async (
    caso: Parameters<EjecutorDeCaso>[0],
    json: Record<string, unknown>,
    detalle: string,
  ): Promise<boolean> => {
    const { codigo: salidaDelCaso } = await entrada.ejecutarCaso(caso, json, admin, salida);
    if (salidaDelCaso !== 0) {
      error(
        `Se detuvo en «${detalle}». Lo ya hecho queda; repetir el flujo es seguro (cada paso mira el estado antes de actuar).`,
      );
      return false;
    }
    return true;
  };

  // ---------------------------------------------------------------- desactivar
  if (modo === "desactivar") {
    let hechas = 0;
    for (const modulo of [...ordenados].reverse()) {
      const fila = estadoDe(modulo);
      if (fila?.activo !== true) {
        info(`${modulo}: ya está inactivo.`);
        continue;
      }
      const ok = await correr(
        "desactivarModuloDeEmpresa",
        {
          claveDeIdempotencia: `activar-modulos-v1-${codigo}-desactivar-${modulo}-desde-${String(fila.version)}`,
          empresaId,
          modulo,
        },
        `desactivar ${modulo}`,
      );
      if (!ok) return 1;
      hechas += 1;
    }
    info(`LISTO: se desactivaron ${String(hechas)} módulos; el plan no se tocó.`);
    return 0;
  }

  // ---------------------------------------------------------------- todo: las perillas
  const perillasDelPlan = perillasParaTodo(inicial.version.perillas);
  const ajustarPerillas = (modoDeLasPerillas: "ver" | "aplicar") =>
    ajustarPerillasDeCliente({
      ambiente: entrada.ambiente,
      modo: modoDeLasPerillas,
      entorno,
      leerEstado: entrada.leerEstadoDePerillas,
      leerDatosDelCliente: () => ({
        perillas: { interruptores: perillasDelPlan.enciende, limites: {} },
        encendidasEnElPlan: perillasDelPlan.yaEnElPlan,
      }),
      ejecutarCaso: entrada.ejecutarCaso,
      nuncaEncendidas: Object.keys(PERILLAS_QUE_TODO_NO_ENCIENDE),
      ahora: entrada.ahora ?? (() => new Date()),
      info: entrada.info,
      error: entrada.error,
      comando: () => undefined,
    });
  /** Termina la parte de los módulos: en `todo` sigue con las perillas (solo si los módulos salieron bien). */
  const alTerminar = async (salidaDeLosModulos: number): Promise<number> => {
    if (salidaDeLosModulos !== 0 || modo !== "todo") return salidaDeLosModulos;
    info("Perillas (interruptores):");
    return ajustarPerillas("aplicar");
  };

  // ---------------------------------------------------------------- ver / aplicar
  const faltan0 = faltanEnElPlan(inicial.version);
  const pendientesDeActivar = ordenados.filter((m) => estadoDe(m)?.activo !== true);
  if (modo === "ver") {
    if (faltan0.length > 0)
      info(
        `VER: faltan en el plan vigente ${faltan0.join(", ")}. «aplicar» (con la selección que elijas) publica una versión nueva del plan, se la asigna al tenant desde el día siguiente, y recién ese día activa los módulos en la empresa.`,
      );
    else
      info(
        `VER: faltan activar ${String(pendientesDeActivar.length)} de ${String(ordenados.length)} módulos${
          pendientesDeActivar.length > 0 ? `: ${pendientesDeActivar.join(", ")}` : ""
        }.`,
      );
    // Lo que haría «todo», para revisarlo antes de aplicar.
    const queFalta = ordenados.filter((m) => {
      const activo = estadoDe(m)?.activo === true;
      return !(activo && (inicial.version?.modulos.includes(m) ?? false));
    });
    info("TODO encendería:");
    info(
      `  Módulos: ${queFalta.length > 0 ? queFalta.join(", ") : "ninguno (ya están todos activos)"}.`,
    );
    const catalogoDeModulos = CATALOGO_DE_MODULOS as unknown as Readonly<
      Record<string, DefinicionDeModulo>
    >;
    const sinTocar = Object.keys(catalogoDeModulos)
      .filter((m) => !cerrada.includes(m))
      .map((m) =>
        catalogoDeModulos[m]?.obligatorio === true
          ? `${m} (obligatorio: está siempre)`
          : `${m} (no disponible)`,
      );
    info(`  Módulos que deja afuera: ${sinTocar.length > 0 ? sinTocar.join(", ") : "ninguno"}.`);
    info(
      `  Perillas (interruptores): ${
        perillasDelPlan.enciende.length > 0
          ? perillasDelPlan.enciende
              .map((p) =>
                PERILLAS_QUE_CAMBIAN_EL_COBRO.includes(p) ? `${p} [CAMBIA EL FLUJO DE COBRO]` : p,
              )
              .join(", ")
          : "ninguna falta"
      }.`,
    );
    if (perillasDelPlan.yaEnElPlan.length > 0)
      info(`  Perillas que el plan ya trae encendidas: ${perillasDelPlan.yaEnElPlan.join(", ")}.`);
    for (const [perilla, motivo] of perillasDelPlan.afuera)
      info(`  Perilla que deja afuera: ${perilla} — ${motivo}.`);
    info(`  Perillas de tipo límite (no se tocan): ${perillasDelPlan.limites.join(", ")}.`);
    info("Estado actual de esas perillas:");
    const deLasPerillas = await ajustarPerillas("ver");
    if (deLasPerillas !== 0) return deLasPerillas;
    info("No se cambió nada.");
    return 0;
  }

  if (faltan0.length > 0) {
    // Un cambio programado que no sirve frena todo: no se pisa la decisión de otra persona.
    const cubre = inicial.programadas.filter(
      (p) => p.version !== null && faltanEnElPlan(p.version).length === 0,
    );
    if (inicial.programadas.length > cubre.length) {
      error(
        "ERROR: hay un cambio de plan programado que no incluye estos módulos: no se aplica nada hasta resolverlo. No se hizo nada.",
      );
      return 1;
    }
    if (cubre.length > 0) {
      const primera = cubre.reduce((a, b) =>
        a.asignacion.vigenteDesde.getTime() <= b.asignacion.vigenteDesde.getTime() ? a : b,
      );
      info(
        `LISTO: el plan con los módulos ya está programado desde ${primera.asignacion.vigenteDesde.toISOString()}. Volvé a correr «${modo}» desde ese día para activarlos.`,
      );
      return alTerminar(0);
    }

    const base = inicial.version;
    const objetivo: VersionDePlanLeida = {
      ...base,
      modulos: ordenado([...new Set([...base.modulos, ...lista])]),
    };
    const huella = createHash("sha256")
      .update(JSON.stringify([base.planCodigo, base.numero, objetivo.modulos]))
      .digest("hex")
      .slice(0, 16);
    const clave = (paso: string) => `activar-modulos-v1-${codigo}-${paso}-${huella}`;

    // 1. El borrador: si hay uno distinto al que armaría este flujo, no se pisa.
    if (inicial.borrador !== null && !mismoContenido(inicial.borrador, objetivo)) {
      error(
        "ERROR: hay un borrador del plan distinto al que arma este flujo: no se pisa el trabajo de otra persona. Resolvelo antes. No se hizo nada.",
      );
      return 1;
    }
    const yaPublicada = estado.versiones.find(
      (v) => v.estado === "PUBLICADA" && v.planId === base.planId && mismoContenido(v, objetivo),
    );
    if (yaPublicada === undefined) {
      if (inicial.borrador === null) {
        const ok = await correr(
          "guardarBorradorDePlan",
          {
            claveDeIdempotencia: clave("borrador"),
            planId: base.planId,
            versionEsperada: null,
            nombreComercial: objetivo.nombreComercial,
            modulos: objetivo.modulos,
            perillas: objetivo.perillas,
          },
          "guardar el borrador del plan",
        );
        if (!ok) return 1;
      }
      const publicado = await correr(
        "publicarVersionDePlan",
        {
          claveDeIdempotencia: clave("publicar"),
          planId: base.planId,
          motivo: `Módulos del cliente dedicado: ${lista.join(", ")}`,
        },
        "publicar la versión del plan",
      );
      if (!publicado) return 1;
    } else info("La versión del plan con los módulos ya está publicada.");

    // 2. Asignarla: lee el estado otra vez (la versión publicada tiene su id).
    estado = await leer();
    if (estado === null) return 1;
    const despues = situacion(estado);
    const publicada = estado.versiones.find(
      (v) => v.estado === "PUBLICADA" && v.planId === base.planId && mismoContenido(v, objetivo),
    );
    if (publicada === undefined || despues.version === null) {
      error("ERROR: no se encontró la versión publicada del plan. Repetir el flujo es seguro.");
      return 1;
    }
    if (faltanEnElPlan(despues.version).length > 0) {
      if (estado.diasDeAnticipacionDeSuba === null) {
        error("ERROR: no hay política de cambio de plan cargada. No se asignó nada.");
        return 1;
      }
      const desde = primerInstanteDeVigencia(ahora, estado.diasDeAnticipacionDeSuba);
      const ultimo = estado.asignaciones.reduce((m, a) => Math.max(m, a.numero), 0);
      const ok = await correr(
        "asignarPlan",
        {
          claveDeIdempotencia: clave("asignar"),
          tenantId,
          versionDePlanId: publicada.id,
          vigenteDesde: desde,
          motivo: `Módulos del cliente dedicado: ${lista.join(", ")}`,
          numeroEsperado: ultimo === 0 ? null : ultimo,
          reemplazaProgramada: false,
        },
        "asignar el plan al tenant",
      );
      if (!ok) return 1;
      estado = await leer();
      if (estado === null) return 1;
    }
  }

  // 3. Si el plan que rige ya trae los módulos, se activan en la empresa; si no, queda programado.
  const rigeAhora = situacion(estado);
  if (faltanEnElPlan(rigeAhora.version).length > 0) {
    const programada = rigeAhora.programadas.find(
      (p) => p.version !== null && faltanEnElPlan(p.version).length === 0,
    );
    info(
      `LISTO: el plan con los módulos rige desde ${programada?.asignacion.vigenteDesde.toISOString() ?? "una fecha futura"}. Volvé a correr «${modo}» desde ese día para activarlos en la empresa.`,
    );
    return alTerminar(0);
  }
  let activadas = 0;
  for (const modulo of ordenados) {
    const fila = estado.modulos.find((m) => m.empresaId === empresaId && m.modulo === modulo);
    if (fila?.activo === true) {
      info(`${modulo}: ya está activo.`);
      continue;
    }
    const ok = await correr(
      "activarModuloDeEmpresa",
      {
        claveDeIdempotencia: `activar-modulos-v1-${codigo}-activar-${modulo}-desde-${String(fila?.version ?? 0)}`,
        empresaId,
        modulo,
      },
      `activar ${modulo}`,
    );
    if (!ok) return 1;
    activadas += 1;
  }
  info(
    `LISTO: se activaron ${String(activadas)} módulos; ya estaban ${String(ordenados.length - activadas)}.`,
  );
  return alTerminar(0);
}
