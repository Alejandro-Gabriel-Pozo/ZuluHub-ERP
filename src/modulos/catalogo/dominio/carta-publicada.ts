import { estadoEfectivo, puedeOperar } from "../../../contexto/estados";
import type { EstadoDeEmpresa, EstadoDeTenant } from "../../../contexto/estados";
import type { EmpresaId, SucursalId, TenantId } from "../../../primitivas/identificadores/marca";
import type {
  GrupoConRecargos,
  OpcionConRecargo,
} from "../../../capacidades/experiencia/vidriera/precios";
import type {
  FamiliaPublicada,
  ProductoPublicado,
  SeccionPublicada,
  VidrieraPublicada,
} from "../../../puertos/vidriera-publica";
import type { AlcanceDelHost } from "../../../capacidades/experiencia/puerta";
import {
  armarDestino,
  armarDestinoDeImagenDelPortal,
  armarDestinoDeLogo,
  type PartesDeDireccion,
} from "../../../capacidades/activos/direccion-externa";
import { ANCHO_DE_LA_FOTO_DE_TARJETA } from "../../../capacidades/activos/proveedores-de-imagen";
import type { CaraDeVidriera } from "../../../capacidades/experiencia/vidriera/caras";
import type { ModeloDeVidriera } from "../../../capacidades/experiencia/vidriera/modelos";
import {
  fueraDeLaCartaPor,
  type Disponibilidad,
  type EstadoDeCarta,
  type RedesDeCarta,
} from "./carta-publica";
import { claveDeNombre } from "../../../primitivas/texto/nombre-de-producto";
import type { FormaDeLaFamiliaEnLaCarta } from "../../../capacidades/experiencia/vidriera/formas-de-familia";
import {
  listaDePreciosDelProducto,
  type ListaDePrecios,
} from "../../../capacidades/experiencia/vidriera/precios";
import { ordenarPorMayorPrecio } from "../../../capacidades/experiencia/vidriera/orden-de-miembros-por-precio";
import { formaDeFamilia } from "./forma-de-familia";
import { filaConPrecio } from "./fila-con-precio";
import { seccionDeLaFamilia } from "./renglones-de-seccion";

/**
 * De lo que lee la puerta pública a lo que el comensal ve (carta real §4.3 y §4.4): una función PURA, sin base ni reloj. El lector (persistencia) solo trae filas y
 * `precio_vigente` de la base; TODA la decisión de qué sale y a qué precio vive acá, una sola vez, para que una prueba pura la ejerza con valores exactos.
 */

/** Lo que devolvió `precio_vigente` para un alcance: el precio (texto decimal, `null` si es «precio abierto» o «vuelve al de la empresa») y de quién es. */
export type PrecioLeido = Readonly<{ precio: string | null; sucursalId: string | null }>;

export type OpcionLeida = Readonly<{
  nombre: string;
  /** El recargo de la EMPRESA de la última versión de la opción (texto decimal). */
  recargoDeLaVersion: string;
  /** La descripción breve de la opción (de su ficha, 0126), o `null` si no tiene ficha o la ficha está desactivada. Ausente en lecturas viejas: se trata igual que `null`. */
  descripcion?: string | null;
  /**
   * `precio_vigente` de ESTA opción en la sucursal de la carta: en una opción de un grupo de tamaño es el precio final del tamaño; en un adicional, el recargo propio de
   * la sucursal (si lo hay). `null` si no hay ninguna fila.
   */
  precio: PrecioLeido | null;
}>;

export type GrupoLeido = Readonly<{
  titulo: string;
  clase: "VARIANTE" | "INCLUIDA" | "ADICIONAL";
  esObligatorio: boolean;
  /** 0127: el comerciante puso el grupo en la guía de la carta (ausente = no). */
  apareceEnLaGuia?: boolean;
  /** Las opciones ACTIVAS, en el orden del comerciante. */
  opciones: readonly OpcionLeida[];
}>;

export type ProductoLeido = Readonly<{
  id: string;
  nombre: string;
  descripcion: string | null;
  seccionId: string;
  activo: boolean;
  /** `precio_vigente` del producto (sin opción) en la sucursal de la carta; `null` si no se leyó o no hay fila. */
  precioBase: PrecioLeido | null;
  /** Los grupos ACTIVOS que SE MUESTRAN en la carta, en su orden. */
  grupos: readonly GrupoLeido[];
  /** La foto de la carta en línea (DEC-CAT-044), por sus partes (`null` si no tiene), y si se muestra (aparte del «Ocultar» del producto). */
  foto: PartesDeDireccion | null;
  fotoVisible: boolean;
}>;

/**
 * Una familia de la carta con TODOS sus miembros vigentes (también los ocultos o sin precio: la regla «misma sección» es la del orden y mira a todos), cada uno con la sección de su producto y, si lo tiene,
 * su nombre dentro de la familia. En el orden de la familia.
 */
export type FamiliaLeida = Readonly<{
  id: string;
  nombre: string;
  activa: boolean;
  agruparEnCarta: boolean;
  /** La forma que eligió la persona para la carta (0163); `null` o ausente = la regla automática. */
  formaEnLaCarta?: FormaDeLaFamiliaEnLaCarta | null;
  /** «Mayor precio primero» (0169): sus productos salen de mayor a menor precio; ausente o `false` = el orden de la familia. */
  mayorPrecioPrimero?: boolean;
  miembros: readonly Readonly<{
    productoId: string;
    seccionId: string | null;
    nombreEnLaFamilia: string | null;
  }>[];
}>;

export type SeccionLeida = Readonly<{ id: string; nombre: string; activa: boolean }>;

export type CartaLeida = Readonly<{
  carta: Readonly<{
    id: string;
    codigo: string;
    nombre: string;
    rubro: string | null;
    lugar: string | null;
    mensajeDePortada: string | null;
    estado: EstadoDeCarta;
    sucursalId: SucursalId;
    /** Lo que eligió la carta (0077), tal cual está guardado. Vacío = usa lo de la empresa. */
    modelo: ModeloDeVidriera;
    cara: CaraDeVidriera | null;
    colorPropio: string | null;
    logo: PartesDeDireccion | null;
    /** La portada del Libro (0124) y las redes (0125), tal cual están guardadas. */
    portada: PartesDeDireccion | null;
    redes: RedesDeCarta;
  }>;
  /** El color de la empresa para sus cartas (`identidad_de_carta_empresa.color_principal`); `null` si no cargó ninguno (rige el color de la marca). */
  colorDeLaEmpresa: string | null;
  /** Las cuentas del proveedor que la empresa de la carta tiene declaradas y ACTIVAS (0102): de otra, un logo no se muestra ni se trae. */
  cuentasDeImagen: readonly string[];
  sucursalActiva: boolean;
  /** La empresa dueña de la carta y su tenant: con ellos la puerta pública lee el plan (T6), siempre acotado por el código de la carta. */
  empresaId: EmpresaId;
  tenantId: TenantId;
  /** La marca del tenant de la empresa (`tenant.marca_id`). */
  marcaId: string;
  estadoDeLaEmpresa: EstadoDeEmpresa;
  estadoDelTenant: EstadoDeTenant;
  /** En el orden de la carta (`orden`, `id`). */
  secciones: readonly SeccionLeida[];
  /** En el orden alfabético de la carta (`nombre_clave`, `id`). */
  productos: readonly ProductoLeido[];
  /** Las filas de «Ocultar» de la empresa y de la sucursal de la carta, de todos los productos. */
  disponibilidad: readonly Pick<
    Disponibilidad,
    "productoId" | "sucursalId" | "oculto" | "fueraDeCarta"
  >[];
  /** Las familias activas que agrupan en la carta (FAM-2), por nombre. Ausente = ninguna. */
  familias?: readonly FamiliaLeida[];
}>;

const CERO = "0";

const opcionConRecargo = (
  nombre: string,
  recargo: string,
  descripcion: string | null = null,
): OpcionConRecargo => ({
  nombre,
  recargo,
  // Solo viaja cuando hay: las lecturas sin ficha salen exactamente como antes.
  ...(descripcion === null ? {} : { descripcion }),
});

/**
 * El recargo de una opción que NO es de tamaño: el propio de la sucursal si lo hay (fila de la sucursal con precio), si no el de la empresa de la última versión.
 * Es la MISMA regla que usa la cotización de la caja (`armarInstantanea`).
 */
function recargoDe(opcion: OpcionLeida): string {
  const propia = opcion.precio;
  return filaConPrecio(propia) && propia.sucursalId !== null
    ? propia.precio
    : opcion.recargoDeLaVersion;
}

function gruposConRecargos(
  grupos: readonly GrupoLeido[],
  incluir: (g: GrupoLeido) => boolean,
): readonly GrupoConRecargos[] {
  return grupos
    .filter((g) => g.opciones.length > 0 && incluir(g))
    .map((g) => ({
      titulo: g.titulo,
      ...(g.apareceEnLaGuia === true ? { enGuia: true } : {}),
      opciones: g.opciones.map((o) =>
        opcionConRecargo(
          o.nombre,
          g.clase === "INCLUIDA" ? CERO : recargoDe(o),
          o.descripcion ?? null,
        ),
      ),
    }));
}

/**
 * Un producto de la carta, o `null` si no sale: sin precio para la carta en esa sucursal. Con tamaños (un grupo de variante), cada tamaño con precio sale con su
 * precio FINAL como recargo sobre un precio base «0» (T-5: evita restas entre precios y recargos negativos; el importe final es el mismo, exacto); si ninguno tiene
 * precio, el producto no sale. Sin tamaños, sale con su precio base. Los grupos obligatorios (la guarnición incluida y los adicionales obligatorios) y los opcionales
 * van aparte; un grupo sin opciones activas se omite.
 */
/** Una foto de una cuenta no declarada (o retirada) NO se muestra: la misma regla del logo (`armarDestino`, defensa en profundidad). */
function fotoPublicada(
  p: Omit<ProductoLeido, "seccionId">,
  cuentasDeImagen: readonly string[],
): ProductoPublicado["foto"] {
  if (p.foto === null) return null;
  if (!armarDestino(p.foto, ANCHO_DE_LA_FOTO_DE_TARJETA, cuentasDeImagen).ok) return null;
  return { partes: p.foto, alt: null, visible: p.fotoVisible };
}

function productoPublicado(
  p: Omit<ProductoLeido, "seccionId">,
  cuentas: readonly string[],
): ProductoPublicado | null {
  const variante = p.grupos.find((g) => g.clase === "VARIANTE");
  let precioBase: string;
  let tamanos: readonly OpcionConRecargo[] = [];
  if (variante === undefined) {
    if (!filaConPrecio(p.precioBase)) return null;
    precioBase = p.precioBase.precio;
  } else {
    tamanos = variante.opciones.flatMap((o) =>
      filaConPrecio(o.precio) ? [opcionConRecargo(o.nombre, o.precio.precio)] : [],
    );
    if (tamanos.length === 0) return null;
    precioBase = CERO;
  }
  return {
    id: p.id,
    nombre: p.nombre,
    descripcion: p.descripcion,
    agotado: false,
    foto: fotoPublicada(p, cuentas),
    precioBase,
    tamanos,
    obligatorios: gruposConRecargos(p.grupos, (g) => g.clase !== "VARIANTE" && g.esObligatorio),
    adicionales: gruposConRecargos(p.grupos, (g) => g.clase !== "VARIANTE" && !g.esObligatorio),
  };
}

/**
 * El precio de lista de UN producto en la carta de una sucursal, con la MISMA regla que la carta pública (DEC-CAT-036: base o tamaños, más el menor recargo obligatorio): lo usa la lista de
 * platos de «Carta en línea» (DEC-CAT-048), también para los ocultos. `null` si no tiene precio para la carta (o un dato malo no deja calcularlo): la pantalla dice «Sin precio».
 */
export function listaDePreciosParaLaCarta(
  p: Omit<ProductoLeido, "seccionId">,
): ListaDePrecios | null {
  const publicado = productoPublicado(p, []);
  if (publicado === null) return null;
  const lista = listaDePreciosDelProducto(publicado);
  return lista.ok ? lista.valor : null;
}

/**
 * Las familias que se dibujan agrupadas en una sección: la regla de «es un renglón y de qué sección» es la ÚNICA del orden (`seccionDeLaFamilia`, mirando a todos los miembros vigentes) y la de CÓMO se dibuja es
 * la ÚNICA de la ficha (`formaDeFamilia`, con la forma que eligió la persona o la automática), sobre los miembros PUBLICADOS en la sección (uno oculto, desactivado o sin precio no entra). Una familia que
 * queda suelta (menos de dos, precios distintos sin forma elegida…) no figura: sus productos salen sueltos, como siempre. Por nombre de la familia, sin mayúsculas, y por id si empatan.
 */
function familiasDeLaSeccion(
  leida: CartaLeida,
  seccionId: string,
  publicados: ReadonlyMap<string, ProductoPublicado>,
): readonly FamiliaPublicada[] {
  return (leida.familias ?? [])
    .filter(
      (f) =>
        seccionDeLaFamilia({
          id: f.id,
          nombre: f.nombre,
          activa: f.activa,
          agruparEnCarta: f.agruparEnCarta,
          miembros: f.miembros.map((m) => ({ productoId: m.productoId, seccionId: m.seccionId })),
        }) === seccionId,
    )
    .flatMap((f): FamiliaPublicada[] => {
      const enElOrdenDeLaFamilia = f.miembros.flatMap((m) => {
        const producto = publicados.get(m.productoId);
        if (producto === undefined) return [];
        const lista = listaDePreciosDelProducto(producto);
        return lista.ok ? [{ m, lista: lista.valor }] : [];
      });
      // «Mayor precio primero» (0169): la regla única de `ordenarPorMayorPrecio` (la misma del POS); con medidas vale la más cara. Apagado, el orden de alta en la familia.
      const miembros =
        f.mayorPrecioPrimero === true
          ? ordenarPorMayorPrecio(enElOrdenDeLaFamilia, ({ lista }) =>
              lista.tamanos.length === 0
                ? [lista.precioDeLista.monto]
                : lista.tamanos.map((t) => t.precio.monto),
            )
          : enElOrdenDeLaFamilia;
      const forma = formaDeFamilia({
        familiaActiva: f.activa,
        agruparEnCarta: f.agruparEnCarta,
        formaElegida: f.formaEnLaCarta ?? null,
        miembros: miembros.map(({ m, lista }) => ({
          productoId: m.productoId,
          seccionId,
          activo: true,
          oculto: false,
          // El orden de la medida es su lugar en el producto; el precio, el final de esa medida (base + recargo), como texto exacto.
          medidas: lista.tamanos.map((t, orden) => ({
            nombre: t.nombre,
            orden,
            precio: t.precio.monto,
          })),
          precio: lista.tamanos.length === 0 ? lista.precioDeLista.monto : null,
        })),
      });
      if (forma.forma === "SUELTOS") return [];
      return [
        {
          id: f.id,
          nombre: f.nombre,
          productos: miembros.map(({ m }) => ({
            productoId: m.productoId,
            nombreEnLaFamilia: m.nombreEnLaFamilia,
          })),
          forma:
            forma.forma === "LINEA"
              ? { tipo: "LINEA", aparte: forma.aparte ?? [] }
              : forma.forma === "TABLA"
                ? { tipo: "TABLA", medidas: forma.medidas }
                : forma.forma === "LISTA"
                  ? { tipo: "LISTA" }
                  : { tipo: "EN_FILA" },
        },
      ];
    })
    .sort((a, b) => {
      const claveA = `${claveDeNombre(a.nombre)}\u0000${a.id}`;
      const claveB = `${claveDeNombre(b.nombre)}\u0000${b.id}`;
      return claveA < claveB ? -1 : 1;
    });
}

/**
 * Lista de permitidos (todo nace cerrado): un host de MARCA sirve la carta de cualquiera de sus empresas; uno de EMPRESA, solo la de esa empresa; un dueño que no es
 * ninguno de los dos (un llamador sin tipos) no sirve nada. Previene H-DOM-1: un host dedicado a la empresa A servía la carta de la B de la misma marca.
 */
function elDuenioDelHostLaSirve(duenio: AlcanceDelHost["duenio"], empresa: EmpresaId): boolean {
  if (duenio.tipo === "MARCA") return true;
  return duenio.tipo === "EMPRESA" && duenio.empresaId === empresa;
}

/**
 * La carta que ve el comensal, o `null` si no se sirve (la misma respuesta para todos los motivos: no hay oráculo). No se sirve si: la carta no está en línea; su
 * sucursal está cerrada; la marca del tenant no es la del host; el host es de una empresa y la carta es de otra; la empresa no opera. Sale cada producto activo, con sección activa, que NO está oculto en esa sucursal
 * (la regla única `ocultoPor`) y con precio para la carta; una sección sin productos no sale. El orden de secciones y productos es el de la entrada.
 */
export function armarVidrieraPublicada(
  leida: CartaLeida,
  host: AlcanceDelHost,
): VidrieraPublicada | null {
  if (leida.carta.estado !== "EN_LINEA" || !leida.sucursalActiva) return null;
  if (leida.marcaId !== host.marcaId) return null;
  if (!elDuenioDelHostLaSirve(host.duenio, leida.empresaId)) return null;
  if (!puedeOperar(estadoEfectivo(leida.estadoDelTenant, leida.estadoDeLaEmpresa))) return null;

  const secciones = leida.secciones
    .filter((s) => s.activa)
    .flatMap((seccion): SeccionPublicada[] => {
      const productos = leida.productos.flatMap((p): ProductoPublicado[] => {
        if (!p.activo || p.seccionId !== seccion.id) return [];
        const filas = leida.disponibilidad.filter((d) => d.productoId === p.id);
        if (fueraDeLaCartaPor(filas, leida.carta.sucursalId) !== null) return [];
        const publicado = productoPublicado(p, leida.cuentasDeImagen);
        return publicado === null ? [] : [publicado];
      });
      if (productos.length === 0) return [];
      const familias = familiasDeLaSeccion(
        leida,
        seccion.id,
        new Map(productos.map((p) => [p.id, p] as const)),
      );
      // Sin familias agrupadas la sección sale exactamente como antes (sin la clave): nada cambia para una carta que no las usa.
      return [
        {
          id: seccion.id,
          nombre: seccion.nombre,
          productos,
          ...(familias.length === 0 ? {} : { familias }),
        },
      ];
    });
  return {
    id: leida.carta.id,
    codigo: leida.carta.codigo,
    nombre: leida.carta.nombre,
    rubro: leida.carta.rubro,
    lugar: leida.carta.lugar,
    mensajeDePortada: leida.carta.mensajeDePortada,
    // Lo ELEGIDO, sin ajustar. Punto de enganche de los tokens ya resueltos (color ajustado por contraste 7:1, texto blanco o negro, tema por cara): los calcula la
    // primitiva pura de la sesión C5 al armar la vista; no se duplica acá ni se guarda.
    identidad: {
      modelo: leida.carta.modelo,
      cara: leida.carta.cara,
      colorPropio: leida.carta.colorPropio,
      colorDeLaEmpresa: leida.colorDeLaEmpresa,
      // Un logo de una cuenta que la empresa no declaró (o retiró) NO se muestra: es «sin logo» (la inicial del nombre), con la misma regla que decide si se trae (`armarDestinoDeLogo`).
      logo:
        leida.carta.logo !== null && armarDestinoDeLogo(leida.carta.logo, leida.cuentasDeImagen).ok
          ? leida.carta.logo
          : null,
      // La portada, con la misma regla: de una cuenta que la empresa no declaró (o retiró) NO se muestra (con la misma regla que decide si se trae: `armarDestinoDeImagenDelPortal`).
      portada:
        leida.carta.portada !== null &&
        armarDestinoDeImagenDelPortal(leida.carta.portada, leida.cuentasDeImagen).ok
          ? leida.carta.portada
          : null,
    },
    redes: leida.carta.redes,
    perillasDeModelo: [],
    cuentasDeImagen: leida.cuentasDeImagen,
    letraBase: "NORMAL",
    secciones,
  };
}
