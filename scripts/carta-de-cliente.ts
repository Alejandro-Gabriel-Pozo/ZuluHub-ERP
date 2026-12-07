import { esClaseDeUso } from "../src/modulos/catalogo/publico";
import { esAlicuotaDelProducto } from "../src/modulos/fiscal/publico";
import { precioDeVentaDesdeTexto, sumarPrecios } from "../src/primitivas/dinero/precio-de-venta";
import { precioUnitarioATexto } from "../src/primitivas/dinero/precio-unitario";
import { uuidV5DeLista } from "../src/primitivas/identificadores/uuid-determinista";
import { UNIDADES } from "../src/primitivas/unidades/unidades";
import { descripcionDeCartaDesdeTexto } from "../src/primitivas/texto/descripcion-de-carta";
import { descripcionDeOpcionDesdeTexto } from "../src/primitivas/texto/descripcion-de-opcion";
import { nombreDeEleccionDesdeTexto } from "../src/primitivas/texto/nombre-de-eleccion";
import {
  claveDeNombre,
  nombreDeProductoDesdeTexto,
} from "../src/primitivas/texto/nombre-de-producto";

/**
 * Carga de la carta de un cliente (workflow `cargar-carta-de-cliente.yml`): lector y planificador PUROS del archivo `scripts/clientes/<codigo>-carta.json`. No tocan la base:
 * validan el archivo contra una lista de lo PERMITIDO (campos, forma de las claves, clases, unidades, dinero en texto decimal ARS) y calculan los identificadores estables.
 * Los límites de cada dato (largo del nombre, alícuotas, precio) NO se repiten acá: se delegan en las primitivas y el dominio que ya los tienen (una regla, un lugar).
 *
 * Identificadores: `uuidV5(empresa, tipo, clave estable)`. La clave la pone quien escribe el archivo y no cambia nunca: renombrar un producto no cambia su id; reusar una clave con
 * otro contenido lo rechaza el caso de uso (`ID_REUTILIZADO`), y repetir el mismo archivo da «ya existía». Dinero: texto decimal, ARS, hasta 2 decimales; nunca `number`.
 * Alcance: la carga es a nivel EMPRESA (precio de empresa; ninguna fila por sucursal). El archivo no puede pedir otra cosa: no hay campo para eso.
 */

export const MONEDA_DE_LA_CARTA = "ARS";
export const VERSION_DEL_ARCHIVO = 1;
export const CLASES_QUE_SE_CARGAN = ["VENDIBLE", "REVENTA"] as const;
export type ClaseQueSeCarga = (typeof CLASES_QUE_SE_CARGAN)[number];

/** El espacio de nombres de los uuid de esta carga. Fijo para siempre: cambiarlo cambiaría todos los ids y duplicaría la carta. */
const ESPACIO_DE_LA_CARGA = "6d1c0b52-3f7a-5e4b-9a28-b1d47c93e0f5";

const MAXIMO_DE_PRODUCTOS = 500;
const MAXIMO_DE_SECCIONES = 100;
const MAXIMO_DE_FAMILIAS = 100;
const MAXIMO_DE_GRUPOS_POR_PRODUCTO = 10;
const MAXIMO_DE_OPCIONES_POR_GRUPO = 50;
const MAXIMO_DE_MIEMBROS_DE_FAMILIA = 50;
const FORMA_DE_CLAVE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const LARGO_MAXIMO_DE_CLAVE = 80;
/** Dinero: entero sin ceros a la izquierda y hasta 2 decimales (centavos); sin signo, miles ni exponente. */
/** Un recargo: igual que un precio pero admite cero. */
const FORMA_DEL_RECARGO = /^(0|[1-9][0-9]{0,11})(\.[0-9]{1,2})?$/;
const FORMA_DEL_PRECIO = /^(0|[1-9][0-9]{0,11})(\.[0-9]{1,2})?$/;

export const CLASES_DE_GRUPO_DE_CARTA = ["INCLUIDA", "VARIANTE", "ADICIONAL"] as const;
export type ClaseDeGrupoDeCarta = (typeof CLASES_DE_GRUPO_DE_CARTA)[number];
/**
 * `recargo`: texto decimal ARS ≥ 0 (por omisión «0»). En un grupo INCLUIDA tiene que ser 0. En un ADICIONAL es el recargo de la empresa de esa opción. En la VARIANTE (tamaño) NO es un recargo del caso de uso
 * (`editarOpciones` lo rechaza en la variante): es la diferencia sobre el `precio` del producto, y el ejecutor carga el precio de cada tamaño como `precio + recargo` (cambiarPrecio por opción).
 */
export type OpcionDeCarta = Readonly<{
  clave: string;
  nombre: string;
  recargo: string;
  /** La línea que dice qué lleva la opción (ficha de la opción, una por empresa y por (grupo, nombre)); `null`: no se carga ninguna. Texto del cliente: solo con su aprobación. */
  descripcion: string | null;
}>;
export type GrupoDeCarta = Readonly<{
  clave: string;
  clase: ClaseDeGrupoDeCarta;
  nombre: string;
  esObligatorio: boolean;
  admiteVarias: boolean;
  /** «Aparece en la guía» de salsas y guarniciones (nunca la variante). Por omisión, no. */
  enGuia: boolean;
  opciones: readonly OpcionDeCarta[];
}>;
export type SeccionDeCarta = Readonly<{ clave: string; nombre: string }>;
export type ProductoDeCarta = Readonly<{
  clave: string;
  nombre: string;
  claseDeUso: ClaseQueSeCarga;
  unidadBaseId: string;
  alicuota: string;
  seccion: string | null;
  descripcion: string | null;
  /** Texto decimal ARS con IVA incluido. */
  precio: string;
  grupos: readonly GrupoDeCarta[];
}>;
export type FamiliaDeCarta = Readonly<{
  clave: string;
  nombre: string;
  /** Si la carta junta a los miembros de la familia en un solo renglón (por omisión, no). */
  agruparEnCarta: boolean;
  /** Informativo: la familia es una propuesta que el dueño no confirmó. Se carga igual y el informe la marca. */
  propuesta: boolean;
  productos: readonly string[];
}>;
export type CartaLeida = Readonly<{
  secciones: readonly SeccionDeCarta[];
  productos: readonly ProductoDeCarta[];
  familias: readonly FamiliaDeCarta[];
}>;

export type ResultadoDeLeerCarta =
  Readonly<{ ok: true; carta: CartaLeida }> | Readonly<{ ok: false; problemas: readonly string[] }>;

const esObjeto = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const comoTexto = (valor: unknown): string => (typeof valor === "string" ? valor : "");

/** Revisa que el objeto tenga EXACTAMENTE campos permitidos (los obligatorios y los opcionales): lo que nadie previó se rechaza. */
function revisarCampos(
  donde: string,
  objeto: Record<string, unknown>,
  obligatorios: readonly string[],
  opcionales: readonly string[],
  problemas: string[],
): void {
  for (const campo of Object.keys(objeto)) {
    if (!obligatorios.includes(campo) && !opcionales.includes(campo)) {
      problemas.push(`${donde}: «${campo}» no es un campo permitido`);
    }
  }
  for (const campo of obligatorios) {
    if (!Object.hasOwn(objeto, campo)) problemas.push(`${donde}: falta «${campo}»`);
  }
}

function leerClave(donde: string, valor: unknown, problemas: string[]): string | null {
  if (
    typeof valor !== "string" ||
    valor.length > LARGO_MAXIMO_DE_CLAVE ||
    !FORMA_DE_CLAVE.test(valor)
  ) {
    problemas.push(
      `${donde}: la clave tiene que ser minúsculas, números y guiones (hasta ${String(LARGO_MAXIMO_DE_CLAVE)} caracteres)`,
    );
    return null;
  }
  return valor;
}

function leerLista(
  donde: string,
  valor: unknown,
  maximo: number,
  problemas: string[],
  minimo = 0,
): readonly unknown[] {
  if (!Array.isArray(valor)) {
    problemas.push(`${donde}: tiene que ser una lista`);
    return [];
  }
  if (valor.length > maximo) {
    problemas.push(`${donde}: no puede tener más de ${String(maximo)} elementos`);
    return [];
  }
  if (valor.length < minimo) {
    problemas.push(`${donde}: tiene que tener al menos ${String(minimo)} elementos`);
    return [];
  }
  return valor as readonly unknown[];
}

function leerBooleano(donde: string, valor: unknown, problemas: string[]): boolean | null {
  if (typeof valor !== "boolean") {
    problemas.push(`${donde}: tiene que ser verdadero o falso`);
    return null;
  }
  return valor;
}

function leerGrupo(donde: string, crudo: unknown, problemas: string[]): GrupoDeCarta | null {
  if (!esObjeto(crudo)) {
    problemas.push(`${donde}: tiene que ser un objeto`);
    return null;
  }
  revisarCampos(
    donde,
    crudo,
    ["clave", "nombre", "esObligatorio", "admiteVarias", "opciones"],
    ["clase", "enGuia"],
    problemas,
  );
  const clave = leerClave(`${donde}.clave`, crudo["clave"], problemas);
  const nombre = nombreDeEleccionDesdeTexto(comoTexto(crudo["nombre"]));
  if (typeof crudo["nombre"] !== "string" || !nombre.ok)
    problemas.push(`${donde}.nombre: no es un nombre de grupo válido`);
  const claseCruda = crudo["clase"] ?? "INCLUIDA";
  const clase = CLASES_DE_GRUPO_DE_CARTA.find((c) => c === claseCruda);
  if (clase === undefined)
    problemas.push(`${donde}.clase: tiene que ser ${CLASES_DE_GRUPO_DE_CARTA.join(", ")}`);
  const enGuia =
    crudo["enGuia"] === undefined
      ? false
      : leerBooleano(`${donde}.enGuia`, crudo["enGuia"], problemas);
  const esObligatorio = leerBooleano(`${donde}.esObligatorio`, crudo["esObligatorio"], problemas);
  const admiteVarias = leerBooleano(`${donde}.admiteVarias`, crudo["admiteVarias"], problemas);
  const opciones: OpcionDeCarta[] = [];
  const clavesDeOpcion = new Set<string>();
  const nombresDeOpcion = new Set<string>();
  const listaDeOpciones = leerLista(
    `${donde}.opciones`,
    crudo["opciones"] ?? [],
    MAXIMO_DE_OPCIONES_POR_GRUPO,
    problemas,
    1,
  );
  listaDeOpciones.forEach((o, i) => {
    const dondeOpcion = `${donde}.opciones[${String(i)}]`;
    if (!esObjeto(o)) {
      problemas.push(`${dondeOpcion}: tiene que ser un objeto`);
      return;
    }
    revisarCampos(dondeOpcion, o, ["clave", "nombre"], ["recargo", "descripcion"], problemas);
    const claveOpcion = leerClave(`${dondeOpcion}.clave`, o["clave"], problemas);
    const nombreOpcion = nombreDeEleccionDesdeTexto(comoTexto(o["nombre"]));
    if (typeof o["nombre"] !== "string" || !nombreOpcion.ok) {
      problemas.push(`${dondeOpcion}.nombre: no es un nombre de opción válido`);
      return;
    }
    if (claveOpcion === null) return;
    if (clavesDeOpcion.has(claveOpcion))
      problemas.push(`${dondeOpcion}: la clave «${claveOpcion}» está repetida en el grupo`);
    if (nombresDeOpcion.has(claveDeNombre(nombreOpcion.valor)))
      problemas.push(`${dondeOpcion}: el nombre «${nombreOpcion.valor}» está repetido en el grupo`);
    clavesDeOpcion.add(claveOpcion);
    nombresDeOpcion.add(claveDeNombre(nombreOpcion.valor));
    const recargo = o["recargo"] ?? "0";
    if (
      typeof recargo !== "string" ||
      !FORMA_DEL_RECARGO.test(recargo) ||
      !precioDeVentaDesdeTexto(recargo).ok
    ) {
      problemas.push(
        `${dondeOpcion}.recargo: tiene que ser texto decimal ${MONEDA_DE_LA_CARTA}, 0 o más, con hasta 2 decimales`,
      );
      return;
    }
    if (clase === "INCLUIDA" && /[1-9]/.test(recargo)) {
      problemas.push(`${dondeOpcion}.recargo: un grupo INCLUIDA no lleva recargo`);
    }
    let descripcion: string | null = null;
    if (o["descripcion"] !== undefined && o["descripcion"] !== null) {
      const leidaLaDescripcion =
        typeof o["descripcion"] === "string"
          ? descripcionDeOpcionDesdeTexto(o["descripcion"])
          : null;
      if (leidaLaDescripcion === null || !leidaLaDescripcion.ok) {
        problemas.push(
          `${dondeOpcion}.descripcion: no es una descripción de opción válida (1 a 120, una línea)`,
        );
        return;
      }
      descripcion = leidaLaDescripcion.valor;
    }
    opciones.push({ clave: claveOpcion, nombre: nombreOpcion.valor, recargo, descripcion });
  });
  if (
    clave === null ||
    !nombre.ok ||
    clase === undefined ||
    esObligatorio === null ||
    admiteVarias === null ||
    enGuia === null
  )
    return null;
  if (clase === "VARIANTE" && enGuia)
    problemas.push(`${donde}.enGuia: la variante de tamaño nunca aparece en la guía`);
  // La variante de tamaño es siempre obligatoria y de una sola elección (el dominio lo fija así): el archivo no puede pedir otra cosa.
  if (clase === "VARIANTE" && (!esObligatorio || admiteVarias))
    problemas.push(`${donde}: la variante es obligatoria y de una sola elección`);
  return { clave, clase, nombre: nombre.valor, esObligatorio, admiteVarias, enGuia, opciones };
}

function leerProducto(
  donde: string,
  crudo: unknown,
  seccionesPorClave: ReadonlySet<string>,
  problemas: string[],
): ProductoDeCarta | null {
  if (!esObjeto(crudo)) {
    problemas.push(`${donde}: tiene que ser un objeto`);
    return null;
  }
  revisarCampos(
    donde,
    crudo,
    ["clave", "nombre", "claseDeUso", "alicuota", "precio"],
    ["unidadBaseId", "seccion", "descripcion", "grupos"],
    problemas,
  );
  const clave = leerClave(`${donde}.clave`, crudo["clave"], problemas);
  const nombre = nombreDeProductoDesdeTexto(comoTexto(crudo["nombre"]));
  if (typeof crudo["nombre"] !== "string" || !nombre.ok)
    problemas.push(`${donde}.nombre: no es un nombre de producto válido`);
  const clase = crudo["claseDeUso"];
  const claseValida =
    typeof clase === "string" &&
    esClaseDeUso(clase) &&
    (CLASES_QUE_SE_CARGAN as readonly string[]).includes(clase);
  if (!claseValida)
    problemas.push(
      `${donde}.claseDeUso: solo se cargan ${CLASES_QUE_SE_CARGAN.join(" o ")} (la clase no se puede cambiar después)`,
    );
  const unidad = crudo["unidadBaseId"] ?? "UNIDAD";
  if (typeof unidad !== "string" || !Object.hasOwn(UNIDADES, unidad))
    problemas.push(`${donde}.unidadBaseId: no es una unidad conocida`);
  const alicuota = crudo["alicuota"];
  if (typeof alicuota !== "string" || !esAlicuotaDelProducto(alicuota))
    problemas.push(`${donde}.alicuota: no es una alícuota que el producto ofrezca`);
  const precio = crudo["precio"];
  if (
    typeof precio !== "string" ||
    !FORMA_DEL_PRECIO.test(precio) ||
    !precioDeVentaDesdeTexto(precio).ok ||
    precio.replace(/[0.]/g, "") === ""
  ) {
    problemas.push(
      `${donde}.precio: tiene que ser texto decimal en ${MONEDA_DE_LA_CARTA}, mayor que cero y con hasta 2 decimales (por ejemplo "10000.00")`,
    );
  }
  let seccion: string | null = null;
  if (crudo["seccion"] !== undefined && crudo["seccion"] !== null) {
    seccion = leerClave(`${donde}.seccion`, crudo["seccion"], problemas);
    if (seccion !== null && !seccionesPorClave.has(seccion))
      problemas.push(`${donde}.seccion: «${seccion}» no está en las secciones del archivo`);
  }
  let descripcion: string | null = null;
  if (crudo["descripcion"] !== undefined && crudo["descripcion"] !== null) {
    const leida =
      typeof crudo["descripcion"] === "string"
        ? descripcionDeCartaDesdeTexto(crudo["descripcion"])
        : null;
    if (leida === null || !leida.ok)
      problemas.push(`${donde}.descripcion: no es una descripción de carta válida`);
    else descripcion = leida.valor;
  }
  const grupos: GrupoDeCarta[] = [];
  const clavesDeGrupo = new Set<string>();
  const nombresDeGrupo = new Set<string>();
  if (crudo["grupos"] !== undefined) {
    leerLista(`${donde}.grupos`, crudo["grupos"], MAXIMO_DE_GRUPOS_POR_PRODUCTO, problemas).forEach(
      (g, i) => {
        const grupo = leerGrupo(`${donde}.grupos[${String(i)}]`, g, problemas);
        if (grupo === null) return;
        if (clavesDeGrupo.has(grupo.clave))
          problemas.push(`${donde}.grupos[${String(i)}]: la clave «${grupo.clave}» está repetida`);
        if (nombresDeGrupo.has(claveDeNombre(grupo.nombre)))
          problemas.push(
            `${donde}.grupos[${String(i)}]: el nombre «${grupo.nombre}» está repetido`,
          );
        if (grupo.clase === "VARIANTE" && grupos.some((otro) => otro.clase === "VARIANTE"))
          problemas.push(`${donde}.grupos[${String(i)}]: un producto tiene a lo sumo una variante`);
        clavesDeGrupo.add(grupo.clave);
        nombresDeGrupo.add(claveDeNombre(grupo.nombre));
        grupos.push(grupo);
      },
    );
  }
  if (
    clave === null ||
    !nombre.ok ||
    !claseValida ||
    typeof unidad !== "string" ||
    typeof alicuota !== "string" ||
    typeof precio !== "string"
  )
    return null;
  return {
    clave,
    nombre: nombre.valor,
    claseDeUso: clase as ClaseQueSeCarga,
    unidadBaseId: unidad,
    alicuota,
    seccion,
    descripcion,
    precio,
    grupos,
  };
}

/**
 * Lee y revisa el archivo de la carta. Devuelve los problemas (sin valores del negocio de más) o la carta en forma canónica. Nada se escribe ni se lee de la base.
 */
export function leerCarta(crudo: unknown): ResultadoDeLeerCarta {
  const problemas: string[] = [];
  if (!esObjeto(crudo))
    return { ok: false, problemas: ["el archivo de la carta tiene que ser un objeto"] };
  revisarCampos(
    "carta",
    crudo,
    ["version", "moneda", "secciones", "productos"],
    ["familias"],
    problemas,
  );
  if (crudo["version"] !== VERSION_DEL_ARCHIVO)
    problemas.push(`version: tiene que ser ${String(VERSION_DEL_ARCHIVO)}`);
  if (crudo["moneda"] !== MONEDA_DE_LA_CARTA)
    problemas.push(`moneda: tiene que ser «${MONEDA_DE_LA_CARTA}»`);

  const secciones: SeccionDeCarta[] = [];
  const clavesDeSeccion = new Set<string>();
  const nombresDeSeccion = new Set<string>();
  leerLista("secciones", crudo["secciones"], MAXIMO_DE_SECCIONES, problemas).forEach((s, i) => {
    const donde = `secciones[${String(i)}]`;
    if (!esObjeto(s)) {
      problemas.push(`${donde}: tiene que ser un objeto`);
      return;
    }
    revisarCampos(donde, s, ["clave", "nombre"], [], problemas);
    const clave = leerClave(`${donde}.clave`, s["clave"], problemas);
    const nombre = nombreDeEleccionDesdeTexto(comoTexto(s["nombre"]));
    if (typeof s["nombre"] !== "string" || !nombre.ok) {
      problemas.push(`${donde}.nombre: no es un nombre de sección válido`);
      return;
    }
    if (clave === null) return;
    if (clavesDeSeccion.has(clave)) problemas.push(`${donde}: la clave «${clave}» está repetida`);
    if (nombresDeSeccion.has(claveDeNombre(nombre.valor)))
      problemas.push(`${donde}: el nombre «${nombre.valor}» está repetido`);
    clavesDeSeccion.add(clave);
    nombresDeSeccion.add(claveDeNombre(nombre.valor));
    secciones.push({ clave, nombre: nombre.valor });
  });

  const productos: ProductoDeCarta[] = [];
  const clavesDeProducto = new Set<string>();
  const nombresDeProducto = new Set<string>();
  leerLista("productos", crudo["productos"], MAXIMO_DE_PRODUCTOS, problemas).forEach((p, i) => {
    const donde = `productos[${String(i)}]`;
    const producto = leerProducto(donde, p, clavesDeSeccion, problemas);
    if (producto === null) return;
    if (clavesDeProducto.has(producto.clave))
      problemas.push(`${donde}: la clave «${producto.clave}» está repetida`);
    if (nombresDeProducto.has(claveDeNombre(producto.nombre)))
      problemas.push(`${donde}: el nombre «${producto.nombre}» está repetido`);
    clavesDeProducto.add(producto.clave);
    nombresDeProducto.add(claveDeNombre(producto.nombre));
    productos.push(producto);
  });

  // La ficha de una opción es UNA por empresa y por (grupo, nombre): el mismo texto en todos los platos que la nombran.
  const textoDeLaFicha = new Map<string, string>();
  for (const p of productos) {
    for (const g of p.grupos) {
      for (const o of g.opciones) {
        if (o.descripcion === null) continue;
        const clave = JSON.stringify([claveDeNombre(g.nombre), claveDeNombre(o.nombre)]);
        const previa = textoDeLaFicha.get(clave);
        if (previa !== undefined && previa !== o.descripcion)
          problemas.push(
            `productos: la opción «${o.nombre}» del grupo «${g.nombre}» tiene dos descripciones distintas (la ficha es una sola por empresa)`,
          );
        textoDeLaFicha.set(clave, o.descripcion);
      }
    }
  }

  const familias: FamiliaDeCarta[] = [];
  const clavesDeFamilia = new Set<string>();
  const nombresDeFamilia = new Set<string>();
  const productoEnFamilia = new Map<string, string>();
  if (crudo["familias"] !== undefined) {
    leerLista("familias", crudo["familias"], MAXIMO_DE_FAMILIAS, problemas).forEach((f, i) => {
      const donde = `familias[${String(i)}]`;
      if (!esObjeto(f)) {
        problemas.push(`${donde}: tiene que ser un objeto`);
        return;
      }
      revisarCampos(
        donde,
        f,
        ["clave", "nombre", "productos"],
        ["agruparEnCarta", "propuesta"],
        problemas,
      );
      const agruparEnCarta =
        f["agruparEnCarta"] === undefined
          ? false
          : leerBooleano(`${donde}.agruparEnCarta`, f["agruparEnCarta"], problemas);
      const propuesta =
        f["propuesta"] === undefined
          ? false
          : leerBooleano(`${donde}.propuesta`, f["propuesta"], problemas);
      const clave = leerClave(`${donde}.clave`, f["clave"], problemas);
      const nombre = nombreDeProductoDesdeTexto(comoTexto(f["nombre"]));
      if (typeof f["nombre"] !== "string" || !nombre.ok) {
        problemas.push(`${donde}.nombre: no es un nombre de familia válido`);
        return;
      }
      const miembros: string[] = [];
      leerLista(
        `${donde}.productos`,
        f["productos"],
        MAXIMO_DE_MIEMBROS_DE_FAMILIA,
        problemas,
        2,
      ).forEach((m, j) => {
        const miembro = leerClave(`${donde}.productos[${String(j)}]`, m, problemas);
        if (miembro === null) return;
        if (!clavesDeProducto.has(miembro))
          problemas.push(
            `${donde}.productos[${String(j)}]: «${miembro}» no es un producto del archivo`,
          );
        else if (productoEnFamilia.has(miembro))
          problemas.push(
            `${donde}.productos[${String(j)}]: «${miembro}» ya está en la familia «${productoEnFamilia.get(miembro) ?? ""}»`,
          );
        else {
          productoEnFamilia.set(miembro, clave ?? "");
          miembros.push(miembro);
        }
      });
      if (clave === null) return;
      if (clavesDeFamilia.has(clave)) problemas.push(`${donde}: la clave «${clave}» está repetida`);
      if (nombresDeFamilia.has(claveDeNombre(nombre.valor)))
        problemas.push(`${donde}: el nombre «${nombre.valor}» está repetido`);
      clavesDeFamilia.add(clave);
      nombresDeFamilia.add(claveDeNombre(nombre.valor));
      if (agruparEnCarta === null || propuesta === null) return;
      familias.push({
        clave,
        nombre: nombre.valor,
        agruparEnCarta,
        propuesta,
        productos: miembros,
      });
    });
  }

  if (problemas.length > 0) return { ok: false, problemas };
  return { ok: true, carta: { secciones, productos, familias } };
}

export type TipoDeIdDeCarta =
  "seccion" | "familia" | "producto" | "grupo" | "opcion" | "precio" | "ficha";

/**
 * El id estable de algo de la carta: uuid v5 de (empresa, tipo, claves). Mismo archivo en la misma empresa = mismos ids; otra empresa = otros ids (aislamiento: ningún id se comparte).
 * `partes` es la clave del elemento y, para grupos, opciones y precios, la del producto que lo contiene.
 */
export function idDeCarta(
  empresaId: string,
  tipo: TipoDeIdDeCarta,
  partes: readonly string[],
): string {
  return uuidV5DeLista(ESPACIO_DE_LA_CARGA, [empresaId, tipo, ...partes]);
}

export type MapaDeIds = Readonly<Record<string, string>>;

/** El mapa «clave estable → id» de toda la carta, para el informe (`seccion:clave`, `producto:clave`, `grupo:producto/clave`…). */
export function mapaDeIds(empresaId: string, carta: CartaLeida): MapaDeIds {
  const mapa: Record<string, string> = {};
  for (const s of carta.secciones)
    mapa[`seccion:${s.clave}`] = idDeCarta(empresaId, "seccion", [s.clave]);
  for (const f of carta.familias)
    mapa[`familia:${f.clave}`] = idDeCarta(empresaId, "familia", [f.clave]);
  for (const p of carta.productos) {
    mapa[`producto:${p.clave}`] = idDeCarta(empresaId, "producto", [p.clave]);
    // Con variante, el precio del producto no existe: cada tamaño tiene el suyo (`PRECIO_DE_PRODUCTO_CON_VARIANTE`).
    if (!p.grupos.some((g) => g.clase === "VARIANTE"))
      mapa[`precio:${p.clave}`] = idDeCarta(empresaId, "precio", [p.clave]);
    for (const g of p.grupos) {
      mapa[`grupo:${p.clave}/${g.clave}`] = idDeCarta(empresaId, "grupo", [p.clave, g.clave]);
      for (const o of g.opciones) {
        mapa[`opcion:${p.clave}/${g.clave}/${o.clave}`] = idDeCarta(empresaId, "opcion", [
          p.clave,
          g.clave,
          o.clave,
        ]);
        if (o.descripcion !== null)
          mapa[`ficha:${claveDeNombre(g.nombre)}/${claveDeNombre(o.nombre)}`] = idDeCarta(
            empresaId,
            "ficha",
            [claveDeNombre(g.nombre), claveDeNombre(o.nombre)],
          );
        if (g.clase === "VARIANTE")
          mapa[`precio:${p.clave}/${g.clave}/${o.clave}`] = idDeCarta(empresaId, "precio", [
            p.clave,
            g.clave,
            o.clave,
          ]);
      }
    }
  }
  return mapa;
}

/** El orden fijo de la carga (paso 2 en adelante): secciones → productos → grupos y opciones → precios → sección al final → familias. Es una constante para que lo fije una prueba. */
export const ORDEN_DE_LA_CARGA = [
  "secciones",
  "productos",
  "opciones",
  "fichas",
  "precios",
  "asignar-seccion",
  "familias",
] as const;

/**
 * El precio de un tamaño de la variante: `precio` del producto + `recargo` de la opción, exacto (bigint, escala 6; nunca `number`). Los dos vienen ya revisados por `leerCarta`.
 * Previene: sumar en coma flotante (0.1 + 0.2) o escribir a mano el precio de cada tamaño y que no cierre con el base.
 */
export function precioDeUnTamano(precio: string, recargo: string): string {
  const base = precioDeVentaDesdeTexto(precio);
  const extra = precioDeVentaDesdeTexto(recargo);
  if (!base.ok || !extra.ok) throw new RangeError("precio o recargo inválido");
  return precioUnitarioATexto(sumarPrecios(base.valor, [extra.valor]));
}
