import {
  leerClaveDeContexto,
  PEDERNAL_CLAVE_CONTEXTO,
} from "../src/adaptadores/postgres/contexto-firmado";
import {
  describirFallaDeBase,
  ocultarSecretos,
} from "../src/adaptadores/postgres/describir-falla-de-base";
import type {
  IdentidadDeCarga,
  ProblemaDeIdentidad,
  ResultadoDeIdentidad,
} from "../src/adaptadores/postgres/identidad-de-carga";
import type { RolDeCarga } from "../src/adaptadores/postgres/rol-efimero-de-carga";
import type { ContextoOperativo } from "../src/contexto/contexto";
import { empresaId, marcaComercialId, personaId } from "../src/primitivas/identificadores/marca";
import { leerCarta } from "./carta-de-cliente";
import {
  cargarCarta,
  type CasosDeLaCarga,
  type ConsultasDeLaCarga,
  type InformeDeLaCarga,
} from "./cargar-carta-de-cliente";
import { codigoDelCliente } from "./ejecutar-alta-de-cliente";
import { VARIABLE_DE_LA_CADENA } from "./ejecutar-crear-primer-admin";
import { VARIABLE_DEL_HOST_DE_LA_BASE, hostDeLaBaseCoincide } from "./host-de-la-base";

/**
 * Carga de la carta de un cliente con base propia (workflow `cargar-carta-de-cliente.yml`): `npm run carta:cargar -- <cliente> <ver|aplicar> <archivo.json>`.
 *
 * Qué hace, en orden, y qué credencial usa cada paso (ninguna otra):
 *  1. Revisa el pedido (cliente de la lista cerrada, modo, archivo `scripts/clientes/<codigo>-carta.json` y su contenido contra la lista de lo permitido) y el candado de host de la base. Sin tocar la base.
 *  2. Con la cadena del dueño (`PEDERNAL_DB_MIGRACIONES`), SOLO LECTURA: la clave de contexto vigente, la empresa, la marca y la persona que firma (`identidad-de-carga.ts`).
 *  3. Con la misma cadena, SOLO DDL: crea el login efímero `carga_tmp_<hex>` miembro de `pedernal_app` (vence a los 30 minutos) y, SIEMPRE al final, lo borra y verifica (`rol-efimero-de-carga.ts`).
 *  4. Con ese login y el contexto operativo firmado de la persona (GERENTE, si no ADMINISTRADOR: firma para los permisos; lo que carga NO queda a su nombre, migración 0360), llama a los casos de uso del catálogo (`cargar-carta-de-cliente.ts`).
 *     Es lo ÚNICO que escribe datos de negocio; no hay SQL propio.
 *  El informe lleva el id de la corrida de GitHub, la hora de Argentina (UTC-3), lo que hizo cada paso y el mapa «clave estable → id». Salida: 0 hecho, 1 rechazo o falla, 2 datos o uso incorrectos.
 */

export type PuertosDeLaCarga = Readonly<{
  /** Lee y borra con la cadena del dueño. */
  leerIdentidad: (cadena: string) => Promise<ResultadoDeIdentidad>;
  leerClave: (cadena: string) => Promise<string | null>;
  abrirRol: (cadena: string) => Promise<RolDeCarga>;
  cerrarRol: (cadena: string, rol: string) => Promise<void>;
  /** Arma los casos de uso y las consultas del catálogo que entran con el login efímero; `cerrar` suelta las conexiones. */
  armarCatalogo: (
    datos: Readonly<{ cadenaDelRol: string; clave: string; rol: string }>,
  ) => Readonly<{
    casos: CasosDeLaCarga;
    consultas: ConsultasDeLaCarga;
    cerrar: () => Promise<void>;
  }>;
}>;

export type EntradaDeLaCorrida = Readonly<{
  /** `[cliente, modo, archivo, ...banderas]`. */
  argumentos: readonly string[];
  entorno: Readonly<Record<string, string | undefined>>;
  /** Lee el archivo (ruta relativa al repositorio); lanza si no existe. */
  leerArchivo: (ruta: string) => string;
  ahora?: () => Date;
  puertos: PuertosDeLaCarga;
  info: (linea: string) => void;
  error: (linea: string) => void;
  comando: (linea: string) => void;
}>;

/** El archivo de la carta es EXACTAMENTE `scripts/clientes/<codigo>-carta.json` del cliente pedido: ninguna otra ruta. */
const rutaDeLaCarta = (codigo: string): string => `scripts/clientes/${codigo}-carta.json`;
export const BANDERA_INCLUIR_PROPUESTAS = "--incluir-propuestas";
/** `--empresa=<8 hex>`: el prefijo del id de la empresa que el dueño escribió en la frase. Obligatorio en `aplicar`: la carga solo escribe si coincide con la empresa de la base. */
export const FORMA_DE_LA_BANDERA_DE_EMPRESA = /^--empresa=([0-9a-f]{8})$/;

export const MENSAJE_DE_IDENTIDAD: Readonly<Record<ProblemaDeIdentidad, string>> = {
  SIN_EMPRESA: "la base no tiene ninguna empresa",
  MAS_DE_UNA_EMPRESA: "la base tiene más de una empresa (la carga es de un solo cliente)",
  EMPRESA_NO_OPERA: "la empresa o su tenant no están activos",
  SIN_PERSONA_QUE_PUEDA_CARGAR:
    "no hay un GERENTE o ADMINISTRADOR activo con el usuario ya vinculado (¿aceptó la invitación?)",
};

/** La hora de Argentina (UTC-3, sin horario de verano) con su desfase explícito. */
export function horaDeArgentina(instante: Date): string {
  const partes = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/Argentina/Buenos_Aires",
    dateStyle: "short",
    timeStyle: "medium",
  }).format(instante);
  return `${partes.replace(" ", "T")}-03:00`;
}

function lineasDelInforme(informe: InformeDeLaCarga): string[] {
  const lineas: string[] = [];
  for (const r of informe.renglones) {
    if (r.accion === "SIN_CAMBIOS") continue;
    lineas.push(
      `${r.accion.padEnd(10)} ${r.tipo}: ${r.clave}${r.detalle === undefined ? "" : ` — ${r.detalle}`}`,
    );
  }
  const c = informe.cuenta;
  lineas.push(
    `${informe.modo === "ver" ? "VER" : "APLICAR"}: ${String(c.CREAR)} por crear/crear, ${String(c.SIN_CAMBIOS)} sin cambios, ${String(c.DIFIERE)} difieren (no se tocan), ${String(c.NO_CARGADA)} no cargadas, ${String(c.NO_VERIFICABLE)} no verificables, ${String(c.RECHAZO)} rechazos, ${String(c.FALLA)} fallas.`,
  );
  return lineas;
}

export async function ejecutarCargaDeCarta(entrada: EntradaDeLaCorrida): Promise<number> {
  const { entorno, puertos } = entrada;
  const tapados: Array<string | undefined> = [entorno[VARIABLE_DE_LA_CADENA]?.trim()];
  const tapar = (linea: string) =>
    tapados.reduce<string>((texto, secreto) => ocultarSecretos(texto, secreto), linea);
  const info = (linea: string) => entrada.info(tapar(linea));
  const error = (linea: string) => entrada.error(tapar(linea));
  const ahora = (entrada.ahora ?? (() => new Date()))();

  // ---- 1. el pedido y el archivo (sin tocar la base) ----
  const [cliente, modo, archivo, ...banderas] = entrada.argumentos;
  const codigo = codigoDelCliente(cliente);
  const incluirPropuestas = banderas.includes(BANDERA_INCLUIR_PROPUESTAS);
  const prefijoDeEmpresa = banderas
    .map((b) => FORMA_DE_LA_BANDERA_DE_EMPRESA.exec(b)?.[1])
    .find((p) => p !== undefined);
  if (
    codigo === null ||
    (modo !== "ver" && modo !== "aplicar") ||
    archivo === undefined ||
    banderas.some(
      (b) => b !== BANDERA_INCLUIR_PROPUESTAS && !FORMA_DE_LA_BANDERA_DE_EMPRESA.test(b),
    ) ||
    banderas.filter((b) => FORMA_DE_LA_BANDERA_DE_EMPRESA.test(b)).length > 1 ||
    (modo === "aplicar" && prefijoDeEmpresa === undefined)
  ) {
    error(
      "ERROR: uso: carta:cargar <cliente de la lista cerrada> <ver|aplicar> <scripts/clientes/<codigo>-carta.json> [--empresa=<8 dígitos hexadecimales>, obligatorio en «aplicar»]. No se hizo nada.",
    );
    return 2;
  }
  if (archivo !== rutaDeLaCarta(codigo)) {
    error(`ERROR: el archivo tiene que ser exactamente ${rutaDeLaCarta(codigo)}. No se hizo nada.`);
    return 2;
  }
  const cadena = (entorno[VARIABLE_DE_LA_CADENA] ?? "").trim();
  const faltan = [VARIABLE_DE_LA_CADENA, VARIABLE_DEL_HOST_DE_LA_BASE].filter(
    (n) => (entorno[n] ?? "").trim() === "",
  );
  if (faltan.length > 0) {
    error(
      `ERROR: faltan estas variables (solo se nombran): ${faltan.join(", ")}. No se hizo nada.`,
    );
    return 2;
  }
  if (!hostDeLaBaseCoincide(cadena, entorno[VARIABLE_DEL_HOST_DE_LA_BASE])) {
    error(
      `ERROR: el host de ${VARIABLE_DE_LA_CADENA} no es el declarado en ${VARIABLE_DEL_HOST_DE_LA_BASE}. No se hizo nada.`,
    );
    return 2;
  }
  let crudo: unknown;
  try {
    crudo = JSON.parse(entrada.leerArchivo(archivo)) as unknown;
  } catch {
    error(
      `ERROR: no se pudo leer el archivo de la carta (${archivo}) o no es un JSON válido. No se hizo nada.`,
    );
    return 2;
  }
  const leida = leerCarta(crudo);
  if (!leida.ok) {
    error("ERROR: el archivo de la carta no sirve:");
    for (const problema of leida.problemas) error(`  - ${problema}`);
    error("No se hizo nada.");
    return 2;
  }
  const corrida = entorno["GITHUB_RUN_ID"];
  info(
    `Carga de la carta de ${cliente ?? ""} (${modo}) · corrida de GitHub ${corrida ?? "(local)"} · ${horaDeArgentina(ahora)} (hora de Argentina) · ${String(leida.carta.productos.length)} productos, ${String(leida.carta.secciones.length)} secciones, ${String(leida.carta.familias.length)} familias.`,
  );

  // ---- 2. identidad: solo lectura con la cadena del dueño ----
  let identidad: IdentidadDeCarga;
  let claveCruda: string | null;
  try {
    const leidaLaIdentidad = await puertos.leerIdentidad(cadena);
    if (!leidaLaIdentidad.ok) {
      error(`ERROR: ${MENSAJE_DE_IDENTIDAD[leidaLaIdentidad.problema]}. No se hizo nada.`);
      return 1;
    }
    identidad = leidaLaIdentidad.identidad;
    claveCruda = await puertos.leerClave(cadena);
  } catch (falla) {
    error(`ERROR: no se pudo leer la identidad de la base: ${describirFallaDeBase(falla, cadena)}`);
    return 1;
  }
  if (claveCruda === null) {
    error(
      "ERROR: la base no tiene una clave de contexto vigente (¿corrió «Cargar entorno» de este cliente?). No se hizo nada.",
    );
    return 1;
  }
  try {
    leerClaveDeContexto(claveCruda);
  } catch {
    error(
      `ERROR: la clave de contexto de la base no sirve (${PEDERNAL_CLAVE_CONTEXTO}). No se hizo nada.`,
    );
    return 1;
  }
  if (modo === "aplicar" && !identidad.empresaId.startsWith(prefijoDeEmpresa ?? "-")) {
    error(
      `ERROR: la empresa de la base empieza con ${identidad.empresaId.slice(0, 8)}, no con ${prefijoDeEmpresa ?? ""}: la frase de confirmación no es la de esta base. No se hizo nada.`,
    );
    return 1;
  }
  const secreto = claveCruda.split(":")[1];
  tapados.push(claveCruda, secreto);
  if (entorno["GITHUB_ACTIONS"] === "true") {
    entrada.comando(`::add-mask::${claveCruda}`);
    if (secreto !== undefined) entrada.comando(`::add-mask::${secreto}`);
  }
  info(
    `Empresa y persona: ${String(identidad.sucursales.length)} sucursal(es) (la carga es de la EMPRESA: las sucursales la ven por defecto: ${identidad.sucursales.map((s) => s.nombre).join(", ")}). Firma el contexto un ${identidad.persona.rol} con usuario vinculado (persona ${identidad.persona.id}) · commit ${(entorno["GITHUB_SHA"] ?? "(local)").slice(0, 12)} · empresa ${identidad.empresaId.slice(0, 8)}. Para aplicar, la frase termina con ese prefijo de empresa.`,
  );

  // ---- 3 y 4. el login efímero, la carga, y el cierre SIEMPRE ----
  let rol: RolDeCarga | null = null;
  let codigoDeSalida = 1;
  let catalogo: ReturnType<PuertosDeLaCarga["armarCatalogo"]> | null = null;
  try {
    rol = await puertos.abrirRol(cadena);
    const cadenaDelRol = rol.cadena;
    tapados.push(
      cadenaDelRol,
      (() => {
        try {
          return new URL(cadenaDelRol).password;
        } catch {
          return undefined;
        }
      })(),
    );
    if (entorno["GITHUB_ACTIONS"] === "true") entrada.comando(`::add-mask::${cadenaDelRol}`);
    info(
      `Login efímero abierto (${rol.rol}); se borra al terminar.${modo === "ver" ? " Aviso: «ver» también crea y borra este login (un rol de la base) aunque no escriba datos de negocio." : ""}`,
    );
    catalogo = puertos.armarCatalogo({ cadenaDelRol, clave: claveCruda, rol: rol.rol });
    const contexto: ContextoOperativo = {
      tipo: "OPERATIVO",
      empresaId: empresaId(identidad.empresaId),
      personaId: personaId(identidad.persona.id),
      marcaDeEntrada: marcaComercialId(identidad.marcaId),
      ahora,
    };
    const informe = await cargarCarta({
      modo,
      carta: leida.carta,
      contexto,
      casos: catalogo.casos,
      consultas: catalogo.consultas,
      incluirPropuestas,
    });
    for (const linea of lineasDelInforme(informe)) info(linea);
    info(`Mapa clave → id (empresa ${identidad.empresaId}, corrida ${corrida ?? "(local)"}):`);
    entrada.comando("::group::ids de la carta");
    info(JSON.stringify(informe.ids));
    entrada.comando("::endgroup::");
    if (informe.ok) {
      info(
        modo === "ver"
          ? "LISTO: no se cambió nada."
          : "LISTO: la carta quedó cargada; repetir el flujo no cambia nada.",
      );
      codigoDeSalida = 0;
    } else {
      error(
        modo === "ver"
          ? "Hay rechazos o fallas: «aplicar» no escribiría nada. Resolvelos y corré «ver» de nuevo."
          : "Se detuvo. Lo ya cargado queda y es coherente (un producto sin sección o sin precio no sale en la carta); repetir el flujo es seguro.",
      );
    }
  } catch (falla) {
    error(
      `ERROR: ${describirFallaDeBase(falla, cadena)}. Lo ya cargado queda; repetir el flujo es seguro.`,
    );
    codigoDeSalida = 1;
  } finally {
    await catalogo?.cerrar().catch(() => undefined);
    if (rol !== null) {
      try {
        await puertos.cerrarRol(cadena, rol.rol);
        info("Login efímero borrado y verificado.");
      } catch (falla) {
        error(
          `ERROR: no se pudo borrar el login efímero ${rol.rol}: ${describirFallaDeBase(falla, cadena)}. Vence solo a los 30 minutos y la próxima corrida lo limpia.`,
        );
        codigoDeSalida = 1;
      }
    }
  }
  return codigoDeSalida;
}
