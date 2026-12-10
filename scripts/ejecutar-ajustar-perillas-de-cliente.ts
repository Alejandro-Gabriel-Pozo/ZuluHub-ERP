import {
  describirFallaDeBase,
  ocultarSecretos,
} from "../src/adaptadores/postgres/describir-falla-de-base";
import { PEDERNAL_CLAVE_CONTEXTO } from "../src/adaptadores/postgres/contexto-firmado";
import type { EstadoDePerillas } from "../src/adaptadores/postgres/estado-de-perillas";
import { CATALOGO_DE_PERILLAS } from "../src/capacidades/planes/perillas";
import { PEDERNAL_DB_PLATAFORMA } from "../src/composicion/entorno-de-plataforma";
import { codigoDelCliente } from "./ejecutar-alta-de-cliente";
import { VARIABLE_DE_LA_CADENA } from "./ejecutar-crear-primer-admin";
import type { EjecutorDeCaso, Salida } from "./ejecutar-preparar-empresa-de-pruebas";
import { VARIABLE_DEL_HOST_DE_LA_BASE, hostDeLaBaseCoincide } from "./host-de-la-base";

/**
 * Ajustar las perillas de un cliente con base propia (workflow `ajustar-perillas-de-cliente.yml`; PRIMER-DESPLIEGUE.md, H.12): enciende todos los interruptores de `scripts/clientes/<codigo>-perillas.json`
 * y pone sus límites, con el caso de plataforma `ajustarPerilla` (acción `perillas.ajustar`, solo ADMIN): solo INSERCIÓN, «la última decisión manda», reversible con otro ajuste (`DEL_PLAN`), con
 * constancia de quién y cuándo en la auditoría de plataforma y en la de cada empresa. Modo `ver`: muestra el estado de cada perilla y no escribe. Modo `aplicar`: ajusta SOLO las que faltan; repetir
 * no cambia nada (lo que ya está como se pide se saltea, y la clave de cada ajuste sale de la perilla, el valor y el número del último ajuste que se vio). Cerraduras: el archivo se revisa contra el
 * catálogo real (clave, tipo, `requiere`, nunca encender `facturar_antes_de_cobrar`), un solo tenant en la base, ningún ajuste programado pendiente de la misma perilla y el candado de host.
 * Salida: 0 hecho, 1 rechazo o falla, 2 datos o uso incorrectos.
 */

export type ArchivoDePerillas = Readonly<{
  interruptores: readonly string[];
  limites: Readonly<Record<string, string>>;
}>;

const NUNCA_ENCENDIDAS: readonly string[] = ["facturar_antes_de_cobrar"];

const esObjeto = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * Revisa el archivo de perillas contra el catálogo real. `encendidasEnElPlan`: las perillas que el plan del cliente ya trae encendidas (un `requiere` puede apoyarse en ellas). Devuelve los problemas
 * (sin valores) o el archivo con los interruptores ordenados para que cada uno vaya después de su requerida.
 */
export function leerArchivoDePerillas(
  crudo: unknown,
  encendidasEnElPlan: readonly string[],
  nuncaEncendidas: readonly string[] = NUNCA_ENCENDIDAS,
):
  | Readonly<{ ok: true; archivo: ArchivoDePerillas }>
  | Readonly<{ ok: false; problemas: readonly string[] }> {
  const problemas: string[] = [];
  if (!esObjeto(crudo))
    return { ok: false, problemas: ["el archivo de perillas tiene que ser un objeto"] };
  for (const campo of Object.keys(crudo)) {
    if (campo !== "interruptores" && campo !== "limites")
      problemas.push(`${campo}: no se esperaba este campo`);
  }
  const catalogo = CATALOGO_DE_PERILLAS as Readonly<
    Record<string, { tipo: string; requiere?: string }>
  >;
  const lista = crudo["interruptores"];
  const interruptores: string[] = [];
  if (!Array.isArray(lista) || lista.some((p) => typeof p !== "string")) {
    problemas.push("interruptores: tiene que ser una lista de textos");
  } else {
    for (const perilla of lista as string[]) {
      if (!Object.hasOwn(catalogo, perilla))
        problemas.push(`interruptores: «${perilla}» no existe en el catálogo`);
      else if (catalogo[perilla]?.tipo !== "INTERRUPTOR")
        problemas.push(`interruptores: «${perilla}» no es un interruptor`);
      else if (nuncaEncendidas.includes(perilla))
        problemas.push(`interruptores: «${perilla}» no se enciende nunca con este flujo`);
      else if (interruptores.includes(perilla))
        problemas.push(`interruptores: «${perilla}» está repetida`);
      else interruptores.push(perilla);
    }
  }
  const limites: Record<string, string> = {};
  const crudoLimites = crudo["limites"];
  if (!esObjeto(crudoLimites)) problemas.push("limites: tiene que ser un objeto");
  else {
    for (const [perilla, valor] of Object.entries(crudoLimites)) {
      if (!Object.hasOwn(catalogo, perilla))
        problemas.push(`limites: «${perilla}» no existe en el catálogo`);
      else if (catalogo[perilla]?.tipo !== "LIMITE")
        problemas.push(`limites: «${perilla}» no es un límite`);
      else if (typeof valor !== "string" || !/^(0|[1-9][0-9]{0,8}|ILIMITADO)$/.test(valor)) {
        problemas.push(`limites: el valor de «${perilla}» tiene que ser un entero o ILIMITADO`);
      } else limites[perilla] = valor;
    }
  }
  // Cada interruptor con `requiere` apoya en uno ya encendido por el plan o de la misma lista.
  for (const perilla of interruptores) {
    const requerida = catalogo[perilla]?.requiere;
    if (
      requerida !== undefined &&
      !interruptores.includes(requerida) &&
      !encendidasEnElPlan.includes(requerida)
    ) {
      problemas.push(`interruptores: «${perilla}» requiere «${requerida}», que no queda encendida`);
    }
  }
  if (problemas.length > 0) return { ok: false, problemas };
  const ordenados: string[] = [];
  const visitar = (perilla: string): void => {
    if (ordenados.includes(perilla)) return;
    const requerida = catalogo[perilla]?.requiere;
    if (requerida !== undefined && interruptores.includes(requerida)) visitar(requerida);
    ordenados.push(perilla);
  };
  for (const perilla of interruptores) visitar(perilla);
  return { ok: true, archivo: { interruptores: ordenados, limites } };
}

type Pendiente = Readonly<{
  perilla: string;
  valor: string;
  /** El número del último ajuste de esta perilla que se vio (para la espera optimista), o `null`. */
  visto: number | null;
}>;

export type EntradaDeAjustePerillas = Readonly<{
  ambiente: string | undefined;
  modo: "ver" | "aplicar" | undefined;
  entorno: Readonly<Record<string, string | undefined>>;
  leerEstado: (cadena: string) => Promise<EstadoDePerillas>;
  /** El archivo de perillas del cliente y las perillas que su plan ya trae encendidas. */
  leerDatosDelCliente: (
    codigo: string,
  ) => Readonly<{ perillas: unknown; encendidasEnElPlan: readonly string[] }>;
  ejecutarCaso: EjecutorDeCaso;
  /** Perillas que este llamado no enciende nunca (por defecto, `NUNCA_ENCENDIDAS`: el flujo de perillas del cliente). `todo` pasa la suya. */
  nuncaEncendidas?: readonly string[];
  ahora?: () => Date;
  info: (linea: string) => void;
  error: (linea: string) => void;
  comando: (linea: string) => void;
}>;

export async function ajustarPerillasDeCliente(entrada: EntradaDeAjustePerillas): Promise<number> {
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
  if (codigo === null || (entrada.modo !== "ver" && entrada.modo !== "aplicar")) {
    error(
      "ERROR: hace falta un cliente de la lista cerrada y el modo «ver» o «aplicar». No se hizo nada.",
    );
    return 2;
  }
  const exigidas =
    entrada.modo === "ver"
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
  let datos: ReturnType<EntradaDeAjustePerillas["leerDatosDelCliente"]>;
  try {
    datos = entrada.leerDatosDelCliente(codigo);
  } catch {
    error(
      `ERROR: no se pudo leer el archivo de perillas del cliente (scripts/clientes/${codigo}-perillas.json). No se hizo nada.`,
    );
    return 2;
  }
  const leido = leerArchivoDePerillas(
    datos.perillas,
    datos.encendidasEnElPlan,
    entrada.nuncaEncendidas,
  );
  if (!leido.ok) {
    error("ERROR: el archivo de perillas no sirve:");
    for (const problema of leido.problemas) error(`  - ${problema}`);
    error("No se hizo nada.");
    return 2;
  }

  let estado: EstadoDePerillas;
  try {
    estado = await entrada.leerEstado(cadena);
  } catch (falla) {
    error(
      `ERROR: no se pudo leer el estado de las perillas: ${describirFallaDeBase(falla, cadena)}`,
    );
    return 1;
  }
  const [tenantId, ...otros] = estado.tenants;
  if (tenantId === undefined || otros.length > 0) {
    error("ERROR: tiene que haber exactamente un tenant en la base del cliente. No se hizo nada.");
    return 1;
  }
  const [admin] = estado.administradores;
  if (admin === undefined) {
    error("ERROR: no hay un administrador de plataforma ADMIN activo. No se hizo nada.");
    return 1;
  }
  tapados.push(admin);
  if (entorno["GITHUB_ACTIONS"] === "true") entrada.comando(`::add-mask::${admin}`);

  const ahora = (entrada.ahora ?? (() => new Date()))();
  const pedidas: Array<readonly [string, string]> = [
    ...leido.archivo.interruptores.map((p) => [p, "1"] as const),
    ...Object.entries(leido.archivo.limites),
  ];
  const pendientes: Pendiente[] = [];
  for (const [perilla, valor] of pedidas) {
    const ultimo = estado.ajustes.find((a) => a.perilla === perilla);
    if (ultimo !== undefined && ultimo.vigenteDesde.getTime() > ahora.getTime()) {
      info(`${perilla}: hay un ajuste PROGRAMADO pendiente (número ${String(ultimo.numero)}).`);
      error(
        "ERROR: hay un ajuste programado pendiente: no se aplica nada hasta resolverlo. No se hizo nada.",
      );
      return 1;
    }
    if (ultimo?.valor === valor)
      info(`${perilla}: ya está ajustada (${valor === "1" ? "encendida" : valor}).`);
    else {
      info(
        `${perilla}: falta ajustar (${ultimo === undefined ? "sin ajuste" : `ajuste ${String(ultimo.numero)}`} → ${valor === "1" ? "encendida" : valor}).`,
      );
      pendientes.push({ perilla, valor, visto: ultimo?.numero ?? null });
    }
  }
  if (entrada.modo === "ver") {
    info(
      `VER: faltan ${String(pendientes.length)} de ${String(pedidas.length)}. No se cambió nada.`,
    );
    return 0;
  }
  let hechas = 0;
  for (const p of pendientes) {
    const valor =
      p.valor === "1"
        ? { tipo: "INTERRUPTOR", encendida: true }
        : { tipo: "LIMITE", limite: p.valor === "ILIMITADO" ? "ILIMITADO" : Number(p.valor) };
    const { codigo: salidaDelCaso } = await entrada.ejecutarCaso(
      "ajustarPerilla",
      {
        claveDeIdempotencia:
          `perilla-v1-${codigo}-${p.perilla}-${p.valor}-desde-${String(p.visto ?? 0)}`.replaceAll(
            "_",
            "-",
          ),
        tenantId,
        empresaId: null,
        perilla: p.perilla,
        valor,
        vigenteDesde: ahora,
        motivo: "Perillas del cliente dedicado",
        numeroEsperado: p.visto,
        reemplazaProgramada: false,
      },
      admin,
      salida,
    );
    if (salidaDelCaso !== 0) {
      error(`Se detuvo en «${p.perilla}». Lo ya ajustado queda; repetir el flujo es seguro.`);
      return 1;
    }
    hechas += 1;
  }
  info(
    `LISTO: se ajustaron ${String(hechas)} perillas; ya estaban ${String(pedidas.length - hechas)}.`,
  );
  return 0;
}
