import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Regla «alcance de sucursal declarado» (AUD-AISL-1 / VFCP-10; DEC de la auditoría de invariantes). El aislamiento por sucursal de Ventas, Fiscal, Compras y el resto lo da SOLO el servidor (las políticas de la base
 * miran la empresa, no la sucursal): un caso de uso que recibe una sucursal en su entrada y no declara el alcance de quien pide deja operar o mirar una sucursal ajena. Por eso todo archivo de `casos-de-uso/` o `consultas/`
 * de un módulo que LEE una sucursal de su entrada (`entrada.sucursalId`, `filtro.sucursales`, `{ sucursalId } = entrada`…) tiene que DECLARAR el alcance (llamar a `exigirAlcance…`, `exigirSucursal`, `sucursalesDelActor`,
 * `resolverSucursal`, `alcanceParaMirar`/`sucursalElegida`, o recibir `alcance` de quien lo lee) o figurar en `arquitectura/alcance-excepciones.json` con su veredicto («delegado»: lo declara quien lo llama, con quién; «no aplica»:
 * una acción con piso SOLO_GERENTE o sin sucursal ajena que proteger) y su motivo. La lista de excepciones solo puede achicarse: su tope es una constante de la prueba que se baja a propósito.
 *
 * Límites que NO ve (alarma para errores honestos, no un límite de seguridad): se mira por ARCHIVO, no por función (un archivo con dos casos de uso, uno sin alcance, pasa si el otro lo declara); no ve una sucursal
 * que el caso de uso lee de una FILA (la orden de compra, la factura, la membresía: `cerrarOrden` necesitó su propia comprobación y su prueba de integración), ni un alcance nombrado de otra forma (alarma falsa: se
 * agrega el nombre a `FORMAS_DE_DECLARAR_EL_ALCANCE`); ni que el alcance declarado se aplique a la sucursal correcta (lo prueba cada caso de uso con un actor de alcance parcial).
 */

/** Cómo un archivo declara el alcance (sobre el código SIN comentarios). */
const FORMAS_DE_DECLARAR_EL_ALCANCE =
  /\balcance\b|exigirAlcance|exigirSucursal|sucursalesDelActor|resolverSucursal|alcanceParaMirar|sucursalElegida|mesaDelAlcance|puedeAnular|ordenEnElAlcance|exigirQueElInvitadorNoEscale|enElAlcance|alcanzaAl|ErrorDeSucursalElegida/;

/** Cómo un archivo lee una sucursal de lo que le pide quien lo llama. */
const LEE_UNA_SUCURSAL_DE_SU_ENTRADA =
  /\b(?:entrada|pedido|filtro|datos|criterios?\w*)\??\.\w*[sS]ucursal\w*|\{[^}]*\b\w*[sS]ucursal\w*\b[^}]*\}\s*=\s*(?:entrada|pedido|filtro|datos)\b/;

/** Archivos que no son casos de uso: tipos, contratos, declaraciones, errores, puertos y el índice. */
const NO_ES_UN_CASO_DE_USO =
  /(?:\.test\.ts$|-apoyo\.ts$|\/(?:contrato|declaraciones|errores|puertos|tipos)[^/]*\.ts$|\/casos-de-uso\/casos-de-uso\.ts$|\/consultas\/consultas\.ts$)/;

export type ArchivoDeCodigo = Readonly<{ ruta: string; codigo: string }>;

export type EntradaDeLaRegla = Readonly<{
  archivos: readonly ArchivoDeCodigo[];
  /** Contenido de `arquitectura/alcance-excepciones.json`, sin validar. */
  registro: unknown;
  /** La cuenta más alta de excepciones que se aceptó jamás: solo se baja. */
  topeMaximo: number;
}>;

const esObjeto = (valor: unknown): valor is Record<string, unknown> =>
  typeof valor === "object" && valor !== null && !Array.isArray(valor);

const sinComentarios = (codigo: string): string =>
  codigo
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "")
    .replace(/\s\/\/.*$/gm, "");

/** Los archivos que leen una sucursal de su entrada: cuáles declaran el alcance y cuáles no. */
export function clasificar(archivos: readonly ArchivoDeCodigo[]): {
  declaran: string[];
  sinAlcance: string[];
} {
  const declaran: string[] = [];
  const sinAlcance: string[] = [];
  for (const a of archivos) {
    if (NO_ES_UN_CASO_DE_USO.test(a.ruta)) continue;
    const codigo = sinComentarios(a.codigo);
    if (!LEE_UNA_SUCURSAL_DE_SU_ENTRADA.test(codigo)) continue;
    (FORMAS_DE_DECLARAR_EL_ALCANCE.test(codigo) ? declaran : sinAlcance).push(a.ruta);
  }
  return { declaran, sinAlcance };
}

/** Todos los problemas de la regla; vacío = cumple. */
export function evaluarAlcanceDeSucursal(entrada: EntradaDeLaRegla): string[] {
  const problemas: string[] = [];
  const registro = entrada.registro;
  if (!esObjeto(registro) || !Array.isArray(registro["excepciones"])) {
    return ["alcance-excepciones.json: tiene que ser un objeto con la lista «excepciones»"];
  }
  const { declaran, sinAlcance } = clasificar(entrada.archivos);
  const existentes = new Set(entrada.archivos.map((a) => a.ruta));
  const vistas = new Set<string>();
  for (const [i, e] of registro["excepciones"].entries()) {
    if (!esObjeto(e) || typeof e["archivo"] !== "string") {
      problemas.push(`alcance-excepciones.json: la excepción ${i + 1} no tiene «archivo»`);
      continue;
    }
    const archivo = e["archivo"];
    if (vistas.has(archivo)) problemas.push(`${archivo}: figura dos veces en las excepciones`);
    vistas.add(archivo);
    if (e["veredicto"] !== "delegado" && e["veredicto"] !== "no aplica") {
      problemas.push(`${archivo}: el veredicto es «delegado» o «no aplica»`);
    }
    if (typeof e["motivo"] !== "string" || e["motivo"].trim().length < 20) {
      problemas.push(`${archivo}: falta el motivo (quién declara el alcance, o por qué no aplica)`);
    }
    if (!existentes.has(archivo)) {
      problemas.push(`${archivo}: figura como excepción pero ese archivo no existe; sacala`);
    } else if (declaran.includes(archivo)) {
      problemas.push(`${archivo}: ya declara su alcance; sacala de las excepciones y bajá el tope`);
    } else if (!sinAlcance.includes(archivo)) {
      problemas.push(`${archivo}: ya no lee una sucursal de su entrada; sacala de las excepciones`);
    }
  }
  for (const archivo of sinAlcance) {
    if (!vistas.has(archivo)) {
      problemas.push(
        `${archivo}: lee una sucursal de su entrada y no declara el alcance; llamá a exigirAlcance… (o al helper de su módulo) o declaralo en arquitectura/alcance-excepciones.json con su motivo`,
      );
    }
  }
  if (registro["excepciones"].length > entrada.topeMaximo) {
    problemas.push(
      `hay ${registro["excepciones"].length} excepciones y el máximo aceptado es ${entrada.topeMaximo}: la lista solo se achica`,
    );
  }
  return problemas;
}

/** Los archivos de `casos-de-uso/` y `consultas/` de cada módulo, con su código (rutas con «/»). */
export function leerArchivosDeLosModulos(raiz: string): ArchivoDeCodigo[] {
  const salida: ArchivoDeCodigo[] = [];
  const recorrer = (carpeta: string): void => {
    for (const e of readdirSync(join(raiz, carpeta), { withFileTypes: true })) {
      const ruta = `${carpeta}/${e.name}`;
      if (e.isDirectory()) recorrer(ruta);
      else if (e.name.endsWith(".ts")) {
        salida.push({ ruta, codigo: readFileSync(join(raiz, ruta), "utf8") });
      }
    }
  };
  for (const modulo of readdirSync(join(raiz, "src/modulos"), { withFileTypes: true })) {
    if (!modulo.isDirectory()) continue;
    for (const carpeta of ["casos-de-uso", "consultas"]) {
      try {
        recorrer(`src/modulos/${modulo.name}/${carpeta}`);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
    }
  }
  return salida;
}
