import { randomBytes } from "node:crypto";
import { leerClaveDeContexto } from "../src/adaptadores/postgres/contexto-firmado";
import {
  aplicarCambioDeLaConsola,
  kidDeLaClaveNueva,
  leerEstadoDeLaConsola,
  ROL_DE_AUTENTICACION_DE_CONSOLA,
  ROL_DE_PLATAFORMA,
  ROL_DE_PLATAFORMA_DE_LECTURA,
  ROLES_DE_LA_CONSOLA_DE_CLIENTE,
  VIGENCIA_DEL_LOGIN_EN_DIAS,
  type CambioDeLaConsola,
  type EstadoDeLaConsola,
  type LoginNuevo,
} from "../src/adaptadores/postgres/consola-de-plataforma";
import {
  describirFallaDeBase,
  ocultarSecretos,
} from "../src/adaptadores/postgres/describir-falla-de-base";
import { cadenaDeRol, claveAlAzar } from "../src/adaptadores/postgres/roles-de-la-aplicacion";
import {
  crearClienteVercel,
  type ClienteDeVariables,
} from "../src/adaptadores/vercel/cliente-vercel";
import {
  VARIABLE_CLAVE_CONTEXTO,
  VARIABLE_DEL_TOKEN_DE_LA_CONSOLA,
  leerTokenDeVercel,
  type VariableRemota,
} from "../src/adaptadores/vercel/plan-de-variables";
import { leerConsolaDeCliente } from "../src/adaptadores/vercel/consolas-de-clientes";
import {
  GOOGLE_CLIENT_ID_PLATAFORMA,
  GOOGLE_CLIENT_SECRET_PLATAFORMA,
  PEDERNAL_AUTH_SECRETO_PLATAFORMA,
  PEDERNAL_HOST_DE_LA_CONSOLA,
} from "../src/adaptadores/autenticacion/configuracion";
import {
  PEDERNAL_DB_AUTENTICACION,
  PEDERNAL_DB_PLATAFORMA,
  PEDERNAL_HOSTS_PROTEGIDOS,
} from "../src/composicion/entorno-de-plataforma";
import { confirmarProyectoDeVercel } from "./ejecutar-despliegue-de-cliente";
import { leerCadenaDeDueno } from "./ejecutar-instalar-clave";
import { VARIABLE_DEL_HOST_DE_LA_BASE, hostDeLaBaseCoincide } from "./host-de-la-base";

/**
 * Lo que hace `scripts/cargar-entorno-consola-de-cliente.ts` (workflow `cargar-entorno-consola-de-cliente.yml`): deja la consola de plataforma DEDICADA de un cliente con base propia
 * (hoy, Hoteles del Neuquén) con sus variables SIN que nadie vea ni pegue ningún secreto. Decisión del dueño, 14/12/2026, «Si» (DEC-CI-004; FICHA-HDN-1b §5): consola de SOLO
 * LECTURA en la etapa 1.
 *
 * Qué carga (en el proyecto de Vercel de la consola del cliente, destino `production`, sensible, valor al azar de esta corrida que nadie ve):
 *  - `PEDERNAL_DB_PLATAFORMA`: la cadena del rol de SOLO LECTURA `pedernal_plataforma_lectura` (0164), con login y `VALID UNTIL` a 90 días. NUNCA la del rol que escribe.
 *  - `PEDERNAL_DB_AUTENTICACION`: la cadena de `pedernal_autenticacion_plataforma` (0088), con login y `VALID UNTIL` a 90 días.
 *  - `PEDERNAL_CLAVE_CONTEXTO` de la consola: kid PROPIO (el siguiente al más alto de la base, mínimo 3), instalada en `contexto_clave` de la base del cliente.
 * Qué NO carga: `PEDERNAL_SECRETO_INVITACIONES` (en solo lectura no se emite ni se suspende nada: la consola lo lee solo al dar un alta) ni lo que carga el dueño a mano (host de la
 * consola, secreto de ingreso, cliente de Google, hosts protegidos): de esos solo se informa por NOMBRE si están o faltan.
 * `pedernal_plataforma` (el que escribe) NO se toca: tiene que seguir sin login; si lo tiene, no se carga nada (se comprueba antes y dentro de la transacción, y otra vez al final).
 *
 * Modos: `ver` (no escribe nada: informa por nombre qué variables están y el estado y la vigencia de los tres logins) y `aplicar`. En `aplicar`, sin `rotar` es idempotente: lo que
 * ya está no se toca y solo se renueva la vigencia de los logins que ya entran; con `rotar` se reemplaza todo. Atomicidad: la base cambia en UNA transacción que queda abierta mientras
 * se escribe en Vercel; si Vercel falla se deshace. Si falla a mitad, el informe nombra lo ya escrito y repetir con `rotar` lo deja consistente.
 *
 * Nada de lo secreto se imprime: cada valor se enmascara (`::add-mask::`) antes de usarse y todo lo que sale pasa por `ocultarSecretos`. Salida: 0 bien, 1 falla o configuración.
 */

/** El destino de Vercel de la consola de un cliente: su instalación, siempre `production` (como la web del cliente). */
export const DESTINO_DE_LA_CONSOLA_DE_CLIENTE = "production";
/** Desde cuántos días antes de vencer se avisa en el informe (HDN-1 §5 propone avisar a los 60 de 90; solo cambia el texto del informe). */
export const DIAS_DE_AVISO_ANTES_DE_VENCER = VIGENCIA_DEL_LOGIN_EN_DIAS - 60;

const A_MANO_DEL_DUENO: readonly string[] = [
  PEDERNAL_HOST_DE_LA_CONSOLA,
  PEDERNAL_AUTH_SECRETO_PLATAFORMA,
  GOOGLE_CLIENT_ID_PLATAFORMA,
  GOOGLE_CLIENT_SECRET_PLATAFORMA,
  PEDERNAL_HOSTS_PROTEGIDOS,
];

type Pedido = (
  url: string,
  encabezados?: Readonly<Record<string, string>>,
) => Promise<Readonly<{ estado: number; cuerpo: string }>>;

export type EntradaDeCargaDeLaConsolaDeCliente = Readonly<{
  entorno: Readonly<Record<string, string | undefined>>;
  info: (linea: string) => void;
  error: (linea: string) => void;
  /** Una línea tal cual, sin tapar (`::add-mask::`). */
  comando: (linea: string) => void;
  /** La API de Vercel para confirmar el proyecto por nombre (el ejecutable pasa `fetch`). */
  pedir: Pedido;
  /** Para las pruebas. */
  crearCliente?: (token: string, proyecto: string) => ClienteDeVariables;
  leerEstado?: (cadena: string) => Promise<EstadoDeLaConsola>;
  aplicar?: typeof aplicarCambioDeLaConsola;
  bytesAlAzar?: (cuantos: number) => Buffer;
}>;

type Estado = "ok" | "falta" | "rara";

/** ¿Está la variable en `production`, una sola vez, sin rama ni entorno propio? `rara` = hay algo que no se puede reemplazar sin adivinar. */
function estadoDeVariable(lista: readonly VariableRemota[], key: string): Estado {
  const filas = lista.filter(
    (v) => v.key === key && v.target.includes(DESTINO_DE_LA_CONSOLA_DE_CLIENTE),
  );
  if (filas.length === 0) return "falta";
  const [una] = filas;
  if (
    filas.length === 1 &&
    una !== undefined &&
    una.target.length === 1 &&
    una.gitBranch === null &&
    una.customEnvironmentIds.length === 0
  ) {
    return "ok";
  }
  return "rara";
}

function describirLogin(estado: EstadoDeLaConsola, rol: string): string {
  const r = estado.roles[rol];
  if (r === undefined || !r.existe) return "NO EXISTE";
  if (!r.puedeEntrar) return "cerrado (sin login)";
  const dias = r.diasParaVencer;
  if (dias === null || dias === undefined) return "abierto, SIN vencimiento";
  if (dias < 0) return "abierto pero VENCIDO";
  const aviso = dias < DIAS_DE_AVISO_ANTES_DE_VENCER ? " (AVISO: renovar pronto)" : "";
  return `abierto, vence en ${String(dias)} días${aviso}`;
}

export async function ejecutarCargaDeLaConsolaDeCliente(
  entrada: EntradaDeCargaDeLaConsolaDeCliente,
): Promise<number> {
  const { entorno } = entrada;
  const cadenaCruda = entorno["PEDERNAL_DB_MIGRACIONES"]?.trim();
  const tokenLeido = leerTokenDeVercel(entorno, VARIABLE_DEL_TOKEN_DE_LA_CONSOLA);
  const tapados: Array<string | undefined> = [
    cadenaCruda,
    "token" in tokenLeido ? tokenLeido.token : undefined,
  ];
  const tapar = (linea: string) =>
    tapados.reduce<string>((texto, secreto) => ocultarSecretos(texto, secreto), linea);
  const info = (linea: string) => entrada.info(tapar(linea));
  const error = (linea: string) => entrada.error(tapar(linea));
  const secreto = (valor: string) => {
    tapados.push(valor);
    entrada.comando(`::add-mask::${valor}`);
    return valor;
  };

  // Fail closed: cliente de la lista cerrada con consola, modo y `rotar` explícitos, cadena del dueño de ESA base y token de la consola.
  const consola = leerConsolaDeCliente(entorno["AMBIENTE"]);
  if (consola === null) {
    error("ERROR: el ambiente no es un cliente con consola de la lista cerrada. No se hizo nada.");
    return 1;
  }
  const modo = entorno["MODO"];
  if (modo !== "ver" && modo !== "aplicar") {
    error("ERROR: el modo tiene que ser ver o aplicar. No se hizo nada.");
    return 1;
  }
  const rotarTexto = entorno["ROTAR"];
  if (rotarTexto !== "true" && rotarTexto !== "false") {
    error("ERROR: la opción «rotar» tiene que ser true o false. No se hizo nada.");
    return 1;
  }
  const rotar = rotarTexto === "true";
  const revisada = leerCadenaDeDueno(cadenaCruda);
  if ("problema" in revisada) {
    error(`ERROR: ${revisada.problema}`);
    return 1;
  }
  const { cadena } = revisada;
  if (!hostDeLaBaseCoincide(cadena, entorno[VARIABLE_DEL_HOST_DE_LA_BASE])) {
    error(
      `ERROR: el host de la cadena del dueño no es el declarado en ${VARIABLE_DEL_HOST_DE_LA_BASE}. No se hizo nada.`,
    );
    return 1;
  }
  if ("problema" in tokenLeido) {
    error(
      `ERROR: ${tokenLeido.problema} Es el token de Vercel con alcance SOLO al proyecto ${consola.nombreDelProyecto}. No se hizo nada.`,
    );
    return 1;
  }
  const token = tokenLeido.token;
  const bytes = entrada.bytesAlAzar ?? ((n: number) => randomBytes(n));
  const leerEstado = entrada.leerEstado ?? ((c: string) => leerEstadoDeLaConsola(c));

  try {
    // 1. Solo lectura: el proyecto (confirmado por nombre y equipo), sus variables y la base. Nada se escribe si algo de esto falla.
    const proyecto = await confirmarProyectoDeVercel(
      entrada.pedir,
      token,
      consola.nombreDelProyecto,
      "name",
    );
    if ("problema" in proyecto) {
      error(`ERROR: ${proyecto.problema} (${consola.nombreDelProyecto}). No se hizo nada.`);
      return 1;
    }
    const crear =
      entrada.crearCliente ??
      ((t: string, p: string) => crearClienteVercel({ token: t, fetch, proyecto: p }));
    const vercel = crear(token, proyecto.id);
    const listado = await vercel.listar();
    if (!listado.ok) {
      error(`ERROR: no se pudo leer la consola en Vercel: ${listado.error.motivo}`);
      return 1;
    }
    const enConsola = (key: string) => estadoDeVariable(listado.valor, key);
    const estado = await leerEstado(cadena);

    info(
      `CONSOLA DE ${consola.ambiente.toUpperCase()} (${consola.nombreDelProyecto}, ${consola.host}) · modo ${modo}`,
    );
    for (const rol of [...ROLES_DE_LA_CONSOLA_DE_CLIENTE, ROL_DE_PLATAFORMA]) {
      info(`  login de ${rol}: ${describirLogin(estado, rol)}`);
    }
    const logins: Array<{ rol: string; variable: string }> = [
      { rol: ROL_DE_AUTENTICACION_DE_CONSOLA, variable: PEDERNAL_DB_AUTENTICACION },
      { rol: ROL_DE_PLATAFORMA_DE_LECTURA, variable: PEDERNAL_DB_PLATAFORMA },
    ];
    for (const nombre of [VARIABLE_CLAVE_CONTEXTO, ...logins.map((l) => l.variable)]) {
      info(`  ${enConsola(nombre)}: ${nombre} (la carga este flujo)`);
    }
    for (const nombre of A_MANO_DEL_DUENO) {
      const e = enConsola(nombre);
      info(`  ${e === "falta" ? "FALTA (la carga el dueño a mano)" : e}: ${nombre}`);
    }

    // El rol que escribe tiene que seguir sin login: si no, no se carga nada (ni en ver se da por bueno).
    if (estado.roles[ROL_DE_PLATAFORMA]?.puedeEntrar !== false) {
      error(
        `ERROR: el rol ${ROL_DE_PLATAFORMA} tiene login (o no se pudo leer): en la etapa 1 tiene que seguir sin login. No se cambió nada.`,
      );
      return 1;
    }
    for (const rol of ROLES_DE_LA_CONSOLA_DE_CLIENTE) {
      if (estado.roles[rol]?.existe !== true) {
        error(
          `ERROR: en la base no existe el rol ${rol}: falta aplicar la migración que lo crea (corré «Migrar» para este cliente). No se cambió nada.`,
        );
        return 1;
      }
    }
    if (modo === "ver") {
      info("Modo ver: no se cambió nada.");
      return 0;
    }

    // 2. Qué hay que cambiar.
    const claveDeContexto = rotar || enConsola(VARIABLE_CLAVE_CONTEXTO) !== "ok";
    const nuevos = logins.filter(
      ({ rol, variable }) =>
        rotar || enConsola(variable) !== "ok" || estado.roles[rol]?.puedeEntrar !== true,
    );
    const raras = [
      ...(claveDeContexto && enConsola(VARIABLE_CLAVE_CONTEXTO) === "rara"
        ? [VARIABLE_CLAVE_CONTEXTO]
        : []),
      ...nuevos.filter((l) => enConsola(l.variable) === "rara").map((l) => l.variable),
    ];
    if (raras.length > 0) {
      error(
        `ERROR: estas variables ya existen con más de un destino, con rama o con entorno propio y no se reemplazan a ciegas: ${raras.join(", ")}. Dejalas solo para production en Vercel (o borralas) y repetí.`,
      );
      return 1;
    }

    // 3. Los valores (cada uno enmascarado antes de usarse).
    const valores = new Map<string, string>();
    let claveNueva: CambioDeLaConsola["claveDeContexto"] = null;
    if (claveDeContexto) {
      const kid = kidDeLaClaveNueva(estado.kidMaximo);
      const completa = secreto(`${kid}:${secreto(bytes(32).toString("hex"))}`);
      claveNueva = leerClaveDeContexto(completa);
      valores.set(VARIABLE_CLAVE_CONTEXTO, completa);
    }
    const loginsNuevos: LoginNuevo[] = [];
    for (const { rol, variable } of nuevos) {
      const clave = secreto(claveAlAzar());
      loginsNuevos.push({ rol, clave });
      const { cadena: cadenaDelRol } = cadenaDeRol(cadena, rol, clave, true);
      valores.set(variable, secreto(cadenaDelRol));
    }
    const renovar = logins
      .filter((l) => !nuevos.includes(l) && estado.roles[l.rol]?.puedeEntrar === true)
      .map((l) => l.rol);

    // 4. La base primero (en una transacción abierta) y Vercel mientras tanto; si Vercel falla, la base se deshace.
    const escritas: string[] = [];
    const problema: { texto: string | null } = { texto: null };
    const entreTanto = async (): Promise<boolean> => {
      for (const [key, valor] of valores) {
        const r = await vercel.escribir(key, valor, DESTINO_DE_LA_CONSOLA_DE_CLIENTE);
        if (!r.ok) {
          problema.texto = `${key}: ${r.error.motivo}${r.error.incierta ? " (no se sabe si llegó a aplicarse)" : ""}`;
          return false;
        }
        escritas.push(key);
      }
      return true;
    };
    const cambio: CambioDeLaConsola = { claveDeContexto: claveNueva, loginsNuevos, renovar };
    const confirmado = await (entrada.aplicar ?? aplicarCambioDeLaConsola)(
      cadena,
      cambio,
      entreTanto,
      { rolesPermitidos: ROLES_DE_LA_CONSOLA_DE_CLIENTE, sinLogin: [ROL_DE_PLATAFORMA] },
    );
    if (!confirmado) {
      error(
        `ERROR: Vercel no aceptó el cambio (${problema.texto ?? "sin detalle"}). La base NO se cambió.`,
      );
      if (escritas.length > 0) {
        error(
          `Ya quedaron escritas en Vercel: ${escritas.join(", ")}. Repetí el flujo con «rotar» en true para dejar todo consistente.`,
        );
      }
      return 1;
    }

    // 5. Comprobación final (solo lectura): el rol que escribe sigue cerrado y los dos de la consola entran.
    const despues = await leerEstado(cadena);
    if (despues.roles[ROL_DE_PLATAFORMA]?.puedeEntrar !== false) {
      error(
        `ERROR: después de la carga, el rol ${ROL_DE_PLATAFORMA} aparece con login: revisalo ya (tiene que seguir sin login).`,
      );
      return 1;
    }
    const sinEntrar = ROLES_DE_LA_CONSOLA_DE_CLIENTE.filter(
      (rol) => despues.roles[rol]?.puedeEntrar !== true,
    );
    if (sinEntrar.length > 0) {
      error(`ERROR: después de la carga no pueden entrar: ${sinEntrar.join(", ")}.`);
      return 1;
    }

    // 6. Informe: solo nombres.
    info("Carga terminada (los valores no se muestran).");
    for (const nombre of valores.keys()) info(`  cargada: ${nombre}`);
    for (const rol of renovar)
      info(`  vigencia renovada a ${VIGENCIA_DEL_LOGIN_EN_DIAS} días (misma clave): ${rol}`);
    if (valores.size === 0) info("  nada para cargar: ya estaba todo.");
    info(`  sigue sin login: ${ROL_DE_PLATAFORMA}`);
    if (valores.size > 0) {
      info(
        "Aviso: la consola toma los valores nuevos en su próximo despliegue («Desplegar un cliente», superficie consola).",
      );
    }
    return 0;
  } catch (fallaInesperada) {
    error(`ERROR: ${describirFallaDeBase(fallaInesperada, cadena)}`);
    return 1;
  }
}
