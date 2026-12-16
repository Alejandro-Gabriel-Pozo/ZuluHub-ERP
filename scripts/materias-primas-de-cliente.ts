import { esClaseDeUso } from "../src/modulos/catalogo/publico";
import { uuidV5DeLista } from "../src/primitivas/identificadores/uuid-determinista";
import {
  claveDeNombre,
  nombreDeProductoDesdeTexto,
} from "../src/primitivas/texto/nombre-de-producto";
import { UNIDADES, type CodigoDeUnidad, type Dimension } from "../src/primitivas/unidades/unidades";

/**
 * Carga de las materias primas de un cliente (workflow `cargar-materias-primas-de-cliente.yml`): lector PURO del archivo `scripts/clientes/<codigo>-materias-primas.json`. No toca la base: valida
 * el archivo contra una lista de lo PERMITIDO y calcula los identificadores estables. Los límites de cada dato (largo y caracteres del nombre, unidades) NO se repiten acá: se delegan en las
 * primitivas que ya los tienen (una regla, un lugar).
 *
 * Qué se carga (fase 1): nombre, clase y unidad base de cada producto (alta rápida del catálogo: queda «Falta completar» y no se vende) y su control de stock. `rubro`, `tipoDeControl` y `variantes`
 * (cómo se compra, cómo se cuenta, factor) se VALIDAN como forma pero NO se cargan: el catálogo no guarda el rubro de una materia prima y las presentaciones de compra son una fase aparte.
 *
 * Identificador: `uuidV5(empresa, "materia-prima", clave)`, con la clave = el nombre canónico en minúscula (`claveDeNombre`, la misma con la que la base garantiza un nombre único por empresa). El archivo
 * regenerado con otro orden o con otro `n` da los MISMOS ids; renombrar un producto es otro producto (el nombre ya es la identidad en el catálogo). La unidad base no cambia nunca: el archivo la trae por
 * producto y se coteja contra la dimensión de su `tipoDeControl` (Peso → masa, Volumen → volumen, Unidad / Envase → conteo).
 */

/** Las únicas clases que carga esta fase: ambas llevan stock propio (`seControlaStockLaClase`). El elaborado necesita receta y va aparte. */
export const CLASES_QUE_SE_CARGAN_COMO_MATERIA_PRIMA = ["MATERIA_PRIMA", "REVENTA"] as const;
export type ClaseDeMateriaPrima = (typeof CLASES_QUE_SE_CARGAN_COMO_MATERIA_PRIMA)[number];

/** Cada `tipoDeControl` del Excel del dueño y la dimensión de unidad que le corresponde. */
const DIMENSION_DEL_TIPO_DE_CONTROL: Readonly<Record<string, Dimension>> = {
  Peso: "MASA",
  Volumen: "VOLUMEN",
  "Unidad / Envase": "CONTEO",
};

/** El espacio de nombres de los uuid de esta carga. Fijo para siempre: cambiarlo cambiaría todos los ids y duplicaría los productos. */
const ESPACIO_DE_LA_CARGA_DE_MATERIAS_PRIMAS = "3b7e5a90-1c2d-5f64-8a1e-7d9c4b2f6a13";

const MAXIMO_DE_PRODUCTOS = 500;
const MAXIMO_DE_VARIANTES = 30;
const MAXIMO_DE_TEXTO_LIBRE = 200;
const MAXIMO_DE_N = 100_000;

export type MateriaPrima = Readonly<{
  /** El nombre canónico en minúscula: identidad estable del producto en el archivo. */
  clave: string;
  nombre: string;
  claseDeUso: ClaseDeMateriaPrima;
  unidadBaseId: CodigoDeUnidad;
}>;

export type MateriasPrimasLeidas = Readonly<{ productos: readonly MateriaPrima[] }>;

export type ResultadoDeLeerMateriasPrimas =
  | Readonly<{ ok: true; materiasPrimas: MateriasPrimasLeidas }>
  | Readonly<{ ok: false; problemas: readonly string[] }>;

const esObjeto = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** Revisa que el objeto tenga EXACTAMENTE campos permitidos: lo que nadie previó se rechaza. */
function revisarCampos(
  donde: string,
  objeto: Record<string, unknown>,
  permitidos: readonly string[],
  problemas: string[],
): void {
  for (const campo of Object.keys(objeto)) {
    if (!permitidos.includes(campo))
      problemas.push(`${donde}: «${campo}» no es un campo permitido`);
  }
  for (const campo of permitidos) {
    if (!Object.hasOwn(objeto, campo)) problemas.push(`${donde}: falta «${campo}»`);
  }
}

/** Texto libre que NO se carga (rubro, formas de compra): solo se exige que sea texto no vacío y acotado. */
function textoLibreValido(valor: unknown): boolean {
  return (
    typeof valor === "string" &&
    valor.trim() !== "" &&
    valor.length <= MAXIMO_DE_TEXTO_LIBRE &&
    valor === valor.trim()
  );
}

const CAMPOS_DEL_PRODUCTO = [
  "n",
  "nombre",
  "rubro",
  "clase",
  "tipoDeControl",
  "unidadBase",
  "variantes",
] as const;
const CAMPOS_DE_LA_VARIANTE = ["original", "compra", "conteo", "factor"] as const;

function leerVariantes(donde: string, valor: unknown, problemas: string[]): void {
  if (!Array.isArray(valor)) {
    problemas.push(`${donde}.variantes: tiene que ser una lista`);
    return;
  }
  if (valor.length > MAXIMO_DE_VARIANTES) {
    problemas.push(
      `${donde}.variantes: no puede tener más de ${String(MAXIMO_DE_VARIANTES)} elementos`,
    );
    return;
  }
  valor.forEach((v: unknown, i) => {
    const aca = `${donde}.variantes[${String(i)}]`;
    if (!esObjeto(v)) {
      problemas.push(`${aca}: tiene que ser un objeto`);
      return;
    }
    revisarCampos(aca, v, CAMPOS_DE_LA_VARIANTE, problemas);
    for (const campo of CAMPOS_DE_LA_VARIANTE) {
      if (Object.hasOwn(v, campo) && !textoLibreValido(v[campo])) {
        problemas.push(
          `${aca}.${campo}: tiene que ser un texto no vacío, sin espacios en los bordes`,
        );
      }
    }
  });
}

/** Lee y revisa el archivo. Un archivo con CUALQUIER problema no se carga: se informan todos juntos. */
export function leerMateriasPrimas(crudo: unknown): ResultadoDeLeerMateriasPrimas {
  const problemas: string[] = [];
  if (!esObjeto(crudo)) {
    return { ok: false, problemas: ["el archivo de materias primas tiene que ser un objeto"] };
  }
  revisarCampos("archivo", crudo, ["productos"], problemas);
  const lista = crudo["productos"];
  if (!Array.isArray(lista)) {
    problemas.push("productos: tiene que ser una lista");
    return { ok: false, problemas };
  }
  if (lista.length === 0 || lista.length > MAXIMO_DE_PRODUCTOS) {
    problemas.push(`productos: tiene que tener entre 1 y ${String(MAXIMO_DE_PRODUCTOS)} elementos`);
    return { ok: false, problemas };
  }

  const productos: MateriaPrima[] = [];
  const claves = new Set<string>();
  const numeros = new Set<number>();
  lista.forEach((p: unknown, i) => {
    const donde = `productos[${String(i)}]`;
    if (!esObjeto(p)) {
      problemas.push(`${donde}: tiene que ser un objeto`);
      return;
    }
    revisarCampos(donde, p, CAMPOS_DEL_PRODUCTO, problemas);

    const n = p["n"];
    if (typeof n !== "number" || !Number.isInteger(n) || n < 1 || n > MAXIMO_DE_N) {
      problemas.push(`${donde}.n: tiene que ser un entero positivo`);
    } else if (numeros.has(n)) {
      problemas.push(`${donde}.n: el número ${String(n)} está repetido`);
    } else {
      numeros.add(n);
    }

    const nombre = typeof p["nombre"] === "string" ? nombreDeProductoDesdeTexto(p["nombre"]) : null;
    if (nombre === null || !nombre.ok) {
      problemas.push(`${donde}.nombre: no es un nombre de producto válido`);
    }
    if (!textoLibreValido(p["rubro"])) {
      problemas.push(`${donde}.rubro: tiene que ser un texto no vacío, sin espacios en los bordes`);
    }

    const clase = p["clase"];
    const claseValida =
      typeof clase === "string" &&
      esClaseDeUso(clase) &&
      (CLASES_QUE_SE_CARGAN_COMO_MATERIA_PRIMA as readonly string[]).includes(clase);
    if (!claseValida) {
      problemas.push(
        `${donde}.clase: tiene que ser una de ${CLASES_QUE_SE_CARGAN_COMO_MATERIA_PRIMA.join(", ")}`,
      );
    }

    const tipo = p["tipoDeControl"];
    const dimensionEsperada =
      typeof tipo === "string" && Object.hasOwn(DIMENSION_DEL_TIPO_DE_CONTROL, tipo)
        ? DIMENSION_DEL_TIPO_DE_CONTROL[tipo]
        : undefined;
    if (dimensionEsperada === undefined) {
      problemas.push(
        `${donde}.tipoDeControl: tiene que ser uno de ${Object.keys(DIMENSION_DEL_TIPO_DE_CONTROL).join(", ")}`,
      );
    }

    const unidad = p["unidadBase"];
    const unidadValida = typeof unidad === "string" && Object.hasOwn(UNIDADES, unidad);
    if (!unidadValida) {
      problemas.push(`${donde}.unidadBase: no es una unidad de la lista cerrada`);
    } else if (
      dimensionEsperada !== undefined &&
      UNIDADES[unidad as CodigoDeUnidad].dimension !== dimensionEsperada
    ) {
      problemas.push(`${donde}.unidadBase: no corresponde al tipo de control «${String(tipo)}»`);
    }

    leerVariantes(donde, p["variantes"], problemas);

    if (nombre === null || !nombre.ok || !claseValida || !unidadValida) return;
    const clave = claveDeNombre(nombre.valor);
    if (claves.has(clave)) {
      problemas.push(
        `${donde}.nombre: «${nombre.valor}» está repetido (el nombre es único por empresa)`,
      );
      return;
    }
    claves.add(clave);
    productos.push({
      clave,
      nombre: nombre.valor,
      claseDeUso: clase as ClaseDeMateriaPrima,
      unidadBaseId: unidad as CodigoDeUnidad,
    });
  });

  return problemas.length > 0
    ? { ok: false, problemas }
    : { ok: true, materiasPrimas: { productos } };
}

/** El id estable de una materia prima en una empresa: mismo archivo y misma empresa = mismos ids; otra empresa = otros ids (aislamiento: ningún id se comparte). */
export function idDeMateriaPrima(empresaId: string, clave: string): string {
  return uuidV5DeLista(ESPACIO_DE_LA_CARGA_DE_MATERIAS_PRIMAS, [empresaId, "materia-prima", clave]);
}

export type MapaDeIdsDeMateriasPrimas = Readonly<Record<string, string>>;

/** El mapa «nombre → id» de todo lo que el archivo nombra, para el informe. */
export function mapaDeIdsDeMateriasPrimas(
  empresaId: string,
  leidas: MateriasPrimasLeidas,
): MapaDeIdsDeMateriasPrimas {
  const mapa: Record<string, string> = {};
  for (const p of leidas.productos) mapa[p.nombre] = idDeMateriaPrima(empresaId, p.clave);
  return mapa;
}
