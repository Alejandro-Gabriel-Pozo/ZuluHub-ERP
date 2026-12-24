import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ErrorPublico, Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  crearElConceptoDeVentaCargada,
  darDeAltaElPuntoDeVentaExterno,
  desactivarElConceptoDeVentaCargada,
  leerLosConceptosDeVentaCargada,
  leerLosEmisoresParaElegir,
  leerLosPuntosDeVentaExternos,
  type ConceptoParaLaPantalla,
  type DependenciasDeVentaSinEmisionWeb,
  type PuntoParaLaPantalla,
} from "../../../src/composicion/venta-sin-emision-web";
import {
  leerLasFacturasParaUnaNota,
  leerLosDatosParaCargar,
  leerLosClientesParaCargar,
  leerLosTicketsParaIncluir,
  type FacturaParaLaPantalla,
  type DatosParaCargarParaLaPantalla,
  type DependenciasDeDatosParaCargarWeb,
} from "../../../src/composicion/datos-para-cargar-web";
import {
  anularUnComprobante,
  corregirUnComprobante,
} from "../../../src/composicion/corregir-y-anular-web";
import { cargarUnComprobante } from "../../../src/composicion/carga-manual-de-comprobantes-web";
import {
  leerElDetalleDelComprobanteCargado,
  leerLaListaDeComprobantesCargados,
  type DependenciasDeComprobantesCargadosWeb,
  type DetalleParaLaPantalla,
  type ListaParaLaPantalla,
} from "../../../src/composicion/comprobantes-cargados-web";
import { LINEAS_MAXIMAS_POR_COMPROBANTE } from "../../../src/primitivas/comprobante-fiscal/desglose";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import {
  RUTA_DE_CONCEPTOS_DE_VENTA_CARGADA,
  RUTA_DE_PUNTOS_DE_VENTA_EXTERNOS,
  RUTA_DE_VENTAS_CARGADAS,
  rutaDelComprobanteCargado,
} from "../ui/plantillas/ventas-cargadas/rutas-de-ventas-cargadas";
import { TIPOS_CON_NUMERO_INICIAL } from "../ui/plantillas/ventas-cargadas/modelo-de-ventas-cargadas";
import type {
  FacturaParaLaNota,
  ResultadoDeLaBusqueda,
} from "../ui/plantillas/ventas-cargadas/modelo-de-carga-de-comprobante";
import type {
  ResultadoDeClientes,
  ResultadoDeTickets,
} from "../ui/plantillas/ventas-cargadas/modelo-de-cliente-y-tickets";
import type { ResultadoDeAccion } from "./acciones";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { textoDe, textosDe } from "./formularios-de-caja";
import { sucursalDelPedido } from "./sucursal-elegida";
import { dependenciasDeSesion } from "./sesion";

/**
 * Las pantallas «Puntos de venta externos» y «Conceptos» de «Comprobantes de venta cargados» (CVC-3a-2): las lecturas para las páginas y el alta y desactivar para las acciones. Finas a propósito (ADR-015, punto 2):
 * la empresa y quién actúa salen de la SESIÓN, nunca del formulario ni de la dirección, y todo lo demás (los permisos `ventas_cargadas.administrar_puntos_de_venta` y `ventas_cargadas.administrar_conceptos`, el
 * alcance, la versión, la clave) lo decide el servidor dentro de su transacción en `src/composicion/venta-sin-emision-web.ts`. Leer NO escribe. El id de cada alta y el concepto y la versión de «Desactivar» los
 * liga la página con `bind`: lo único que viaja en un formulario es lo que la persona escribe.
 */

export const dependencias: DependenciasDeVentaSinEmisionWeb = {
  casosDeUso: web.casosDeUsoDeVentaSinEmision,
  consultas: web.consultasDeVentaSinEmision,
  respuesta: dependenciasDeSesion.respuesta,
};

const dependenciasDeLaLista: DependenciasDeComprobantesCargadosWeb = {
  consultas: web.consultasDeVentaSinEmision,
  consultasDeIdentidad: web.consultasDeIdentidad,
  respuesta: dependenciasDeSesion.respuesta,
};

const dependenciasDeLaCarga: DependenciasDeDatosParaCargarWeb = {
  consultas: web.consultasDeVentaSinEmision,
  respuesta: dependenciasDeSesion.respuesta,
};

/**
 * La lista de comprobantes cargados (CVC-3b-2; `ventas_cargadas.ver`). La sucursal es la que dice la dirección (el filtro «Sucursal») o, si no trae una, la elegida en el dispositivo (la cookie que valida el
 * servidor en cada pedido); en los dos casos la consulta la verifica contra el alcance y nunca asume «todas». `pedido` ya viene armado por el modelo: solo trae filtros permitidos, nunca la empresa.
 */
export async function cargarLaListaDeComprobantes(
  contexto: ContextoOperativo,
  armar: (sucursalDelDispositivo: string | null) => Readonly<Record<string, string>>,
): Promise<Respuesta<ListaParaLaPantalla>> {
  const sucursales = await sucursalDelPedido(contexto);
  const elegida = sucursales.ok ? sucursales.dato.elegida : null;
  return leerLaListaDeComprobantesCargados(dependenciasDeLaLista, contexto, armar(elegida));
}

/** El detalle de un comprobante cargado (`ventas_cargadas.ver`): uno que no existe, de otra empresa o de una sucursal fuera del alcance es el mismo error (el genérico). */
export function cargarElDetalleDelComprobante(
  contexto: ContextoOperativo,
  comprobanteId: string,
): Promise<Respuesta<DetalleParaLaPantalla>> {
  return leerElDetalleDelComprobanteCargado(dependenciasDeLaLista, contexto, { comprobanteId });
}

/**
 * El id de UN intento de alta (de un punto o de un concepto): la clave de idempotencia, que fija la página al abrirse. Recargar la página es otro intento (otro id); reenviar el mismo formulario es el mismo.
 * Previene: que un doble toque o un reintento por red cortada creen dos puntos o dos conceptos. Chequeo: `test/web/ventas-cargadas-paginas.test.ts` (la acción llega ligada a un id nuevo por apertura).
 */
export const nuevoIdDeAltaDeVentaCargada = (): string => crypto.randomUUID();

/** Los puntos de venta externos de la empresa, los desactivados incluidos (`ventas_cargadas.ver`: los tres roles). */
export function cargarLosPuntosDeVentaExternos(
  contexto: ContextoOperativo,
): Promise<Respuesta<readonly PuntoParaLaPantalla[]>> {
  return leerLosPuntosDeVentaExternos(dependencias, contexto, { incluirDesactivados: true });
}

/** Los conceptos de la empresa, los desactivados incluidos (`ventas_cargadas.ver`: los tres roles). */
export function cargarLosConceptosDeVentaCargada(
  contexto: ContextoOperativo,
): Promise<Respuesta<readonly ConceptoParaLaPantalla[]>> {
  return leerLosConceptosDeVentaCargada(dependencias, contexto, { incluirDesactivados: true });
}

/** Los emisores activos de la empresa; solo con `ventas_cargadas.administrar_puntos_de_venta`: para los demás, el genérico y la pantalla no ofrece el alta. */
export function cargarLosEmisoresParaElAlta(contexto: ContextoOperativo) {
  return leerLosEmisoresParaElegir(dependencias, contexto);
}

/**
 * El número de un campo de formulario: solo dígitos; lo que no lo es (letras, signos, decimales) es `NaN`, que el servidor rechaza al validar la entrada (lista de permitidos). El rango (1 a 99998 el punto, 1 a
 * 99.999.999 el inicial) lo decide el caso de uso con su primitiva, no esta función.
 */
const enteroDe = (texto: string): number =>
  /^\d+$/.test(texto.trim()) ? Number(texto.trim()) : NaN;

/**
 * Da de alta el punto: el número, la sucursal y los números iniciales (los de tipo en blanco no se mandan: el servidor admite a lo sumo uno por tipo) salen del formulario; el id del intento y el emisor los liga
 * la página. Si sale bien vuelve a pedir la lista; si no, devuelve el error ya traducido.
 */
export async function darDeAltaElPuntoDeLaPantalla(
  clave: string,
  emisorId: string,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  const numerosIniciales = TIPOS_CON_NUMERO_INICIAL.flatMap((tipo) => {
    const escrito = textoDe(datos, `inicial-${tipo}`);
    return escrito.trim() === "" ? [] : [{ tipo, numero: enteroDe(escrito) }];
  });
  const respuesta = await conLaEmpresa((contexto) =>
    darDeAltaElPuntoDeVentaExterno(dependencias, contexto, {
      clave,
      emisorId,
      sucursalId: textoDe(datos, "sucursal"),
      numero: enteroDe(textoDe(datos, "numero")),
      numerosIniciales,
    }),
  );
  if (!respuesta.ok) return { error: respuesta.error };
  revalidatePath(RUTA_DE_PUNTOS_DE_VENTA_EXTERNOS);
  redirect(RUTA_DE_PUNTOS_DE_VENTA_EXTERNOS);
}

/** Crea el concepto; si sale bien vuelve a pedir la lista; si no, devuelve el error ya traducido. */
export async function crearElConceptoDeLaPantalla(
  clave: string,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  const respuesta = await conLaEmpresa((contexto) =>
    crearElConceptoDeVentaCargada(dependencias, contexto, {
      clave,
      nombre: textoDe(datos, "nombre"),
      alicuotaPorDefecto: textoDe(datos, "alicuota"),
    }),
  );
  if (!respuesta.ok) return { error: respuesta.error };
  revalidatePath(RUTA_DE_CONCEPTOS_DE_VENTA_CARGADA);
  redirect(RUTA_DE_CONCEPTOS_DE_VENTA_CARGADA);
}

/** Desactiva el concepto con la versión que se vio; si sale bien vuelve a pedir la lista; si no, devuelve el error ya traducido. */
export async function desactivarElConceptoDeLaPantalla(
  conceptoId: string,
  versionEsperada: number,
): Promise<ResultadoDeAccion> {
  const respuesta = await conLaEmpresa((contexto) =>
    desactivarElConceptoDeVentaCargada(dependencias, contexto, { conceptoId, versionEsperada }),
  );
  if (!respuesta.ok) return { error: respuesta.error };
  revalidatePath(RUTA_DE_CONCEPTOS_DE_VENTA_CARGADA);
  redirect(RUTA_DE_CONCEPTOS_DE_VENTA_CARGADA);
}

/**
 * Lo que el formulario «Cargar comprobante» necesita (CVC-3c-2; `ventas_cargadas.cargar`): los puntos activos de la sucursal con sus letras y el siguiente número, los conceptos y los medios. La sucursal es la
 * elegida en el dispositivo (la cookie que valida el servidor en cada pedido); con dos abiertas y ninguna elegida vuelve el código de «Elegí una sucursal.». Leer NO escribe.
 */
export async function cargarLosDatosParaCargar(
  contexto: ContextoOperativo,
): Promise<Respuesta<DatosParaCargarParaLaPantalla>> {
  const sucursales = await sucursalDelPedido(contexto);
  const elegida = sucursales.ok ? sucursales.dato.elegida : null;
  return leerLosDatosParaCargar(
    dependenciasDeLaCarga,
    contexto,
    elegida === null ? {} : { sucursalElegida: elegida },
  );
}

/** Los renglones del formulario llegan como `concepto-N`, `alicuota-N` e `importe-N` (N desde 0); se cortan en el primero que falta y no pasan del tope del servidor. */
const renglonesDe = (datos: FormData): readonly Record<string, string>[] => {
  const renglones: Record<string, string>[] = [];
  for (let i = 0; i < LINEAS_MAXIMAS_POR_COMPROBANTE; i += 1) {
    const concepto = datos.get(`concepto-${i}`);
    if (concepto === null) break;
    renglones.push({
      conceptoId: textoDe(datos, `concepto-${i}`),
      alicuota: textoDe(datos, `alicuota-${i}`),
      importe: textoDe(datos, `importe-${i}`),
    });
  }
  return renglones;
};

/** Un campo opcional vacío no se manda (el servidor lo toma como ausente). */
const opcionalDe = (datos: FormData, nombre: string): string | null => {
  const escrito = textoDe(datos, nombre).trim();
  return escrito === "" ? null : escrito;
};

/** Lo que el formulario dice sobre los tickets sin facturar: nada, deuda nueva, o los que incluye. El servidor lo vuelve a comprobar todo. */
const eleccionDeTicketsDe = (datos: FormData) => {
  const eleccion = opcionalDe(datos, "eleccionDeTickets");
  if (eleccion === null) return null;
  return eleccion === "INCLUYE" ? { eleccion, ticketIds: textosDe(datos, "ticket") } : { eleccion };
};

/**
 * Carga la factura o la nota (CVC-3c-2 y 3c-3; la clase y la letra del formulario arman el tipo y la factura que corrige es opcional: el servidor exige la de la nota de crédito): la empresa, la persona y la sucursal las decide el servidor; la clave es el id del intento que ligó la página (doble clic y reintento son UNA carga). El cobro es un medio de pago
 * o «Pendiente de cobro» (a cuenta). Sale bien con `{ guardado }` (la pantalla ofrece «Cargar otro»); si no, devuelve el error ya traducido y el formulario conserva lo escrito.
 */
export async function cargarElComprobanteDeLaPantalla(
  clave: string,
  sucursalElegida: string,
  datos: FormData,
): Promise<ResultadoDeCarga> {
  const medio = textoDe(datos, "cobro");
  const respuesta = await conLaEmpresa((contexto) =>
    cargarUnComprobante(dependencias, contexto, {
      clave,
      sucursalElegida,
      puntoId: textoDe(datos, "punto"),
      tipo: `${textoDe(datos, "clase")}_${textoDe(datos, "letra")}`,
      numero: enteroDe(textoDe(datos, "numero")),
      fecha: textoDe(datos, "fecha"),
      facturaAsociadaId: opcionalDe(datos, "factura"),
      clienteId: opcionalDe(datos, "cliente"),
      tickets: eleccionDeTicketsDe(datos),
      receptorDocumento: opcionalDe(datos, "documento"),
      receptorNombre: opcionalDe(datos, "nombre"),
      lineas: renglonesDe(datos),
      total: textoDe(datos, "total"),
      cobro: medio === "PENDIENTE" ? { tipo: "A_CUENTA" } : { tipo: "MEDIO", medioDePagoId: medio },
      cae: opcionalDe(datos, "cae"),
    }),
  );
  if (!respuesta.ok) return { error: respuesta.error, guardado: null };
  revalidatePath(RUTA_DE_VENTAS_CARGADAS);
  return { error: null, guardado: { id: respuesta.dato.id } };
}

/**
 * Los datos de la factura que el papel tenía y el formulario no edita (referencia, vencimiento del CAE, período del servicio y vencimiento de pago): los liga la página con `bind` desde el detalle que leyó, así la corrección no los pierde.
 * El cliente viaja: el que tenía se conserva y con «Pendiente de cobro» se puede elegir otro (0242).
 */
export type ConservadosDeLaCorreccion = Readonly<{
  clienteId: string | null;
  referencia: string | null;
  caeVencimiento: string | null;
  fechaDeServicioDesde: string | null;
  fechaDeServicioHasta: string | null;
  fechaDeVencimientoDePago: string | null;
}>;

/** Los datos del formulario para corregir un comprobante: los de SU sucursal (no la elegida en el dispositivo; el servidor valida que esté en el alcance de la persona). Leer NO escribe. */
export function cargarLosDatosParaCorregir(
  contexto: ContextoOperativo,
  sucursalId: string,
): Promise<Respuesta<DatosParaCargarParaLaPantalla>> {
  return leerLosDatosParaCargar(dependenciasDeLaCarga, contexto, { sucursalElegida: sucursalId });
}

/**
 * Corrige una factura (CVC-3d-2b; `ventas_cargadas.corregir`): anula la errónea y crea la correcta en una sola transacción. El comprobante, la versión que se vio, la clave del comprobante nuevo (el id del intento) y lo que el
 * formulario no edita los liga la página con `bind`; la persona escribe el motivo y los datos. El cobro NO viaja: el servidor conserva el del anterior (DEC-CVC-020). Repetir con la misma clave devuelve lo ya corregido (no duplica).
 * Si sale bien vuelve al detalle del comprobante nuevo; si no, devuelve el error ya traducido y el formulario conserva lo escrito.
 */
export async function corregirElComprobanteDeLaPantalla(
  comprobanteId: string,
  versionEsperada: number,
  clave: string,
  conservados: ConservadosDeLaCorreccion,
  datos: FormData,
): Promise<ResultadoDeCarga> {
  const respuesta = await conLaEmpresa((contexto) =>
    corregirUnComprobante(dependencias, contexto, {
      clave,
      comprobanteId,
      versionEsperada,
      motivo: textoDe(datos, "motivo"),
      corregido: {
        puntoId: textoDe(datos, "punto"),
        tipo: `FACTURA_${textoDe(datos, "letra")}`,
        numero: enteroDe(textoDe(datos, "numero")),
        fecha: textoDe(datos, "fecha"),
        receptorDocumento: opcionalDe(datos, "documento"),
        receptorNombre: opcionalDe(datos, "nombre"),
        lineas: renglonesDe(datos),
        total: textoDe(datos, "total"),
        cobro: { tipo: "CONSERVAR" },
        cae: opcionalDe(datos, "cae"),
        ...conservados,
        // Con el campo «Cliente» a la vista manda lo que dice (vacío: se le sacó); sin él, se conserva el que tenía.
        clienteId: datos.has("cliente") ? opcionalDe(datos, "cliente") : conservados.clienteId,
        tickets: eleccionDeTicketsDe(datos),
      },
    }),
  );
  if (!respuesta.ok) return { error: respuesta.error, guardado: null };
  revalidatePath(RUTA_DE_VENTAS_CARGADAS);
  redirect(rutaDelComprobanteCargado(respuesta.dato.id));
}

/** Lo que devuelve la acción de carga: el error ya traducido, o el comprobante guardado. */
export type ResultadoDeCarga = Readonly<{
  error: ErrorPublico | null;
  guardado: Readonly<{ id: string }> | null;
}>;

/** Una búsqueda de facturas: solo dígitos es el número de la factura; cualquier otra cosa, un texto (el nombre o el documento de quien compra). */
const filtroDeLaBusqueda = (escrito: string): Record<string, string | number> => {
  const texto = escrito.trim();
  if (texto === "") return {};
  return /^\d+$/.test(texto) ? { numero: Number(texto) } : { texto };
};

/**
 * Las facturas que una nota puede corregir (CVC-3c-3; `ventas_cargadas.cargar`): las vigentes de la sucursal elegida con su saldo acreditable, por número o por nombre, con el tope del servidor. La sucursal la
 * liga la página con `bind` y la verifica el servidor. Leer NO escribe.
 */
export async function buscarLasFacturasDeLaPantalla(
  sucursalElegida: string,
  escrito: string,
): Promise<ResultadoDeLaBusqueda> {
  const respuesta = await conLaEmpresa((contexto) =>
    leerLasFacturasParaUnaNota(dependenciasDeLaCarga, contexto, {
      sucursalElegida,
      ...filtroDeLaBusqueda(escrito),
    }),
  );
  if (!respuesta.ok) return { error: respuesta.error, facturas: [] };
  return { error: null, facturas: respuesta.dato.map(aLaFacturaDeLaBusqueda) };
}

const aLaFacturaDeLaBusqueda = (f: FacturaParaLaPantalla): FacturaParaLaNota => ({
  id: f.id,
  tipo: f.tipo,
  puntoId: f.puntoId,
  puntoNumero: f.puntoNumero,
  numero: f.numero,
  total: f.total,
  saldo: f.saldo,
  receptorNombre: f.receptorNombre,
  receptorDocumento: f.receptorDocumento,
});

/**
 * Anula el comprobante (CVC-3d-2a; `ventas_cargadas.anular`): el comprobante y la versión que se vio los liga la página con `bind` y no viajan en un campo; el motivo es lo único que escribe la persona. La empresa y quién
 * anula salen de la sesión; el permiso, el alcance, la versión, las notas vigentes y el motivo los decide el servidor. Repetir es éxito (anular uno ya anulado no escribe ni audita de nuevo). Si sale bien vuelve al detalle.
 */
export async function anularElComprobanteDeLaPantalla(
  comprobanteId: string,
  versionEsperada: number,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  const respuesta = await conLaEmpresa((contexto) =>
    anularUnComprobante(dependencias, contexto, {
      comprobanteId,
      versionEsperada,
      motivo: textoDe(datos, "motivo"),
    }),
  );
  if (!respuesta.ok) return { error: respuesta.error };
  revalidatePath(RUTA_DE_VENTAS_CARGADAS);
  redirect(rutaDelComprobanteCargado(comprobanteId));
}

/** Los clientes con cuenta habilitada que coinciden con lo escrito. Leer NO escribe. */
export async function buscarLosClientesDeLaPantalla(escrito: string): Promise<ResultadoDeClientes> {
  const respuesta = await conLaEmpresa((contexto) =>
    leerLosClientesParaCargar(dependenciasDeLaCarga, contexto, { texto: escrito }),
  );
  return respuesta.ok
    ? { error: null, clientes: respuesta.dato }
    : { error: respuesta.error, clientes: [] };
}

/** Los tickets sin facturar del cliente para la factura de esa fecha, en la sucursal que ligó la página. Leer NO escribe. */
export async function buscarLosTicketsDeLaPantalla(
  sucursalElegida: string,
  exceptoComprobanteId: string | null,
  clienteId: string,
  fecha: string,
): Promise<ResultadoDeTickets> {
  const respuesta = await conLaEmpresa((contexto) =>
    leerLosTicketsParaIncluir(dependenciasDeLaCarga, contexto, {
      clienteId,
      sucursalElegida,
      fecha,
      ...(exceptoComprobanteId === null ? {} : { exceptoComprobanteId }),
    }),
  );
  return respuesta.ok
    ? { error: null, tickets: respuesta.dato }
    : { error: respuesta.error, tickets: [] };
}
