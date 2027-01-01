import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { fechaYHoraParaMostrar } from "../../../../../src/primitivas/tiempo/instante-para-mostrar";
import {
  formatearFecha,
  formatearImporte,
  formatearPuntoDeVenta,
} from "../../patrones/formato-fiscal";
import { rotuloDelMedio } from "../caja/modelo-de-la-caja";
import { medioDeLosCobros } from "./modelo-de-cobros";
import { nombreDe, type TipoVisible } from "../facturacion/modelo-del-detalle";
import { RUTA_DE_VENTAS_CARGADAS, rutaDelComprobanteCargado } from "./rutas-de-ventas-cargadas";

/**
 * El modelo de vista de la LISTA y del DETALLE de los comprobantes cargados (CVC-3b-2). Puro: sin React ni servidor. No decide quién puede mirar ni qué sucursal vale (lo decide el servidor): solo dice qué se dibuja.
 * Los filtros viajan en la dirección y se leen con lista de permitidos (lo que no es una de las formas declaradas se descarta); los textos salen del catálogo, ninguno armado a mano. Un tipo de comprobante que la
 * pantalla no sabe nombrar se muestra con su propio código (nunca se esconde un dato por no saber nombrarlo).
 */

/**
 * Lo que entrega la composición, con la misma forma (la UI no importa de `src/composicion`: la página pasa lo que le da el servidor y el tipo comprueba que coincide). Sin ids de persona (llegan como correo), sin la
 * clave de idempotencia ni la huella.
 */
type Referencia = Readonly<{ id: string; tipo: string; puntoNumero: number; numero: number }>;
type EstadoDelComprobante = "PENDIENTE_DE_COMPLETAR" | "REGISTRADO" | "ANULADO";
export type FilaDeLaListaParaLaPantalla = Readonly<{
  id: string;
  tipo: string;
  letra: string | null;
  tratamiento: "CON_DESGLOSE" | "SOLO_TOTAL";
  puntoNumero: number;
  numero: number;
  fecha: string;
  importe: string;
  receptorNombre: string | null;
  receptorDocumento: string | null;
  sucursalId: string;
  estado: EstadoDelComprobante;
  motivoDeAnulacion: string | null;
  reemplazadaPor: Referencia | null;
  sobreLaFactura: Referencia | null;
  sinCobroVinculado: boolean;
}>;
export type ListaParaLaPantalla = Readonly<{
  sucursal: Readonly<{ id: string; nombre: string; activa: boolean }>;
  sucursalesParaElegir: readonly Readonly<{ id: string; nombre: string; activa: boolean }>[];
  filas: readonly FilaDeLaListaParaLaPantalla[];
  siguiente: string | null;
}>;
export type DetalleParaLaPantalla = FilaDeLaListaParaLaPantalla &
  Readonly<{
    medioDePago: Readonly<{ tipo: string; nombre: string | null }> | null;
    /** Tal como se cargaron; `null` donde el comprobante no los tiene (el pendiente de completar, el tique y la factura T solo traen el total). */
    netoGravado: string | null;
    iva: string | null;
    noGravado: string | null;
    exento: string | null;
    cae: string | null;
    lineas: readonly Readonly<{
      numero: number;
      concepto: string;
      alicuota: string;
      neto: string;
      iva: string;
    }>[];
    notas: readonly Readonly<{
      id: string;
      tipo: string;
      puntoNumero: number;
      numero: number;
      fecha: string;
      importe: string;
      estado: EstadoDelComprobante;
    }>[];
    registradoPor: string | null;
    registradoEn: string;
    /** Los cobros de caja vinculados: de ellos sale el medio de pago. */
    cobrosVinculados: readonly Readonly<{
      medioTipo: string | null;
      medioNombre: string | null;
    }>[];
    reemplazaA:
      | (Referencia &
          Readonly<{
            motivo: string | null;
            corregidoPor: string | null;
            corregidoEn: string | null;
          }>)
      | null;
  }>;

type EstadoDelFiltro = "" | "CARGADO" | "ANULADO";
export type FiltrosDeLaLista = Readonly<{
  sucursal: string;
  estado: EstadoDelFiltro;
  punto: string;
  desde: string;
  hasta: string;
}>;
type Parametros = Readonly<Record<string, string | string[] | undefined>>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const primero = (v: string | string[] | undefined): string =>
  Array.isArray(v) ? (v[0] ?? "") : (v ?? "");

/** Los filtros de la dirección: solo lo permitido; lo demás es «sin filtro». El servidor valida de nuevo (calendario real, que `desde` no pase de `hasta`). */
export function leerLosFiltros(params: Parametros): FiltrosDeLaLista {
  const estado = primero(params["estado"]);
  const sucursal = primero(params["sucursal"]);
  const punto = primero(params["punto"]);
  const desde = primero(params["desde"]);
  const hasta = primero(params["hasta"]);
  return {
    sucursal: UUID.test(sucursal) ? sucursal : "",
    estado: estado === "CARGADO" || estado === "ANULADO" ? estado : "",
    punto: UUID.test(punto) ? punto : "",
    desde: FECHA.test(desde) ? desde : "",
    hasta: FECHA.test(hasta) ? hasta : "",
  };
}

/** El id del último comprobante visto (la página que sigue), o `null` en la primera. */
export function leerLaPagina(params: Parametros): string | null {
  const despues = primero(params["despues"]);
  return UUID.test(despues) ? despues : null;
}

/** La dirección de la lista con estos filtros (solo lo que se aparta del «sin filtro») y, si sigue, la página. */
export function direccionDeLaLista(filtros: FiltrosDeLaLista, despues: string | null): string {
  const pares: [string, string][] = [];
  if (filtros.sucursal !== "") pares.push(["sucursal", filtros.sucursal]);
  if (filtros.estado !== "") pares.push(["estado", filtros.estado]);
  if (filtros.punto !== "") pares.push(["punto", filtros.punto]);
  if (filtros.desde !== "") pares.push(["desde", filtros.desde]);
  if (filtros.hasta !== "") pares.push(["hasta", filtros.hasta]);
  if (despues !== null) pares.push(["despues", despues]);
  return pares.length === 0
    ? RUTA_DE_VENTAS_CARGADAS
    : `${RUTA_DE_VENTAS_CARGADAS}?${new URLSearchParams(pares).toString()}`;
}

/** Lo que se le pide al servidor: solo los filtros que hay, nunca la empresa. La sucursal elegida la completa el servidor web con la del dispositivo si la dirección no trae una. */
export function pedidoALaLista(
  filtros: FiltrosDeLaLista,
  despues: string | null,
  sucursalDelDispositivo: string | null,
): Readonly<Record<string, string>> {
  const sucursal = filtros.sucursal !== "" ? filtros.sucursal : (sucursalDelDispositivo ?? "");
  return {
    ...(sucursal === "" ? {} : { sucursalElegida: sucursal }),
    ...(filtros.estado === "" ? {} : { estado: filtros.estado }),
    ...(filtros.punto === "" ? {} : { puntoDeVentaExternoId: filtros.punto }),
    ...(filtros.desde === "" ? {} : { desde: filtros.desde }),
    ...(filtros.hasta === "" ? {} : { hasta: filtros.hasta }),
    ...(despues === null ? {} : { despuesDe: despues }),
  };
}

const NUEVE_TIPOS: ReadonlySet<string> = new Set<TipoVisible>([
  "FACTURA_A",
  "FACTURA_B",
  "FACTURA_C",
  "NOTA_DEBITO_A",
  "NOTA_DEBITO_B",
  "NOTA_DEBITO_C",
  "NOTA_CREDITO_A",
  "NOTA_CREDITO_B",
  "NOTA_CREDITO_C",
]);
const NOMBRE_DE_LOS_TRES_NUEVOS = {
  TIQUE_FACTURA_A: "ventas_cargadas.tipo.tique_factura_a",
  TIQUE: "ventas_cargadas.tipo.tique",
  FACTURA_T: "ventas_cargadas.tipo.factura_t",
} as const;

/** «00003-00000430»: el punto de venta en cinco dígitos (como Facturación) y el número en ocho. */
export const numeroImpreso = (puntoNumero: number, numero: number): string =>
  `${formatearPuntoDeVenta(puntoNumero)}-${String(numero).padStart(8, "0")}`;

/** «Factura A 00003-00000430»: el nombre que arma Facturación para los nueve tipos de siempre; el de los tres que solo conoce el importador sale del catálogo (DEC-CVC-039). */
export function nombreDelComprobante(tipo: string, puntoNumero: number, numero: number): string {
  return nombreConNumeroImpreso(tipo, numeroImpreso(puntoNumero, numero));
}

/** Lo mismo cuando el número ya viene impreso del servidor. */
export function nombreConNumeroImpreso(tipo: string, impreso: string): string {
  if (NUEVE_TIPOS.has(tipo)) return nombreDe({}, tipo as TipoVisible, impreso);
  if (Object.hasOwn(NOMBRE_DE_LOS_TRES_NUEVOS, tipo)) {
    return `${texto({}, NOMBRE_DE_LOS_TRES_NUEVOS[tipo as keyof typeof NOMBRE_DE_LOS_TRES_NUEVOS])} ${impreso}`;
  }
  return `${tipo} ${impreso}`;
}

export type TarjetaDeComprobante = Readonly<{
  id: string;
  href: string;
  titulo: string;
  importe: string;
  /** «fecha · cliente · sucursal». */
  linea: string;
  /** «Cargado» o «Anulado» (un comprobante pendiente de completar no tiene texto aprobado todavía: no lleva marca). */
  estado: string | null;
  anulada: boolean;
  /** «Reemplazada por la {número}» o el motivo de la anulación. */
  anulacion: string | null;
  /** «Sobre la factura {número}» en una nota. */
  sobre: string | null;
  /** «Sin cobro vinculado» en una factura registrada sin ningún cobro. */
  sinCobro: string | null;
}>;

/** El cliente como se lee: su nombre, si no su documento, si no «Consumidor final». */
const clienteDeLaFila = (
  f: Pick<FilaDeLaListaParaLaPantalla, "receptorNombre" | "receptorDocumento">,
): string =>
  f.receptorNombre ?? f.receptorDocumento ?? texto({}, "fiscal.pantalla.consumidor_final");

const estadoDeLaTarjeta = (estado: FilaDeLaListaParaLaPantalla["estado"]): string | null =>
  estado === "ANULADO"
    ? texto({}, "caja.estado.anulado")
    : estado === "REGISTRADO"
      ? texto({}, "ventas_cargadas.estado.cargado")
      : null;

const referenciaImpresa = (r: Readonly<{ puntoNumero: number; numero: number }>): string =>
  numeroImpreso(r.puntoNumero, r.numero);

function anulacionDe(f: FilaDeLaListaParaLaPantalla): string | null {
  if (f.estado !== "ANULADO") return null;
  if (f.reemplazadaPor !== null) {
    return texto({}, "ventas_cargadas.lista.reemplazada_por", {
      numero: referenciaImpresa(f.reemplazadaPor),
    });
  }
  return f.motivoDeAnulacion;
}

/** Las tarjetas de la lista, en el orden que trae el servidor (el más nuevo primero). */
export function armarLasTarjetas(lista: ListaParaLaPantalla): readonly TarjetaDeComprobante[] {
  const sucursales = new Map(lista.sucursalesParaElegir.map((s) => [s.id, s.nombre]));
  return lista.filas.map((f) => ({
    id: f.id,
    href: rutaDelComprobanteCargado(f.id),
    titulo: nombreDelComprobante(f.tipo, f.puntoNumero, f.numero),
    importe: formatearImporte(f.importe),
    linea: [
      formatearFecha(f.fecha),
      clienteDeLaFila(f),
      sucursales.get(f.sucursalId) ?? lista.sucursal.nombre,
    ].join(" · "),
    estado: estadoDeLaTarjeta(f.estado),
    anulada: f.estado === "ANULADO",
    anulacion: anulacionDe(f),
    sinCobro: f.sinCobroVinculado ? texto({}, "ventas_cargadas.lista.sin_cobro_vinculado") : null,
    sobre:
      f.sobreLaFactura === null
        ? null
        : texto({}, "ventas_cargadas.lista.sobre_la_factura", {
            numero: referenciaImpresa(f.sobreLaFactura),
          }),
  }));
}

export type DetalleArmado = Readonly<{
  titulo: string;
  estado: string | null;
  anulacion: string | null;
  sobre: string | null;
  filas: readonly Readonly<{ rotulo: string; valor: string }>[];
  /** Los conceptos con su importe; `null` en un tipo sin tratamiento de libro IVA (solo el total). */
  conceptos:
    readonly Readonly<{ nombre: string; alicuota: string | null; importe: string }>[] | null;
  /** `vigente`: la nota no está anulada (una factura con notas vigentes no se anula ni se corrige). */
  notas: readonly Readonly<{
    id: string;
    href: string;
    titulo: string;
    importe: string;
    vigente: boolean;
  }>[];
  historia: readonly string[];
}>;

/** La persona de la historia: su correo; sin poder mostrarlo, la línea no inventa un nombre y no se dibuja. */
const conPersona = (correo: string | null): string | null => correo;

/** El detalle como se lee; `alicuotas` nombra cada alícuota ofrecida («21 %»). Del tique y de la factura T solo sale el total. */
export function armarElDetalle(
  d: DetalleParaLaPantalla,
  sucursal: string | null,
  alicuotas: Readonly<Record<string, string>>,
): DetalleArmado {
  const soloElTotal = d.tratamiento === "SOLO_TOTAL";
  const registradoPor = conPersona(d.registradoPor);
  const reemplazo = d.reemplazaA;
  const corregidoPor = reemplazo === null ? null : conPersona(reemplazo.corregidoPor);
  const historia: string[] = [];
  if (registradoPor !== null) {
    historia.push(
      texto({}, "ventas_cargadas.detalle.registrado_por", {
        persona: registradoPor,
        fecha: fechaYHoraParaMostrar(d.registradoEn),
      }),
    );
  }
  if (reemplazo !== null) {
    historia.push(
      texto({}, "ventas_cargadas.detalle.reemplaza_a", { numero: referenciaImpresa(reemplazo) }),
    );
    if (corregidoPor !== null && reemplazo.corregidoEn !== null && reemplazo.motivo !== null) {
      historia.push(
        texto({}, "ventas_cargadas.detalle.corregido_por", {
          persona: corregidoPor,
          fecha: fechaYHoraParaMostrar(reemplazo.corregidoEn),
          motivo: reemplazo.motivo,
        }),
      );
    }
  }
  // Con cobros vinculados el medio sale de ellos (DEC-CVC-001); sin cobros, el que se eligió a mano.
  const deLosCobros = medioDeLosCobros(d.cobrosVinculados);
  const medio =
    deLosCobros !== ""
      ? deLosCobros
      : d.medioDePago === null
        ? null
        : rotuloDelMedio(d.medioDePago.tipo, d.medioDePago.nombre);
  return {
    titulo: nombreDelComprobante(d.tipo, d.puntoNumero, d.numero),
    estado: estadoDeLaTarjeta(d.estado),
    anulacion: anulacionDe(d),
    sobre:
      d.sobreLaFactura === null
        ? null
        : texto({}, "ventas_cargadas.lista.sobre_la_factura", {
            numero: referenciaImpresa(d.sobreLaFactura),
          }),
    filas: [
      { rotulo: texto({}, "fiscal.pantalla.rotulo_fecha"), valor: formatearFecha(d.fecha) },
      { rotulo: texto({}, "fiscal.pantalla.rotulo_cliente"), valor: clienteDeLaFila(d) },
      ...(sucursal === null ? [] : [{ rotulo: texto({}, "sucursal.etiqueta"), valor: sucursal }]),
      { rotulo: texto({}, "fiscal.pantalla.rotulo_total"), valor: formatearImporte(d.importe) },
      ...(soloElTotal || d.netoGravado === null
        ? []
        : [
            {
              rotulo: texto({}, "ventas_cargadas.detalle.neto_gravado"),
              valor: formatearImporte(d.netoGravado),
            },
          ]),
      ...(soloElTotal || d.iva === null
        ? []
        : [{ rotulo: texto({}, "fiscal.pantalla.emitir_iva"), valor: formatearImporte(d.iva) }]),
      ...(soloElTotal || d.noGravado === null
        ? []
        : [
            {
              rotulo: texto({}, "fiscal.pantalla.anular_alicuota_no_gravado"),
              valor: formatearImporte(d.noGravado),
            },
          ]),
      ...(soloElTotal || d.exento === null
        ? []
        : [
            {
              rotulo: texto({}, "fiscal.pantalla.anular_alicuota_exento"),
              valor: formatearImporte(d.exento),
            },
          ]),
      ...(d.cae === null
        ? []
        : [{ rotulo: texto({}, "fiscal.pantalla.rotulo_cae"), valor: d.cae }]),
      ...(medio === null
        ? []
        : [{ rotulo: texto({}, "ventas_cargadas.detalle.medio_de_pago"), valor: medio }]),
    ],
    conceptos: soloElTotal
      ? null
      : d.lineas.map((l) => ({
          nombre: l.concepto,
          alicuota: alicuotas[l.alicuota] ?? null,
          importe: formatearImporte(l.neto),
        })),
    notas: d.notas.map((n) => ({
      id: n.id,
      href: rutaDelComprobanteCargado(n.id),
      titulo: nombreDelComprobante(n.tipo, n.puntoNumero, n.numero),
      importe: formatearImporte(n.importe),
      vigente: n.estado !== "ANULADO",
    })),
    historia,
  };
}
