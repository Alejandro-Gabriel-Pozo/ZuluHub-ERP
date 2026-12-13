import type { ContextoOperativo } from "../src/contexto/contexto";
import type {
  CasosDeUsoDeCatalogo,
  ConsultasDeCatalogo,
  GrupoPedido,
} from "../src/modulos/catalogo/publico";
import type { CasosDeUsoDeVidriera } from "../src/modulos/vidriera/publico";
import { precioDeVentaDesdeTexto } from "../src/primitivas/dinero/precio-de-venta";
import { precioUnitarioATexto } from "../src/primitivas/dinero/precio-unitario";
import { claveDeNombre } from "../src/primitivas/texto/nombre-de-producto";
import {
  idDeCarta,
  mapaDeIds,
  ORDEN_DE_LA_CARGA,
  precioDeUnTamano,
  type CartaLeida,
  type GrupoDeCarta,
  type MapaDeIds,
  type ProductoDeCarta,
} from "./carta-de-cliente";

/**
 * Carga de la carta de un cliente (workflow `cargar-carta-de-cliente.yml`): el planificador y el ejecutor, sobre los casos de uso y las consultas que YA existen del catálogo (sin SQL propio:
 * permisos, validación, idempotencia, versiones y auditoría son los de siempre). Recibe la carta ya revisada (`leerCarta`) y un contexto operativo firmado de una persona con permiso.
 *
 * Reglas:
 *  - La carga SOLO AGREGA. Lo que ya existe y es igual, se saltea («sin cambios»); lo que existe con el mismo id pero distinto (alguien lo cambió después: un precio, un nombre) se INFORMA como
 *    «difiere» y no se toca; lo que chocaría (mismo nombre con otro id, clase distinta con el mismo id, sección desactivada) es un RECHAZO y no se escribe NADA.
 *  - `ver` arma el mismo plan y no escribe. `aplicar` escribe en este orden (`ORDEN_DE_LA_CARGA`): secciones → productos sin sección → grupos y opciones → precios → sección de cada producto al final → familias.
 *    Un producto sin sección o sin precio no sale en la carta: si la corrida se corta a mitad, nada queda visible a medias; repetirla sigue donde quedó.
 *  - Alcance de EMPRESA: precio de la empresa y disponibilidad «visible por defecto» (no se escribe nada por sucursal).
 *  - Cada paso es un caso de uso con su id estable: repetir da «ya existía»; dos corridas a la vez se serializan en la base y la segunda ve lo hecho por la primera.
 */

export type CasosDeLaCarga = Pick<
  CasosDeUsoDeCatalogo,
  | "crearProducto"
  | "editarProducto"
  | "editarOpciones"
  | "cambiarPrecio"
  | "crearFamilia"
  | "editarFamilia"
  | "agregarProductoAFamilia"
  | "crearFichaDeOpcion"
  | "vincularFichaDeOpcion"
  | "marcarGrupoEnLaGuia"
> &
  // Separación de la vidriera (decisión del dueño): `crearSeccionDeCarta` y `editarSeccionDeCartaDeProducto` se armaron aparte.
  Pick<CasosDeUsoDeVidriera, "crearSeccionDeCarta" | "editarSeccionDeCartaDeProducto">;
export type ConsultasDeLaCarga = Pick<
  ConsultasDeCatalogo,
  | "listarProductos"
  | "verProducto"
  | "listarSeccionesParaGestionar"
  | "listarFamilias"
  | "verFamilia"
  | "listarFichasDeOpcion"
  | "fichasDeLasOpcionesDelProducto"
  | "opcionesParaLaPantalla"
>;

export type TipoDeRenglon =
  | "seccion"
  | "producto"
  | "opciones"
  | "ficha"
  | "vinculo"
  | "guia"
  | "precio"
  | "asignar-seccion"
  | "familia"
  | "miembro";
export type AccionDeRenglon =
  "CREAR" | "SIN_CAMBIOS" | "DIFIERE" | "RECHAZO" | "NO_CARGADA" | "NO_VERIFICABLE" | "FALLA";

export type RenglonDelInforme = Readonly<{
  tipo: TipoDeRenglon;
  clave: string;
  accion: AccionDeRenglon;
  detalle?: string;
}>;

export type InformeDeLaCarga = Readonly<{
  modo: "ver" | "aplicar";
  /** `true` si no hubo rechazos ni fallas. */
  ok: boolean;
  renglones: readonly RenglonDelInforme[];
  /** Cuántos renglones hay por acción (para la línea final). */
  cuenta: Readonly<Record<AccionDeRenglon, number>>;
  /** Clave estable → id de todo lo que la carta nombra (de ESTA empresa). */
  ids: MapaDeIds;
}>;

export type EntradaDeCargarCarta = Readonly<{
  modo: "ver" | "aplicar";
  carta: CartaLeida;
  contexto: ContextoOperativo;
  casos: CasosDeLaCarga;
  consultas: ConsultasDeLaCarga;
  /** Cargar también las familias marcadas `propuesta` (el dueño no las confirmó). El workflow no lo usa. */
  incluirPropuestas?: boolean;
}>;

const CUENTA_VACIA: Record<AccionDeRenglon, number> = {
  CREAR: 0,
  SIN_CAMBIOS: 0,
  DIFIERE: 0,
  RECHAZO: 0,
  NO_CARGADA: 0,
  NO_VERIFICABLE: 0,
  FALLA: 0,
};

const PASO_DE_ORDEN = 10;
const ordenDe = (posicion: number): number => (posicion + 1) * PASO_DE_ORDEN;

class Falla extends Error {
  constructor(
    readonly tipo: TipoDeRenglon,
    readonly clave: string,
    readonly motivo: string,
  ) {
    super(motivo);
  }
}

/** Un `Resultado` esperado: si no es ok, la corrida se detiene con el nombre del error (nunca su contenido). */
function exigir<S>(
  tipo: TipoDeRenglon,
  clave: string,
  r: Readonly<{ ok: true; valor: S } | { ok: false; error: unknown }>,
): S {
  if (r.ok) return r.valor;
  const error = r.error;
  const nombre =
    typeof error === "string"
      ? error
      : typeof error === "object" && error !== null && "error" in error
        ? String(error.error)
        : typeof error === "object" && error !== null && "tipo" in error
          ? String(error.tipo)
          : "ERROR";
  throw new Falla(tipo, clave, nombre);
}

const normalizarPrecio = (texto: string): string => {
  const leido = precioDeVentaDesdeTexto(texto);
  if (!leido.ok) throw new RangeError("precio inválido");
  return precioUnitarioATexto(leido.valor);
};

/** Los grupos pedidos al caso de uso para un producto de la carta (ids estables; la variante lleva recargo 0 y su precio va por opción). */
function gruposPedidos(empresa: string, producto: ProductoDeCarta): GrupoPedido[] {
  return producto.grupos.map((g, i) => ({
    id: idDeCarta(empresa, "grupo", [producto.clave, g.clave]),
    clase: g.clase,
    esTamano: g.clase === "VARIANTE",
    nombre: g.nombre,
    esObligatorio: g.esObligatorio,
    admiteVarias: g.admiteVarias,
    seMuestraEnCarta: true,
    orden: ordenDe(i),
    activo: true,
    opciones: g.opciones.map((o, j) => ({
      id: idDeCarta(empresa, "opcion", [producto.clave, g.clave, o.clave]),
      nombre: o.nombre,
      recargo: g.clase === "VARIANTE" ? "0" : o.recargo,
      orden: ordenDe(j),
      activa: true,
    })),
  }));
}

type GrupoActual = Readonly<{
  id: string;
  clase: string;
  nombre: string;
  esObligatorio: boolean;
  admiteVarias: boolean;
  seMuestraEnCarta: boolean;
  activo: boolean;
  opciones: readonly Readonly<{ id: string; nombre: string; recargo: string; activa: boolean }>[];
}>;

/** ¿Los grupos activos de hoy son exactamente lo pedido (mismos ids, nombres, clases, banderas y recargos)? */
function mismosGrupos(actuales: readonly GrupoActual[], pedidos: readonly GrupoPedido[]): boolean {
  const vivos = actuales.filter((g) => g.activo);
  if (vivos.length !== pedidos.length) return false;
  return pedidos.every((p) => {
    const g = vivos.find((x) => x.id === p.id);
    if (g === undefined) return false;
    const opcionesVivas = g.opciones.filter((o) => o.activa);
    return (
      g.clase === p.clase &&
      g.nombre === p.nombre &&
      g.esObligatorio === (p.clase === "VARIANTE" ? true : p.esObligatorio) &&
      g.admiteVarias === (p.clase === "VARIANTE" ? false : p.admiteVarias) &&
      opcionesVivas.length === p.opciones.length &&
      p.opciones.every((o) => {
        const x = opcionesVivas.find((y) => y.id === o.id);
        return (
          x !== undefined &&
          x.nombre === o.nombre &&
          normalizarPrecio(x.recargo) === normalizarPrecio(o.recargo)
        );
      })
    );
  });
}

type Producto = CartaLeida["productos"][number];

/** Todo lo que se necesita saber de un producto que ya existe. */
type Existente = Readonly<{
  id: string;
  version: number;
  versionDeOpciones: number;
  nombre: string;
  claseDeUso: string;
  unidadBaseId: string;
  alicuota: string | null;
  descripcionEnCarta: string | null;
  faltaCompletar: boolean;
  activo: boolean;
  seccionDeCartaId: string | null;
  grupos: readonly GrupoActual[];
  precios: readonly Readonly<{ id: string; opcionId: string | null; precio: string | null }>[];
}>;

async function planificarYCargar(entrada: EntradaDeCargarCarta): Promise<InformeDeLaCarga> {
  const { carta, contexto, casos, consultas, modo } = entrada;
  const empresa = contexto.empresaId as string;
  const ids = mapaDeIds(empresa, carta);
  const renglones: RenglonDelInforme[] = [];
  const nota = (tipo: TipoDeRenglon, clave: string, accion: AccionDeRenglon, detalle?: string) => {
    renglones.push(
      detalle === undefined ? { tipo, clave, accion } : { tipo, clave, accion, detalle },
    );
  };
  const idDe = (clave: string): string => {
    const id = ids[clave];
    if (id === undefined) throw new RangeError(`clave sin id: ${clave}`);
    return id;
  };

  // ---- lectura del estado de la empresa (solo lectura) ----
  const leer = <S>(
    tipo: TipoDeRenglon,
    clave: string,
    r: Readonly<{ ok: true; valor: S } | { ok: false; error: unknown }>,
  ): S => exigir(tipo, clave, r);

  const listarTodosLosProductos = async () => {
    const todos: Array<
      Awaited<ReturnType<ConsultasDeLaCarga["listarProductos"]>> extends infer R
        ? R extends { ok: true; valor: { productos: readonly (infer P)[] } }
          ? P
          : never
        : never
    > = [];
    let despuesDe: { nombreClave: string; id: string } | undefined;
    for (let pagina = 0; pagina < 1000; pagina += 1) {
      const p = leer(
        "producto",
        "(lista)",
        await consultas.listarProductos(contexto, despuesDe === undefined ? {} : { despuesDe }),
      );
      todos.push(...p.productos);
      if (p.siguiente === null) return todos;
      despuesDe = p.siguiente;
    }
    throw new Falla("producto", "(lista)", "DEMASIADAS_PAGINAS");
  };

  const fichaDe = async (clave: string, productoId: string): Promise<Existente | null> => {
    const ficha = leer("producto", clave, await consultas.verProducto(contexto, { productoId }));
    if (ficha === null) return null;
    return {
      id: ficha.producto.id,
      version: ficha.producto.version,
      versionDeOpciones: ficha.producto.versionDeOpciones,
      nombre: ficha.producto.nombre,
      claseDeUso: ficha.producto.claseDeUso,
      unidadBaseId: ficha.producto.unidadBaseId,
      alicuota: ficha.producto.alicuota,
      descripcionEnCarta: ficha.producto.descripcionEnCarta,
      faltaCompletar: ficha.producto.faltaCompletar,
      activo: ficha.producto.activo,
      seccionDeCartaId: ficha.producto.seccionDeCartaId,
      grupos: ficha.grupos.map((g) => ({
        id: g.id,
        clase: g.clase,
        nombre: g.nombre,
        esObligatorio: g.esObligatorio,
        admiteVarias: g.admiteVarias,
        seMuestraEnCarta: g.seMuestraEnCarta,
        activo: g.activo,
        opciones: g.opciones.map((o) => ({
          id: o.id,
          nombre: o.nombre,
          recargo: o.recargo,
          activa: o.activa,
        })),
      })),
      precios: ficha.preciosVigentes
        .filter((p) => p.sucursalId === null)
        .map((p) => ({ id: p.id, opcionId: p.opcionId, precio: p.precio })),
    };
  };

  const seccionesActuales = leer(
    "seccion",
    "(lista)",
    await consultas.listarSeccionesParaGestionar(contexto),
  );
  const seccionPorId = new Map(seccionesActuales.map((s) => [s.id, s]));
  const seccionPorNombre = new Map(seccionesActuales.map((s) => [claveDeNombre(s.nombre), s]));

  const productosActuales = await listarTodosLosProductos();
  const productoPorId = new Map(productosActuales.map((p) => [p.id, p]));
  const productoPorNombre = new Map(productosActuales.map((p) => [claveDeNombre(p.nombre), p]));

  const familiasActuales = leer("familia", "(lista)", await consultas.listarFamilias(contexto));
  const familiaPorId = new Map(familiasActuales.map((f) => [f.id, f]));
  const familiaPorNombre = new Map(familiasActuales.map((f) => [claveDeNombre(f.nombre), f]));

  const existentes = new Map<string, Existente>();
  for (const p of carta.productos) {
    const id = idDe(`producto:${p.clave}`);
    if (!productoPorId.has(id)) continue;
    const ficha = await fichaDe(p.clave, id);
    if (ficha !== null) existentes.set(p.clave, ficha);
  }

  // ---- el plan: se arma siempre; `aplicar` lo ejecuta después de comprobar que no hay rechazos ----
  type Paso = () => Promise<void>;
  const pasos: Paso[] = [];
  /** Los productos que esta corrida crea (todavía no existen): sus pasos siguientes son «crear» sin mirar la base. */
  const seCrean = new Set<string>();
  /** Las secciones que esta corrida crea. */
  const seccionesNuevas = new Set<string>();

  // 1. secciones
  carta.secciones.forEach((s, i) => {
    const id = idDe(`seccion:${s.clave}`);
    const actual = seccionPorId.get(id);
    if (actual !== undefined) {
      if (!actual.activa)
        nota(
          "seccion",
          s.clave,
          "RECHAZO",
          "la sección existe pero está desactivada: reactivarla antes de cargar",
        );
      else if (actual.nombre !== s.nombre)
        nota("seccion", s.clave, "DIFIERE", "tiene otro nombre que el archivo: no se toca");
      else nota("seccion", s.clave, "SIN_CAMBIOS");
      return;
    }
    if (seccionPorNombre.has(claveDeNombre(s.nombre))) {
      nota("seccion", s.clave, "RECHAZO", "ya hay una sección con ese nombre y otro id");
      return;
    }
    nota("seccion", s.clave, "CREAR");
    seccionesNuevas.add(s.clave);
    pasos.push(async () => {
      exigir(
        "seccion",
        s.clave,
        await casos.crearSeccionDeCarta(contexto, { id, nombre: s.nombre, orden: ordenDe(i) }),
      );
    });
  });

  // 2. productos (sin sección: la sección se asigna al final)
  for (const p of carta.productos) {
    const id = idDe(`producto:${p.clave}`);
    const actual = existentes.get(p.clave);
    if (actual !== undefined) {
      if (actual.claseDeUso !== p.claseDeUso)
        nota("producto", p.clave, "RECHAZO", "el id ya existe con otra clase de uso (no cambia)");
      else if (!actual.activo) nota("producto", p.clave, "DIFIERE", "está desactivado: no se toca");
      else if (
        actual.nombre !== p.nombre ||
        actual.alicuota !== p.alicuota ||
        actual.unidadBaseId !== p.unidadBaseId ||
        (actual.descripcionEnCarta ?? null) !== p.descripcion
      )
        nota("producto", p.clave, "DIFIERE", "la ficha de hoy no es la del archivo: no se toca");
      else nota("producto", p.clave, "SIN_CAMBIOS");
      continue;
    }
    if (productoPorNombre.has(claveDeNombre(p.nombre))) {
      nota("producto", p.clave, "RECHAZO", "ya hay un producto con ese nombre y otro id");
      continue;
    }
    nota("producto", p.clave, "CREAR");
    seCrean.add(p.clave);
    pasos.push(async () => {
      exigir(
        "producto",
        p.clave,
        await casos.crearProducto(contexto, {
          id,
          claseDeUso: p.claseDeUso,
          unidadBaseId: p.unidadBaseId,
          nombre: p.nombre,
          alicuota: p.alicuota,
          ...(p.descripcion === null ? {} : { descripcionEnCarta: p.descripcion }),
        }),
      );
    });
  }

  // 3. grupos y opciones
  /** Los productos cuyos grupos de hoy no son los del archivo: no se les vincula ninguna ficha (las opciones pueden no ser las nuestras). */
  const sinGruposNuestros = new Set<string>();
  for (const p of carta.productos) {
    if (p.grupos.length === 0) continue;
    const id = idDe(`producto:${p.clave}`);
    const pedidos = gruposPedidos(empresa, p);
    const actual = existentes.get(p.clave);
    if (actual !== undefined && !seCrean.has(p.clave)) {
      if (actual.grupos.filter((g) => g.activo).length === 0) nota("opciones", p.clave, "CREAR");
      else if (mismosGrupos(actual.grupos, pedidos)) {
        nota("opciones", p.clave, "SIN_CAMBIOS");
        continue;
      } else {
        nota(
          "opciones",
          p.clave,
          "DIFIERE",
          "los grupos de hoy no son los del archivo: no se tocan",
        );
        sinGruposNuestros.add(p.clave);
        continue;
      }
    } else nota("opciones", p.clave, "CREAR");
    pasos.push(async () => {
      const hoy = await fichaDe(p.clave, id);
      if (hoy === null) throw new Falla("opciones", p.clave, "PRODUCTO_NO_ENCONTRADO");
      if (hoy.grupos.filter((g) => g.activo).length > 0 && !mismosGrupos(hoy.grupos, pedidos)) {
        throw new Falla("opciones", p.clave, "LOS_GRUPOS_CAMBIARON_MIENTRAS_TANTO");
      }
      exigir(
        "opciones",
        p.clave,
        await casos.editarOpciones(contexto, {
          productoId: id,
          versionDeOpcionesEsperada: hoy.versionDeOpciones,
          grupos: pedidos,
        }),
      );
    });
  }

  // 3b. «aparece en la guía» de las salsas y guarniciones (el grupo, nunca la variante) y fichas de las opciones (la descripción de cada opción y su vínculo con ella).
  // El estado de la marca se lee con `opcionesParaLaPantalla` (`apareceEnLaGuia` del grupo): `ver` informa por nombre de grupo cuántos platos faltan marcar (CREAR) o ya están marcados (SIN_CAMBIOS);
  // `aplicar` marca con el estado explícito (`marcarGrupoEnLaGuia` es idempotente por estado deseado: repetirlo da «ya estaba» sin escribir ni auditar). Un plato cuyos grupos no son los del archivo
  // (DIFIERE) no se marca; uno que esta corrida crea se marca al crearse.
  type CuentaDeGuia = { porMarcar: number; marcados: number; difieren: number };
  const gruposEnGuia = new Map<string, CuentaDeGuia>();
  for (const p of carta.productos) {
    const productoId = idDe(`producto:${p.clave}`);
    for (const g of p.grupos) {
      if (!g.enGuia) continue;
      const cuenta = gruposEnGuia.get(g.nombre) ?? { porMarcar: 0, marcados: 0, difieren: 0 };
      gruposEnGuia.set(g.nombre, cuenta);
      if (sinGruposNuestros.has(p.clave)) {
        cuenta.difieren += 1;
        continue;
      }
      const grupoId = idDe(`grupo:${p.clave}/${g.clave}`);
      let yaMarcado = false;
      if (existentes.has(p.clave) && !seCrean.has(p.clave)) {
        const hoy = leer(
          "guia",
          `${p.clave}/${g.clave}`,
          await consultas.opcionesParaLaPantalla(contexto, { productoId }),
        );
        yaMarcado = hoy.grupos.find((x) => x.id === grupoId)?.apareceEnLaGuia === true;
      }
      if (yaMarcado) {
        cuenta.marcados += 1;
        continue;
      }
      cuenta.porMarcar += 1;
      pasos.push(async () => {
        const hoy = await fichaDe(p.clave, productoId);
        if (hoy === null)
          throw new Falla("guia", `${p.clave}/${g.clave}`, "PRODUCTO_NO_ENCONTRADO");
        exigir(
          "guia",
          `${p.clave}/${g.clave}`,
          await casos.marcarGrupoEnLaGuia(contexto, {
            productoId,
            grupoId,
            enLaGuia: true,
            versionDeOpcionesEsperada: hoy.versionDeOpciones,
          }),
        );
      });
    }
  }
  for (const [nombre, c] of gruposEnGuia) {
    const detalle = `${String(c.porMarcar)} por marcar, ${String(c.marcados)} ya marcados, ${String(c.difieren)} con otros grupos (no se tocan)`;
    nota(
      "guia",
      nombre,
      c.porMarcar > 0 ? "CREAR" : c.difieren > 0 ? "DIFIERE" : "SIN_CAMBIOS",
      detalle,
    );
  }
  type FichaPedida = Readonly<{ id: string; grupo: string; nombre: string; descripcion: string }>;
  const clavesDeFicha = (grupo: string, opcion: string) =>
    [claveDeNombre(grupo), claveDeNombre(opcion)] as const;
  const fichasPedidas = new Map<string, FichaPedida>();
  for (const p of carta.productos) {
    for (const g of p.grupos) {
      for (const o of g.opciones) {
        if (o.descripcion === null) continue;
        const [gk, ok] = clavesDeFicha(g.nombre, o.nombre);
        const clave = `${gk}|${ok}`;
        if (!fichasPedidas.has(clave))
          fichasPedidas.set(clave, {
            id: idDe(`ficha:${gk}/${ok}`),
            grupo: g.nombre,
            nombre: o.nombre,
            descripcion: o.descripcion,
          });
      }
    }
  }
  /** Las fichas con las que NO se vincula (existen distintas, con otro id o desactivadas): lo que alguien decidió no se pisa. */
  const fichasSinVincular = new Set<string>();
  if (fichasPedidas.size > 0) {
    const fichasActuales = leer("ficha", "(lista)", await consultas.listarFichasDeOpcion(contexto));
    const fichaPorId = new Map(fichasActuales.map((f) => [f.ficha.id, f.ficha]));
    const fichaPorNombre = new Map(
      fichasActuales.map((f) => [`${f.ficha.grupoClave}|${f.ficha.nombreClave}`, f.ficha]),
    );
    for (const [clave, f] of fichasPedidas) {
      const etiqueta = `${f.grupo}/${f.nombre}`;
      const actual = fichaPorId.get(f.id);
      if (actual !== undefined) {
        if (!actual.activa) {
          nota("ficha", etiqueta, "DIFIERE", "la ficha está desactivada: no se toca ni se vincula");
          fichasSinVincular.add(clave);
        } else if (actual.descripcion !== f.descripcion)
          nota("ficha", etiqueta, "DIFIERE", "tiene otra descripción que el archivo: no se toca");
        else nota("ficha", etiqueta, "SIN_CAMBIOS");
      } else if (fichaPorNombre.has(clave)) {
        nota(
          "ficha",
          etiqueta,
          "DIFIERE",
          "ya tiene una ficha propia (otro id): no se toca ni se vincula",
        );
        fichasSinVincular.add(clave);
      } else {
        nota("ficha", etiqueta, "CREAR");
        pasos.push(async () => {
          exigir(
            "ficha",
            etiqueta,
            await casos.crearFichaDeOpcion(contexto, {
              id: f.id,
              grupo: f.grupo,
              nombre: f.nombre,
              descripcion: f.descripcion,
            }),
          );
        });
      }
    }
    for (const p of carta.productos) {
      if (sinGruposNuestros.has(p.clave)) continue;
      const productoId = idDe(`producto:${p.clave}`);
      const existe = existentes.has(p.clave) && !seCrean.has(p.clave);
      const vinculosDeHoy = existe
        ? new Map(
            leer(
              "vinculo",
              p.clave,
              await consultas.fichasDeLasOpcionesDelProducto(contexto, { productoId }),
            ).map((v) => [v.opcionId, v.fichaId] as const),
          )
        : new Map<string, string | null>();
      for (const g of p.grupos) {
        for (const o of g.opciones) {
          if (o.descripcion === null) continue;
          const [gk, ok] = clavesDeFicha(g.nombre, o.nombre);
          if (fichasSinVincular.has(`${gk}|${ok}`)) continue;
          const fichaId = idDe(`ficha:${gk}/${ok}`);
          const opcionId = idDe(`opcion:${p.clave}/${g.clave}/${o.clave}`);
          const etiqueta = `${p.clave}/${g.clave}/${o.clave}`;
          const hoyVinculada = vinculosDeHoy.get(opcionId);
          if (hoyVinculada === fichaId) {
            nota("vinculo", etiqueta, "SIN_CAMBIOS");
            continue;
          }
          if (hoyVinculada !== undefined && hoyVinculada !== null) {
            nota("vinculo", etiqueta, "DIFIERE", "ya está vinculada a otra ficha: no se cambia");
            continue;
          }
          nota("vinculo", etiqueta, "CREAR");
          pasos.push(async () => {
            const hoy = await fichaDe(p.clave, productoId);
            if (hoy === null) throw new Falla("vinculo", etiqueta, "PRODUCTO_NO_ENCONTRADO");
            exigir(
              "vinculo",
              etiqueta,
              await casos.vincularFichaDeOpcion(contexto, {
                productoId,
                opcionId,
                fichaId,
                versionDeOpcionesEsperada: hoy.versionDeOpciones,
              }),
            );
          });
        }
      }
    }
  }

  // 4. precios (de la empresa; con variante, uno por tamaño)
  type PrecioPedido = Readonly<{
    clave: string;
    precioId: string;
    opcionId: string | null;
    valor: string;
  }>;
  const preciosDe = (p: Producto): PrecioPedido[] => {
    const variante = p.grupos.find((g: GrupoDeCarta) => g.clase === "VARIANTE");
    if (variante === undefined) {
      return [
        {
          clave: `precio:${p.clave}`,
          precioId: idDe(`precio:${p.clave}`),
          opcionId: null,
          valor: normalizarPrecio(p.precio),
        },
      ];
    }
    return variante.opciones.map((o) => ({
      clave: `precio:${p.clave}/${variante.clave}/${o.clave}`,
      precioId: idDe(`precio:${p.clave}/${variante.clave}/${o.clave}`),
      opcionId: idDe(`opcion:${p.clave}/${variante.clave}/${o.clave}`),
      valor: normalizarPrecio(precioDeUnTamano(p.precio, o.recargo)),
    }));
  };
  for (const p of carta.productos) {
    const id = idDe(`producto:${p.clave}`);
    const actual = existentes.get(p.clave);
    for (const pr of preciosDe(p)) {
      if (actual !== undefined && !seCrean.has(p.clave)) {
        const vigente = actual.precios.find((x) => x.opcionId === pr.opcionId);
        if (vigente !== undefined) {
          if (
            vigente.id === pr.precioId &&
            vigente.precio !== null &&
            normalizarPrecio(vigente.precio) === pr.valor
          )
            nota("precio", pr.clave, "SIN_CAMBIOS");
          else nota("precio", pr.clave, "DIFIERE", "ya tiene otro precio vigente: no se toca");
          continue;
        }
      }
      nota("precio", pr.clave, "CREAR");
      pasos.push(async () => {
        const hoy = await fichaDe(p.clave, id);
        if (hoy === null) throw new Falla("precio", pr.clave, "PRODUCTO_NO_ENCONTRADO");
        const vigente = hoy.precios.find((x) => x.opcionId === pr.opcionId);
        if (vigente !== undefined && vigente.id !== pr.precioId) {
          throw new Falla("precio", pr.clave, "EL_PRECIO_CAMBIO_MIENTRAS_TANTO");
        }
        exigir(
          "precio",
          pr.clave,
          await casos.cambiarPrecio(contexto, {
            precioId: pr.precioId,
            productoId: id,
            opcionId: pr.opcionId,
            sucursalId: null,
            precioIdEsperado: null,
            precio: pr.valor,
          }),
        );
      });
    }
  }

  // 5. la sección de cada producto, AL FINAL (recién ahí entra a la carta)
  for (const p of carta.productos) {
    if (p.seccion === null) continue;
    const id = idDe(`producto:${p.clave}`);
    const seccionId = idDe(`seccion:${p.seccion}`);
    const actual = existentes.get(p.clave);
    if (actual !== undefined && !seCrean.has(p.clave)) {
      if (actual.seccionDeCartaId === seccionId) {
        nota("asignar-seccion", p.clave, "SIN_CAMBIOS");
        continue;
      }
      if (actual.seccionDeCartaId !== null) {
        nota("asignar-seccion", p.clave, "DIFIERE", "está en otra sección: no se mueve");
        continue;
      }
    }
    nota("asignar-seccion", p.clave, "CREAR");
    pasos.push(async () => {
      const hoy = await fichaDe(p.clave, id);
      if (hoy === null) throw new Falla("asignar-seccion", p.clave, "PRODUCTO_NO_ENCONTRADO");
      if (hoy.seccionDeCartaId === seccionId) return;
      exigir(
        "asignar-seccion",
        p.clave,
        await casos.editarSeccionDeCartaDeProducto(contexto, {
          productoId: id,
          versionEsperada: hoy.version,
          seccionDeCartaId: seccionId,
        }),
      );
    });
  }

  // 6. familias
  for (const f of carta.familias) {
    if (f.propuesta && entrada.incluirPropuestas !== true) {
      nota("familia", f.clave, "NO_CARGADA", "es una propuesta que el dueño no confirmó");
      continue;
    }
    const familiaId = idDe(`familia:${f.clave}`);
    const actual = familiaPorId.get(familiaId);
    let nueva = false;
    if (actual !== undefined) {
      if (actual.nombre !== f.nombre)
        nota("familia", f.clave, "DIFIERE", "tiene otro nombre que el archivo: no se toca");
      else nota("familia", f.clave, "SIN_CAMBIOS");
    } else if (familiaPorNombre.has(claveDeNombre(f.nombre))) {
      nota("familia", f.clave, "RECHAZO", "ya hay una familia con ese nombre y otro id");
      continue;
    } else {
      nota("familia", f.clave, "CREAR");
      nueva = true;
      pasos.push(async () => {
        exigir(
          "familia",
          f.clave,
          await casos.crearFamilia(contexto, { id: familiaId, nombre: f.nombre }),
        );
        if (f.agruparEnCarta) {
          const lista = leer("familia", f.clave, await consultas.listarFamilias(contexto));
          const hoy = lista.find((x) => x.id === familiaId);
          if (hoy === undefined) throw new Falla("familia", f.clave, "FAMILIA_NO_ENCONTRADA");
          if (!hoy.agruparEnCarta) {
            exigir(
              "familia",
              f.clave,
              await casos.editarFamilia(contexto, {
                familiaId,
                versionEsperada: hoy.version,
                agruparEnCarta: true,
              }),
            );
          }
        }
      });
    }
    // Los miembros que faltan (una familia ya existente se completa; nunca se le saca nadie).
    const miembrosDeHoy =
      actual === undefined || nueva
        ? new Set<string>()
        : new Set(
            leer(
              "familia",
              f.clave,
              await consultas.verFamilia(contexto, { familiaId }),
            ).miembros.map((m) => m.productoId),
          );
    for (const clave of f.productos) {
      const productoId = idDe(`producto:${clave}`);
      if (miembrosDeHoy.has(productoId)) {
        nota("miembro", `${f.clave}/${clave}`, "SIN_CAMBIOS");
        continue;
      }
      nota("miembro", `${f.clave}/${clave}`, "CREAR");
      pasos.push(async () => {
        const lista = leer(
          "miembro",
          `${f.clave}/${clave}`,
          await consultas.listarFamilias(contexto),
        );
        const hoy = lista.find((x) => x.id === familiaId);
        if (hoy === undefined)
          throw new Falla("miembro", `${f.clave}/${clave}`, "FAMILIA_NO_ENCONTRADA");
        exigir(
          "miembro",
          `${f.clave}/${clave}`,
          await casos.agregarProductoAFamilia(contexto, {
            familiaId,
            productoId,
            versionEsperada: hoy.version,
          }),
        );
      });
    }
  }

  // ---- el resultado ----
  const hayRechazo = renglones.some((r) => r.accion === "RECHAZO");
  const informe = (): InformeDeLaCarga => {
    const cuenta = { ...CUENTA_VACIA };
    for (const r of renglones) cuenta[r.accion] += 1;
    return { modo, ok: cuenta.RECHAZO === 0 && cuenta.FALLA === 0, renglones, cuenta, ids };
  };
  if (modo === "ver" || hayRechazo) return informe();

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

/**
 * Lee el estado, arma el plan y, en `aplicar` sin rechazos, lo ejecuta. Una falla al LEER (sin permiso, módulo apagado, empresa que no opera) es un renglón `FALLA` y no se escribe nada.
 */
export async function cargarCarta(entrada: EntradaDeCargarCarta): Promise<InformeDeLaCarga> {
  try {
    return await planificarYCargar(entrada);
  } catch (falla) {
    if (!(falla instanceof Falla)) throw falla;
    const renglones: readonly RenglonDelInforme[] = [
      { tipo: falla.tipo, clave: falla.clave, accion: "FALLA", detalle: falla.motivo },
    ];
    return {
      modo: entrada.modo,
      ok: false,
      renglones,
      cuenta: { ...CUENTA_VACIA, FALLA: 1 },
      ids: mapaDeIds(entrada.contexto.empresaId, entrada.carta),
    };
  }
}

export { ORDEN_DE_LA_CARGA };
