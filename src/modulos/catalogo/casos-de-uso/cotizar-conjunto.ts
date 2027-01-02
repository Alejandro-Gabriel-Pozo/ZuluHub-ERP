import type { EmpresaId, SucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { ocultoPor } from "../dominio/carta-publica";
import { elegiblesDeLugar, type CandidatoDeLugar } from "../dominio/conjuntos";
import {
  comprobarQueSeVende,
  type ClasificacionDelRenglon,
  type ErrorDeCotizacion,
} from "../dominio/cotizar";
import {
  alicuotaDeLaLinea,
  resolverElecciones,
  type EleccionPedida,
  type ErrorDeEleccion,
  type ErrorDeLineaDeConjunto,
  type UnidadPedida,
} from "../dominio/eleccion-de-conjunto";
import { filaConPrecio } from "../dominio/fila-con-precio";
import { productoId as aProductoId } from "../dominio/identificadores";
import type { LecturasDeCatalogo } from "./contrato";
import { clasificacionDelRenglon, cotizarParaVender } from "./cotizar-para-vender";

export type EntradaDeCotizarConjunto = Readonly<{
  /** La empresa del contexto de quien llama: todo se lee filtrado por ella (y la RLS lo repite). */
  empresaId: EmpresaId;
  sucursalId: SucursalId;
  /** El combo. */
  productoId: string;
  elecciones: readonly EleccionPedida[];
  ahora: Date;
}>;

/** Una opción INCLUIDA sellada en una unidad: la elegida por el cliente o la predefinida por la promoción, con su versión. */
export type OpcionDeUnidad = Readonly<{
  opcionId: string;
  versionDeOpcionId: string;
  grupoId: string;
  nombreDeGrupo: string;
  nombre: string;
}>;

/** Lo que ventas sella de cada unidad del combo (`linea_cuenta_componente`): nada se vuelve a leer del catálogo vivo. */
export type UnidadCotizada = Readonly<{
  posicion: number;
  unidad: number;
  productoId: string;
  descripcion: string;
  nombreDeCocina: string | null;
  variante: Readonly<{ opcionId: string; versionDeOpcionId: string; nombre: string }> | null;
  /** El precio de lista de la unidad (sin recargos), el peso del reparto; `null` sin precio (peso 0). */
  precioId: string | null;
  precioDeLista: string;
  alicuota: string;
  /** Las predefinidas primero, después las del cliente, en el orden de la cotización. */
  opciones: readonly OpcionDeUnidad[];
  /** Las del cliente (sin las predefinidas): lo que identifica el pedido en una repetición. */
  elegidasPorElCliente: readonly string[];
}>;

/** Lo que ventas congela en la línea del combo: el precio del combo (cantidad 1), la alícuota común y las unidades. */
export type CotizacionDeConjunto = Readonly<{
  productoId: string;
  versionId: string;
  descripcion: string;
  precioId: string;
  origenDelPrecio: "SUCURSAL" | "EMPRESA";
  precioUnitario: string;
  alicuota: string;
  clasificacion: ClasificacionDelRenglon | null;
  unidades: readonly UnidadCotizada[];
}>;

export type ErrorDeCotizarConjunto =
  | ErrorDeCotizacion
  | ErrorDeEleccion
  | ErrorDeLineaDeConjunto
  | "CONJUNTO_SIN_PRECIO"
  /** Una unidad pide un recargo (`ADICIONAL`): sin recargos dentro del combo (PP-3 B, dueño 16/11/2026). Un extra va como línea aparte. */
  | Readonly<{ error: "ADICIONAL_EN_CONJUNTO_NO_ADMITIDO"; posicion: number; unidad: number }>
  /** El producto de la unidad no se puede vender ahora (inactivo, sin alícuota, oculto, opciones incompletas, otra forma de venta…): `causa` dice por qué. */
  | Readonly<{
      error: "COMPONENTE_NO_DISPONIBLE";
      posicion: number;
      unidad: number;
      causa: ErrorDeCotizacion | "NO_SE_VENDE_POR_UNIDAD";
    }>;

type R<T> = Resultado<T, ErrorDeCotizarConjunto>;

/** El candidato de un lugar a elegir, leído en la transacción: lo que `elegiblesDeLugar` necesita saber de UN producto en esta sucursal y ahora. */
export async function candidato(
  tx: LecturasDeCatalogo,
  entrada: EntradaDeCotizarConjunto,
  id: string,
): Promise<CandidatoDeLugar | null> {
  const { empresaId, sucursalId, ahora } = entrada;
  const producto = await tx.productos.obtener(empresaId, id);
  if (producto === null) return null;
  const grupos = await tx.opciones.gruposDelProducto(empresaId, producto.id);
  const variante = grupos.find((g) => g.grupo.clase === "VARIANTE" && g.grupo.activo);
  const vigente = (opcion: string | null) =>
    tx.precios.vigente(empresaId, producto.id, opcion, sucursalId, ahora);
  const medidasConPrecio = [];
  for (const o of variante?.opciones.filter((x) => x.activa) ?? []) {
    if (filaConPrecio(await vigente(o.id))) medidasConPrecio.push(o.id);
  }
  return {
    productoId: producto.id,
    esConjunto: false,
    esServicio: producto.tipo === "SERVICIO",
    activo: producto.activo,
    seVende: comprobarQueSeVende(producto).ok,
    seccionDeCartaId: producto.seccionDeCartaId,
    medidasConPrecio,
    tieneMedidas: variante !== undefined,
    conPrecioVigente: variante === undefined && filaConPrecio(await vigente(null)),
    oculto:
      ocultoPor(
        await tx.disponibilidadDeProductos.queAlcanzanAlLocal(empresaId, producto.id, sucursalId),
        sucursalId,
      ) !== null,
  };
}

/** Cotiza una unidad como el producto suelto que es (cantidad 1, con su medida fija y sus opciones): precio de lista, alícuota, nombres y versiones. */
async function cotizarUnidad(
  tx: LecturasDeCatalogo,
  entrada: EntradaDeCotizarConjunto,
  u: UnidadPedida,
): Promise<R<UnidadCotizada>> {
  const { posicion, unidad } = u;
  const noDisponible = (causa: ErrorDeCotizacion | "NO_SE_VENDE_POR_UNIDAD") =>
    err({ error: "COMPONENTE_NO_DISPONIBLE" as const, posicion, unidad, causa });
  if (u.lugar.tipo !== "FIJO") {
    const c = await candidato(tx, entrada, u.productoId);
    const elegible = elegiblesDeLugar(
      u.lugar.tipo === "ELECCION_EN_SECCION" ? u.lugar.seccionDeCartaId : null,
      u.lugar.platos,
      c === null ? [] : [c],
    ).some((e) => e.productoId === u.productoId && e.varianteOpcionId === u.varianteOpcionId);
    if (!elegible) return err({ error: "ELECCION_INVALIDA", posicion, unidad });
  }
  const cotizada = await cotizarParaVender(tx, {
    empresaId: entrada.empresaId,
    sucursalId: entrada.sucursalId,
    productoId: u.productoId,
    opcionIds: [
      ...(u.varianteOpcionId === null ? [] : [u.varianteOpcionId]),
      ...u.predefinidas,
      ...u.opcionIds,
    ],
    cantidad: "1",
    ahora: entrada.ahora,
  });
  if (!cotizada.ok) return noDisponible(cotizada.error);
  const i = cotizada.valor;
  // La medida es la que fija la promoción, la que eligió el cliente entre las que ofrece (0189) o ninguna: una medida mandada como opción no cuenta.
  if ((i.variante?.opcionId ?? null) !== u.varianteOpcionId) {
    return err({ error: "ELECCION_INVALIDA", posicion, unidad });
  }
  if (i.opciones.some((o) => o.clase !== "INCLUIDA")) {
    return err({ error: "ADICIONAL_EN_CONJUNTO_NO_ADMITIDO", posicion, unidad });
  }
  // SUPUESTO (DEC-CAT-058): la unidad descuenta stock como «1 UNIDAD» (E8 §3.5); un producto que se vende por peso o volumen no entra a un combo (no se inventa la cantidad).
  if (i.unidadDeVentaId !== "UNIDAD") return noDisponible("NO_SE_VENDE_POR_UNIDAD");
  return ok({
    posicion,
    unidad,
    productoId: i.productoId,
    descripcion: i.descripcion,
    nombreDeCocina: i.nombreDeCocina,
    variante:
      i.variante === null
        ? null
        : {
            opcionId: i.variante.opcionId,
            versionDeOpcionId: i.variante.versionDeOpcionId,
            nombre: i.variante.nombre,
          },
    precioId: i.precioBase === null ? null : i.precioId,
    precioDeLista: i.precioBase ?? "0",
    alicuota: i.alicuota,
    opciones: i.opciones.map((o) => ({
      opcionId: o.opcionId,
      versionDeOpcionId: o.versionDeOpcionId,
      grupoId: o.grupoId,
      nombreDeGrupo: o.nombreDeGrupo,
      nombre: o.nombre,
    })),
    elegidasPorElCliente: u.opcionIds,
  });
}

/**
 * `cotizarConjunto` (E8 §3.4): el puerto con que ventas fija la línea de un combo. LECTURA PURA dentro de la transacción de quien agrega la línea (no abre ninguna
 * ni tiene acción propia: ventas autoriza con `cuentas.agregar_linea`; la perilla `conjuntos` no se exige para vender, P21). Lee el combo (activo, no oculto en el
 * local), su versión vigente y su precio en la sucursal; resuelve cada elección contra el contenido, valida el elegido con `elegiblesDeLugar` y cotiza cada unidad
 * como el producto suelto que es (`cotizarParaVender`). Devuelve todo lo que la línea sella. Un combo de otra empresa es `PRODUCTO_NO_ENCONTRADO`.
 */
export async function cotizarConjunto(
  tx: LecturasDeCatalogo,
  entrada: EntradaDeCotizarConjunto,
): Promise<R<CotizacionDeConjunto>> {
  const { empresaId, sucursalId, ahora } = entrada;
  const combo = await tx.conjuntos.obtener(empresaId, entrada.productoId);
  if (combo === null) return err("PRODUCTO_NO_ENCONTRADO");
  if (!combo.activo) return err("PRODUCTO_INACTIVO");
  const sucursal = await tx.sucursales.obtener(empresaId, sucursalId);
  if (sucursal === null) return err("SUCURSAL_NO_ENCONTRADA");
  if (!sucursal.activa) return err("SUCURSAL_INACTIVA");
  const alcance = await tx.disponibilidadDeProductos.queAlcanzanAlLocal(
    empresaId,
    combo.id,
    sucursalId,
  );
  if (ocultoPor(alcance, sucursalId) !== null) return err("PRODUCTO_OCULTO");
  const precio = await tx.precios.vigente(empresaId, combo.id, null, sucursalId, ahora);
  if (!filaConPrecio(precio)) return err("CONJUNTO_SIN_PRECIO");
  const version = await tx.conjuntos.ultimaVersion(empresaId, aProductoId(combo.id));
  if (version === null) return err({ error: "CONJUNTO_SIN_CONTENIDO" });
  const pedidas = resolverElecciones(version.componentes, entrada.elecciones);
  if (!pedidas.ok) return pedidas;
  const unidades: UnidadCotizada[] = [];
  for (const u of pedidas.valor) {
    const cotizada = await cotizarUnidad(tx, entrada, u);
    if (!cotizada.ok) return cotizada;
    unidades.push(cotizada.valor);
  }
  const alicuota = alicuotaDeLaLinea(precio.precio, unidades);
  if (!alicuota.ok) return alicuota;
  const clasificacion = await clasificacionDelRenglon(tx, empresaId, combo.id);
  if (!clasificacion.ok) return clasificacion;
  return ok({
    productoId: combo.id,
    versionId: version.id,
    descripcion: combo.nombre,
    precioId: precio.id,
    origenDelPrecio: precio.sucursalId === null ? "EMPRESA" : "SUCURSAL",
    precioUnitario: precio.precio,
    alicuota: alicuota.valor,
    clasificacion: clasificacion.valor,
    unidades,
  });
}
