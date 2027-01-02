import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import type { ClaveAccion } from "../../../capacidades/modulos/catalogo";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { admitePrecioNuevo, estaAbierta } from "../dominio/estadias";
import {
  nochesSinPrecio,
  repartirElTotal,
  sinNochesEnCero,
  sumaDeImportes,
  totalesPorNoche,
} from "../dominio/precio-pactado";
import type { Estadia } from "../persistencia/repositorio-de-estadias";
import type { TxDeReservas } from "./contrato";
import type { ErrorDeReservas } from "./errores";
import { excesoDeLaEstadiaEnTx } from "./capacidad-en-tx";
import { renglonesDeLaTarifa } from "./precio-en-tx";
import { productosPropios, sumaProductos } from "./precio-tras-la-salida";
import { productoDeLaCortesia } from "./producto-de-la-cortesia";

/**
 * Con qué se le puede poner precio a las noches de una estadía que no lo tienen, para mostrarlo ANTES de guardar. La cuenta por tarifa es la misma que después pacta (`renglonesDeLaTarifa`). No
 * escribe.
 */
type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;

export type OpcionDeTarifa = Readonly<{
  tarifaId: string;
  nombre: string;
  /** Solo las noches que la tarifa cobra (una que da cero queda sin precio, DEC-RES-090). */
  noches: readonly Readonly<{ noche: string; total: string }>[];
  total: string;
}>;
export type OpcionesDePrecio = Readonly<{
  /** El permiso que le falta a la persona para usar las tarifas; `null` si puede (o si no falta ninguna noche). */
  faltaParaLasTarifas: "estadias.pactar_precio" | "tarifas.ver" | null;
  /** Vacío si le falta un permiso o si ninguna tarifa activa de la sucursal cotiza esta estadía. */
  tarifas: readonly OpcionDeTarifa[];
  /** Si hay de dónde tomar el concepto de un precio escrito a mano. */
  hayConcepto: boolean;
  /** Finalizada que nunca tuvo precio: después de la salida no se cobra y no se ofrece nada. */
  sinProductoPropio?: boolean;
  /** Ninguna tarifa cotiza porque son más adultos que los que admite el tipo: la cantidad para la que no hay precio. */
  sinPrecioParaAdultos?: number;
}>;

/** Las tarifas activas de la sucursal cotizadas sobre las noches `libres`; la que no tiene valor o no es para ese tipo de habitación no se ofrece. */
async function tarifasQueSirven(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  reglas: ReglasDeEmpresa,
  estadia: Estadia,
  libres: ReadonlySet<string>,
  propios: ReadonlySet<string> | null,
  motivosSinValor: Set<string>,
): Promise<R<readonly OpcionDeTarifa[]>> {
  const tarifas = await tx.tarifas.listarTarifas(contexto.empresaId, [estadia.sucursalId]);
  const salida: OpcionDeTarifa[] = [];
  const activas = tarifas
    .filter((t) => t.estado === "ACTIVA")
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  for (const tarifa of activas) {
    const hecho = await renglonesDeLaTarifa(
      tx,
      contexto,
      reglas,
      estadia,
      tarifa.id,
      libres,
      motivosSinValor,
    );
    if (!hecho.ok) {
      if (hecho.error === "SIN_VALOR" || hecho.error === "TIPO_NO_ENCONTRADO") continue;
      return hecho;
    }
    const renglones = sinNochesEnCero(hecho.valor);
    // Finalizada, no se ofrece lo que el servidor no dejaría guardar (DEC-RES-123).
    if (renglones.length === 0 || sumaProductos(propios, renglones)) continue;
    salida.push({
      tarifaId: tarifa.id,
      nombre: tarifa.nombre,
      noches: totalesPorNoche(renglones),
      total: sumaDeImportes(renglones.map((r) => r.importe)),
    });
  }
  return ok(salida);
}

/** La estadía llega ya comprobada (empresa, sucursal y permiso de verla). */
export async function opcionesDePrecioEnTx(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  reglas: ReglasDeEmpresa,
  estadia: Estadia,
): Promise<R<OpcionesDePrecio>> {
  const vigentes = await tx.renglonesPactados.vigentes(contexto.empresaId, estadia.id);
  const libres = new Set<string>(
    nochesSinPrecio(
      estadia.entrada as FechaCivil,
      estadia.salida as FechaCivil,
      vigentes.map((r) => r.noche),
    ),
  );
  if (libres.size === 0 || !admitePrecioNuevo(estadia.estado)) {
    return ok({ faltaParaLasTarifas: null, tarifas: [], hayConcepto: false });
  }
  const puede = async (accion: ClaveAccion) =>
    (await exigirAccion(reglas, accion, () => tx.autorizacion.delActor(contexto))).ok;
  const propios = await productosPropios(tx, contexto, estadia);
  if (propios?.size === 0) {
    return ok({
      faltaParaLasTarifas: null,
      tarifas: [],
      hayConcepto: false,
      sinProductoPropio: true,
    });
  }
  // Después de la salida, sin «ajustar el precio pactado» no se ofrece ninguna forma: la ficha dice que hay que pedirlo (DEC-RES-124).
  if (!estaAbierta(estadia.estado) && !(await puede("estadias.ajustar_precio"))) {
    return ok({ faltaParaLasTarifas: "estadias.pactar_precio", tarifas: [], hayConcepto: true });
  }
  const falta = !(await puede("estadias.pactar_precio"))
    ? "estadias.pactar_precio"
    : !(await puede("tarifas.ver"))
      ? "tarifas.ver"
      : null;
  const motivos = new Set<string>();
  const tarifas =
    falta === null
      ? await tarifasQueSirven(tx, contexto, reglas, estadia, libres, propios, motivos)
      : ok([]);
  if (!tarifas.ok) return tarifas;
  const porLaCantidad =
    tarifas.valor.length === 0 &&
    motivos.has("SIN_VALOR_PARA_LA_OCUPACION") &&
    (await excesoDeLaEstadiaEnTx(tx, contexto.empresaId, { ...estadia, menores: 0 })) !== null;
  const concepto = await productoDeLaCortesia(tx, contexto, estadia, vigentes);
  return ok({
    faltaParaLasTarifas: falta,
    tarifas: tarifas.valor,
    hayConcepto: concepto !== null,
    ...(porLaCantidad ? { sinPrecioParaAdultos: estadia.adultos } : {}),
  });
}

export type RepartoAMano = Readonly<{
  noches: readonly Readonly<{ noche: string; total: string }>[];
  total: string;
}>;

/**
 * Cómo quedaría repartido un total escrito a mano entre las noches sin precio (la misma cuenta que después pacta: partes iguales y el resto de centavos en la última, D-30). No escribe. Un total
 * que deja alguna noche en cero es `CORTESIA_SIN_MOTIVO`: eso se hace con «Dar una noche de cortesía». La estadía llega ya comprobada.
 */
export async function repartoAManoEnTx(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  estadia: Estadia,
  total: string,
): Promise<R<RepartoAMano>> {
  if (!admitePrecioNuevo(estadia.estado)) return err("ESTADIA_CERRADA");
  const vigentes = await tx.renglonesPactados.vigentes(contexto.empresaId, estadia.id);
  const libres = nochesSinPrecio(
    estadia.entrada as FechaCivil,
    estadia.salida as FechaCivil,
    vigentes.map((r) => r.noche),
  );
  if (libres.length === 0) return err("SIN_NOCHES_SIN_PRECIO");
  const reparto = repartirElTotal(total, libres, null);
  if (!reparto.ok) return reparto;
  return ok({
    noches: reparto.valor.map((n) => ({ noche: n.noche, total: n.importe })),
    total: sumaDeImportes(reparto.valor.map((n) => n.importe)),
  });
}
