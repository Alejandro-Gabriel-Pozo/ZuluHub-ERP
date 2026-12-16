import type { ContextoOperativo } from "../src/contexto/contexto";
import type { CasosDeUsoDeCatalogo, ConsultasDeCatalogo } from "../src/modulos/catalogo/publico";
import type { CasosDeUsoDeStock, ConsultasDeStock } from "../src/modulos/stock/publico";
import { claveDeNombre } from "../src/primitivas/texto/nombre-de-producto";
import {
  idDeMateriaPrima,
  mapaDeIdsDeMateriasPrimas,
  type MapaDeIdsDeMateriasPrimas,
  type MateriaPrima,
  type MateriasPrimasLeidas,
} from "./materias-primas-de-cliente";

/**
 * Carga de las materias primas de un cliente (workflow `cargar-materias-primas-de-cliente.yml`): el planificador y el ejecutor, sobre los casos de uso y las consultas que YA existen del catálogo y
 * del stock (sin SQL propio: permisos, validación, idempotencia, módulo encendido y auditoría son los de siempre). Recibe el archivo ya revisado (`leerMateriasPrimas`) y un contexto operativo firmado
 * de una persona con permiso.
 *
 * Reglas:
 *  - La carga SOLO AGREGA. Lo que ya existe y es igual, se saltea; lo que existe con el mismo id pero distinto (otra unidad, otro nombre, desactivado) se INFORMA como «difiere» y no se toca (la unidad
 *    base no cambia nunca); lo que chocaría (mismo nombre con otro id, otra clase con el mismo id) es un RECHAZO y no se escribe NADA.
 *  - Por producto, dos pasos con casos de uso: el alta rápida del catálogo (`crearProductoRapido`: queda «Falta completar» y no se vende) y el control de stock (`controlarArticulo`, para poder contarlo).
 *    SUPUESTO (DEC-CAT-067): se controlan todos. Son dos transacciones (catálogo y stock son módulos distintos): si se corta entre las dos queda el producto sin controlar, que es coherente; repetir lo termina.
 *  - Si el stock no está disponible para la empresa (módulo o perilla apagados, o la persona sin permiso), `ver` lo informa y `aplicar` carga SOLO el catálogo y lo dice; no es una falla.
 *  - Cada paso lleva el id estable del producto: repetir da «ya existía»; dos corridas a la vez se serializan en la base y la segunda ve lo hecho por la primera.
 */

export type CasosDeLaCargaDeMateriasPrimas = Pick<CasosDeUsoDeCatalogo, "crearProductoRapido"> &
  Pick<CasosDeUsoDeStock, "controlarArticulo">;
export type ConsultasDeLaCargaDeMateriasPrimas = Pick<
  ConsultasDeCatalogo,
  "listarProductos" | "verProducto"
> &
  Pick<ConsultasDeStock, "controlDeStockDelProducto">;

export type TipoDeRenglonDeMateriaPrima = "producto" | "control";
export type AccionDeRenglonDeMateriaPrima =
  "CREAR" | "SIN_CAMBIOS" | "DIFIERE" | "RECHAZO" | "NO_CARGADA" | "FALLA";

export type RenglonDeMateriaPrima = Readonly<{
  tipo: TipoDeRenglonDeMateriaPrima;
  /** El nombre del producto tal como está en el archivo. */
  clave: string;
  accion: AccionDeRenglonDeMateriaPrima;
  detalle?: string;
}>;

export type InformeDeMateriasPrimas = Readonly<{
  modo: "ver" | "aplicar";
  /** `true` si no hubo rechazos ni fallas. */
  ok: boolean;
  renglones: readonly RenglonDeMateriaPrima[];
  cuenta: Readonly<Record<AccionDeRenglonDeMateriaPrima, number>>;
  /** `false` si el stock no estaba disponible: se cargó (o se cargaría) solo el catálogo. */
  stockDisponible: boolean;
  /** Nombre → id de todo lo que el archivo nombra (de ESTA empresa). */
  ids: MapaDeIdsDeMateriasPrimas;
}>;

export type EntradaDeCargarMateriasPrimas = Readonly<{
  modo: "ver" | "aplicar";
  materiasPrimas: MateriasPrimasLeidas;
  contexto: ContextoOperativo;
  casos: CasosDeLaCargaDeMateriasPrimas;
  consultas: ConsultasDeLaCargaDeMateriasPrimas;
}>;

const CUENTA_VACIA: Record<AccionDeRenglonDeMateriaPrima, number> = {
  CREAR: 0,
  SIN_CAMBIOS: 0,
  DIFIERE: 0,
  RECHAZO: 0,
  NO_CARGADA: 0,
  FALLA: 0,
};

/** Los rechazos del control por falta de permiso, de alcance o de módulo: el producto queda creado y sin controlar. Lo demás no es «sin stock»: es una falla (la misma lista que el alta rápida de la web). */
const SIN_CONTROL: ReadonlySet<unknown> = new Set([
  "SIN_PERMISO",
  "SIN_CAPACIDAD",
  "MODULO_EN_DESARROLLO",
  "MODULO_NO_ACTIVO",
  "MODULO_EN_SOLO_LECTURA",
  "SUCURSAL_FUERA_DE_ALCANCE",
]);

const MOTIVO_SIN_STOCK =
  "el control de stock no está disponible para esta empresa (módulo o perilla apagados, o sin permiso): se carga solo el catálogo";

class Falla extends Error {
  constructor(
    readonly tipo: TipoDeRenglonDeMateriaPrima,
    readonly clave: string,
    readonly motivo: string,
  ) {
    super(motivo);
  }
}

/** El nombre del error (nunca su contenido: puede llevar datos). */
function nombreDelError(error: unknown): string {
  if (typeof error === "string") return error;
  if (typeof error === "object" && error !== null && "error" in error) return String(error.error);
  if (typeof error === "object" && error !== null && "tipo" in error) return String(error.tipo);
  return "ERROR";
}

function exigir<S>(
  tipo: TipoDeRenglonDeMateriaPrima,
  clave: string,
  r: Readonly<{ ok: true; valor: S } | { ok: false; error: unknown }>,
): S {
  if (r.ok) return r.valor;
  throw new Falla(tipo, clave, nombreDelError(r.error));
}

/** Lo que se necesita saber de un producto que ya existe. */
type Existente = Readonly<{
  claseDeUso: string;
  nombre: string;
  unidadBaseId: string;
  activo: boolean;
}>;

async function planificarYCargar(
  entrada: EntradaDeCargarMateriasPrimas,
): Promise<InformeDeMateriasPrimas> {
  const { materiasPrimas, contexto, casos, consultas, modo } = entrada;
  const empresa = contexto.empresaId as string;
  const ids = mapaDeIdsDeMateriasPrimas(empresa, materiasPrimas);
  const renglones: RenglonDeMateriaPrima[] = [];
  const nota = (
    tipo: TipoDeRenglonDeMateriaPrima,
    clave: string,
    accion: AccionDeRenglonDeMateriaPrima,
    detalle?: string,
  ) => {
    renglones.push(
      detalle === undefined ? { tipo, clave, accion } : { tipo, clave, accion, detalle },
    );
  };

  // ---- lectura del estado de la empresa (solo lectura) ----
  const todos: { id: string; nombre: string }[] = [];
  let despuesDe: { nombreClave: string; id: string } | undefined;
  for (let pagina = 0; ; pagina += 1) {
    if (pagina >= 1000) throw new Falla("producto", "(lista)", "DEMASIADAS_PAGINAS");
    const p = exigir(
      "producto",
      "(lista)",
      await consultas.listarProductos(contexto, despuesDe === undefined ? {} : { despuesDe }),
    );
    todos.push(...p.productos.map((x) => ({ id: x.id, nombre: x.nombre })));
    if (p.siguiente === null) break;
    despuesDe = p.siguiente;
  }
  const idsDeHoy = new Set(todos.map((p) => p.id));
  const porNombre = new Map(todos.map((p) => [claveDeNombre(p.nombre), p.id]));

  const existentes = new Map<string, Existente>();
  for (const p of materiasPrimas.productos) {
    const id = idDeMateriaPrima(empresa, p.clave);
    if (!idsDeHoy.has(id)) continue;
    const ficha = exigir(
      "producto",
      p.nombre,
      await consultas.verProducto(contexto, { productoId: id }),
    );
    if (ficha === null) continue;
    existentes.set(p.clave, {
      claseDeUso: ficha.producto.claseDeUso,
      nombre: ficha.producto.nombre,
      unidadBaseId: ficha.producto.unidadBaseId,
      activo: ficha.producto.activo,
    });
  }

  // ¿El stock está disponible? Una lectura de control con el id del primer producto (válido, exista o no): pide `stock.ver` y el módulo, que es lo que `controlarArticulo` exige primero.
  const primero = materiasPrimas.productos[0];
  const sonda =
    primero === undefined
      ? null
      : await consultas.controlDeStockDelProducto(contexto, {
          productoId: idDeMateriaPrima(empresa, primero.clave),
        });
  let stockDisponible = sonda?.ok === true;

  // ---- el plan ----
  type Paso = () => Promise<void>;
  const pasos: Paso[] = [];
  const hayQueControlar: MateriaPrima[] = [];

  for (const p of materiasPrimas.productos) {
    const id = idDeMateriaPrima(empresa, p.clave);
    const actual = existentes.get(p.clave);
    if (actual !== undefined) {
      if (actual.claseDeUso !== p.claseDeUso) {
        nota("producto", p.nombre, "RECHAZO", "el id ya existe con otra clase de uso (no cambia)");
        continue;
      }
      if (actual.unidadBaseId !== p.unidadBaseId) {
        nota(
          "producto",
          p.nombre,
          "DIFIERE",
          "la unidad base de hoy no es la del archivo (no cambia nunca): no se toca",
        );
        continue;
      }
      if (!actual.activo) {
        nota("producto", p.nombre, "DIFIERE", "está desactivado: no se toca");
        continue;
      }
      if (actual.nombre !== p.nombre) {
        nota("producto", p.nombre, "DIFIERE", "tiene otro nombre que el archivo: no se toca");
        hayQueControlar.push(p);
        continue;
      }
      nota("producto", p.nombre, "SIN_CAMBIOS");
      hayQueControlar.push(p);
      continue;
    }
    if (porNombre.has(claveDeNombre(p.nombre))) {
      nota("producto", p.nombre, "RECHAZO", "ya hay un producto con ese nombre y otro id");
      continue;
    }
    nota("producto", p.nombre, "CREAR");
    hayQueControlar.push(p);
    pasos.push(async () => {
      exigir(
        "producto",
        p.nombre,
        await casos.crearProductoRapido(contexto, {
          id,
          claseDeUso: p.claseDeUso,
          nombre: p.nombre,
          unidadBaseId: p.unidadBaseId,
        }),
      );
    });
  }

  // Control de stock de cada producto que quedó (o queda) en pie. Sin stock disponible, un solo aviso por producto: NO_CARGADA.
  const yaControlados = new Set<string>();
  if (stockDisponible) {
    for (const p of hayQueControlar) {
      const id = idDeMateriaPrima(empresa, p.clave);
      if (!existentes.has(p.clave)) continue;
      const control = await consultas.controlDeStockDelProducto(contexto, { productoId: id });
      if (control.ok && control.valor.controlado) yaControlados.add(p.clave);
    }
  }
  for (const p of hayQueControlar) {
    const id = idDeMateriaPrima(empresa, p.clave);
    if (!stockDisponible) {
      nota("control", p.nombre, "NO_CARGADA", MOTIVO_SIN_STOCK);
      continue;
    }
    if (yaControlados.has(p.clave)) {
      nota("control", p.nombre, "SIN_CAMBIOS");
      continue;
    }
    nota("control", p.nombre, "CREAR");
    pasos.push(async () => {
      if (!stockDisponible) {
        nota("control", p.nombre, "NO_CARGADA", MOTIVO_SIN_STOCK);
        return;
      }
      const hecho = await casos.controlarArticulo(contexto, { productoId: id });
      if (hecho.ok) return;
      if (SIN_CONTROL.has(hecho.error)) {
        // El stock se cerró entre la sonda y este paso: el producto queda creado y sin controlar; se avisa una vez y se sigue con el catálogo.
        stockDisponible = false;
        nota("control", p.nombre, "NO_CARGADA", MOTIVO_SIN_STOCK);
        return;
      }
      throw new Falla("control", p.nombre, nombreDelError(hecho.error));
    });
  }

  // ---- el resultado ----
  const informe = (): InformeDeMateriasPrimas => {
    const cuenta = { ...CUENTA_VACIA };
    for (const r of renglones) cuenta[r.accion] += 1;
    return {
      modo,
      ok: cuenta.RECHAZO === 0 && cuenta.FALLA === 0,
      renglones,
      cuenta,
      stockDisponible,
      ids,
    };
  };
  if (modo === "ver" || renglones.some((r) => r.accion === "RECHAZO")) return informe();

  // El alta de TODOS los productos va antes que el control de cualquiera: es el orden en el que cada paso fue agregado (productos primero, controles después).
  for (const paso of pasos) {
    try {
      await paso();
    } catch (falla) {
      if (!(falla instanceof Falla)) throw falla;
      nota(falla.tipo, falla.clave, "FALLA", falla.motivo);
      return informe();
    }
  }
  return informe();
}

/** Lee el estado, arma el plan y, en `aplicar` sin rechazos, lo ejecuta. Una falla al LEER (sin permiso, empresa que no opera) es un renglón `FALLA` y no se escribe nada. */
export async function cargarMateriasPrimas(
  entrada: EntradaDeCargarMateriasPrimas,
): Promise<InformeDeMateriasPrimas> {
  try {
    return await planificarYCargar(entrada);
  } catch (falla) {
    if (!(falla instanceof Falla)) throw falla;
    return {
      modo: entrada.modo,
      ok: false,
      renglones: [{ tipo: falla.tipo, clave: falla.clave, accion: "FALLA", detalle: falla.motivo }],
      cuenta: { ...CUENTA_VACIA, FALLA: 1 },
      stockDisponible: false,
      ids: mapaDeIdsDeMateriasPrimas(entrada.contexto.empresaId, entrada.materiasPrimas),
    };
  }
}
