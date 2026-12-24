import type { CierreParaLaPantalla } from "../../../../../src/capacidades/experiencia/vista-del-cierre";
import type { ClaveDeTexto } from "../../../../../src/capacidades/vocabulario/catalogo";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { fechaCivilDesdeTexto } from "../../../../../src/primitivas/tiempo/fecha-civil";
import { fechaParaMostrar } from "../../../../../src/primitivas/tiempo/fecha-para-mostrar";
import { fechaYHoraParaMostrar } from "../../../../../src/primitivas/tiempo/instante-para-mostrar";
import type { TonoDeEstado } from "../../componentes/Insignia";
import { formatearImporte } from "../../patrones/formato-fiscal";
import { datosDelIngreso, rotuloDeLaCuenta, rotuloDelMovimiento } from "../caja/modelo-de-la-caja";
import { nombreDelTipo } from "../caja/modelo-de-medios-de-pago";
import { detalleDelControl, type EnlaceDelControl } from "./detalle-del-control";

/**
 * El modelo de vista de «Cierre del día» (maqueta aceptada `cierre-del-dia.html`, tres pasos; `Pedernal-docs/11-especificaciones/conceptos/pantalla-cierre-del-dia.md`): de lo que entrega
 * la composición (`cargarElCierre`), lo que se ve en cada paso. Puro: sin React ni servidor. Los textos salen del catálogo (`cierre.*`, con su fuente en `catalogo-cierre.ts`); no se arma
 * ningún texto nuevo acá, solo se eligen y se unen los aprobados como lo hace la maqueta. Todo nace cerrado:
 *  - un control solo se muestra si tiene su texto aprobado (`TEXTO_DE_CONTROL`); los tres de stock NO se muestran en esta primera versión (DDD:183: no tienen texto aprobado); cualquier
 *    OTRO control sin texto hace fallar el modelo entero (`CONTROL_SIN_TEXTO`): no se esconde algo que impide cerrar o hay que reconocer, y la pantalla sale con el genérico;
 *  - un estado de jornada que la pantalla no conoce hace fallar el modelo; `SIN_ACTIVIDAD` se ve como «Abierta» (la jornada nace con la primera actividad: «Empezar el cierre»
 *    recibe el genérico del servidor) y no ofrece nada más;
 *  - los botones salen apagados sin el permiso de su acción (`AccionesDelCierre`): una ayuda, el servidor decide al enviar.
 */

/** Qué botones se ofrecen activos hoy, según lo que el SERVIDOR deja hacer (`servidor/modulos.ts`). Sin permisos leídos, todo apagado. */
export type AccionesDelCierre = Readonly<{
  empezar: boolean;
  cancelar: boolean;
  cerrar: boolean;
  corregirMedio: boolean;
  /** Declarar el total de un medio y dar el «Conforme general» (la misma acción, `declaraciones_de_total.registrar`). */
  declarar: boolean;
  /** «Registrar diferencia» en un día cerrado. */
  registrarDiferencia: boolean;
}>;

/**
 * El texto aprobado de cada control de caja y de ventas, por la clave que le da el servidor. Una prueba (`test/web/modelo-del-cierre.test.ts`) la compara con los controles que declaran los
 * módulos: un control nuevo de caja o de ventas sin texto no pasa.
 */
export const TEXTO_DE_CONTROL = {
  "caja.sesiones_sin_cerrar": "cierre.control.sesiones_sin_cerrar",
  "caja.diferencia_de_arqueo": "cierre.control.diferencia_de_arqueo",
  "caja.conciliacion_por_medio": "cierre.control.conciliacion_por_medio",
  "caja.cobrado_contra_ticket": "cierre.control.cobrado_contra_ticket",
  "caja.cobros_corregidos": "cierre.control.cobros_corregidos",
  "caja.ajustes_a_jornadas_cerradas": "cierre.control.ajustes_a_jornadas_cerradas",
  "caja.diferencias_de_jornadas_cerradas": "cierre.control.diferencias_de_jornadas_cerradas",
  "ventas.cuentas_abiertas": "cierre.control.cuentas_abiertas",
  "ventas.servicio_sin_cerrar": "cierre.control.servicio_sin_cerrar",
  "ventas.tickets_por_cobrar": "cierre.control.tickets_por_cobrar",
  "ventas.cortesias": "cierre.control.cortesias",
  "ventas.anulaciones": "cierre.control.anulaciones",
  "ventas.correcciones": "cierre.control.correcciones",
  "ventas.pendientes_de_facturar": "cierre.control.pendientes_de_facturar",
} as const satisfies Readonly<Record<string, ClaveDeTexto>>;

/**
 * Los controles que el servidor da y esta versión NO muestra (DDD:183, DEC-0514): los tres de stock y los tickets a cuenta corriente (CC-2), que solo informan y no tienen texto aprobado.
 * Sin este lugar, un control con cantidad y sin texto haría fallar toda la pantalla del cierre.
 */
export const CONTROLES_QUE_NO_SE_MUESTRAN: ReadonlySet<string> = new Set([
  "ventas.tickets_a_cuenta_corriente",
  "stock.conteos_abiertos",
  "stock.existencias_negativas",
  "stock.lotes_vencidos_con_existencia",
]);

export type ControlVisto = Readonly<{
  /** La clave del control del servidor: con ella se manda el reconocimiento. */
  clave: string;
  modulo: string;
  rotulo: string;
  cantidad: number;
  /** Las filas de «Cobrado contra el ticket» («Ticket 7 · Diferencia $ 2.000,00») o las mesas abiertas («Mesa 4»); vacío en los demás. */
  detalle: readonly string[];
  /** Adónde ir a resolverlo; `null` si no hay adónde. */
  enlace: EnlaceDelControl | null;
  /** Solo con el día cerrado y el control reconocido: «Reconocido por … · …». */
  constancia: string | null;
  /** La observación con que se reconoció (solo cerrada). */
  observacion: string | null;
}>;

export type LineaVista = Readonly<{
  /** Estable: el medio y la cuenta. */
  clave: string;
  medioDePagoId: string;
  cuentaDeCobroId: string | null;
  titulo: string;
  cuenta: string | null;
  registrado: string;
  /** Solo si hubo correcciones (si valen cero, la fila no se dibuja). */
  correcciones: string | null;
  /** El efectivo (contado por billetes) y los medios ya declarados muestran su total; el resto se declara en el campo. */
  declarado: string | null;
  /** Se puede escribir el total (no es efectivo) y declarar. */
  declarable: boolean;
  /** El texto decimal canónico del total declarado, para precargar el campo (`""` si no hay). */
  declaradoCanonico: string;
  diferencia: string;
  tonoDeDiferencia: "peligro" | "aviso" | "neutro";
}>;

export type CobroVisto = Readonly<{
  cobroId: string;
  importe: string;
  /** El medio y la cuenta VIGENTES: el diálogo «Corregir medio» no ofrece el mismo par. */
  medioDePagoId: string;
  cuentaDeCobroId: string | null;
  medio: string;
  registradoPor: string | null;
  puedeCorregir: boolean;
  /** «Anulado», o `null`: un cobro anulado no ofrece «Corregir medio». */
  anulado: string | null;
  /** «Ingreso de dinero · concepto · quién» si el cobro es de un ingreso; `null` si no. */
  ingreso: string | null;
  /** «Ticket N.º X» de cada ticket del cobro; `href` solo para quien puede verlos. */
  tickets: readonly Readonly<{ id: string; rotulo: string; href: string | null }>[];
  corregidoPor: string | null;
  motivo: string | null;
}>;

/** Una «Corrección posterior» (DEC-CAJ-115): el renglón de una diferencia de jornada cerrada, ya con sus textos; solo lectura. */
export type CorreccionPosteriorVista = Readonly<{
  id: string;
  titulo: string;
  importe: string;
  /** «Caja · medio» (más la cuenta, si la hay). */
  donde: string;
  motivo: string;
  /** «Registrado por {correo} · {fecha y hora}» (DEC-CAJ-117); `null` si no se conoce quién (no se inventa un nombre). */
  constancia: string | null;
}>;

/** Las salidas de plata de la jornada cerrada, con su total; solo lectura. */
export type SalidasVistas = Readonly<{
  titulo: string;
  rotuloDelTotal: string;
  total: string;
  salidas: readonly Readonly<{
    id: string;
    /** «Salida de dinero · Limpieza · Compra de hielo». */
    encabezado: string;
    /** «Efectivo» o «Tarjeta de débito · Posnet 1». */
    detalle: string;
    importe: string;
    /** «Anulado», o `null`. */
    anulada: string | null;
  }>[];
}>;

export type MedioVisto = Readonly<{
  medioDePagoId: string;
  titulo: string;
  /** Las cuentas activas de la sucursal que el medio admite (`id` y nombre). Vacío si el medio no lleva cuenta. */
  cuentas: readonly Readonly<{ id: string; nombre: string }>[];
}>;

export type ModeloDelCierre = Readonly<{
  fechaDeNegocio: string;
  fecha: string;
  estado: "ABIERTA" | "EN_AUDITORIA" | "CERRADA";
  etiquetaDeEstado: string;
  tonoDeEstado: TonoDeEstado;
  /** La franja «Cerrada»: «persona · fecha y hora» (solo con el día cerrado y la persona conocida). */
  cerradaPor: string | null;
  huella: string;
  bloquean: readonly ControlVisto[];
  porReconocer: readonly ControlVisto[];
  informan: readonly ControlVisto[];
  lineas: readonly LineaVista[] | null;
  cobros: readonly CobroVisto[] | null;
  hayMasCobros: boolean;
  medios: readonly MedioVisto[];
  /** El título de la sección «Corrección posterior»; las tarjetas solo salen con la jornada CERRADA y al menos una corrección. */
  tituloDeLasCorrecciones: string;
  correcciones: readonly CorreccionPosteriorVista[];
  /** Solo con la jornada CERRADA y alguna salida. */
  salidas: SalidasVistas | null;
  /** Las cajas de un día CERRADO contra las que se puede registrar una diferencia; vacío en cualquier otro estado. */
  cajasDelDia: CierreParaLaPantalla["cajasDelDia"];
  acciones: AccionesDelCierre;
}>;

export type ErrorDelModelo = "FECHA_INVALIDA" | "ESTADO_DESCONOCIDO" | "CONTROL_SIN_TEXTO";

const ESTADO_DE_LA_PANTALLA = {
  SIN_ACTIVIDAD: "ABIERTA",
  ABIERTA: "ABIERTA",
  EN_AUDITORIA: "EN_AUDITORIA",
  CERRADA: "CERRADA",
} as const;

const ETIQUETA_DE_ESTADO = {
  ABIERTA: "caja.estado.abierta",
  EN_AUDITORIA: "cierre.estado.en_auditoria",
  CERRADA: "caja.estado.cerrada",
} as const satisfies Readonly<Record<ModeloDelCierre["estado"], ClaveDeTexto>>;

const TONO_DE_ESTADO = {
  ABIERTA: "exito",
  EN_AUDITORIA: "aviso",
  CERRADA: "exito",
} as const satisfies Readonly<Record<ModeloDelCierre["estado"], TonoDeEstado>>;

// Los importes llegan en texto decimal canónico (sin ceros a la izquierda): el cero es «0», «0.00», «-0.00».
const esCero = (monto: string): boolean => /^-?0(\.0+)?$/.test(monto);

/** El texto de un control de la tabla aprobada; `null` si el control no está. */
function claveDeTextoDe(clave: string): ClaveDeTexto | null {
  return Object.hasOwn(TEXTO_DE_CONTROL, clave)
    ? TEXTO_DE_CONTROL[clave as keyof typeof TEXTO_DE_CONTROL]
    : null;
}

/** «Reconocido por {persona} · {fecha y hora}», o `null` si la persona no se conoce (no se inventa un nombre). */
const lineaDeQuien = (
  clave: ClaveDeTexto,
  quien: string | null,
  cuando: string | null,
): string | null =>
  quien === null || cuando === null
    ? null
    : texto({}, clave, { persona: quien, cuando: fechaYHoraParaMostrar(cuando) });

function armarLosControles(
  cierre: CierreParaLaPantalla,
): readonly (ControlVisto & Readonly<{ severidad: string }>)[] | null {
  // Stryker disable next-line ArrayDeclaration: un elemento ajeno sin severidad no entra en ningún grupo (`de` filtra por severidad), así que el arreglo inicial vacío no se distingue de uno con ese elemento.
  const controles: (ControlVisto & Readonly<{ severidad: string }>)[] = [];
  for (const c of cierre.controles) {
    if (c.cantidad <= 0 || CONTROLES_QUE_NO_SE_MUESTRAN.has(c.clave)) continue;
    const clave = claveDeTextoDe(c.clave);
    if (clave === null) return null;
    controles.push({
      clave: c.clave,
      modulo: c.modulo,
      severidad: c.severidad,
      rotulo: texto({}, clave),
      cantidad: c.cantidad,
      ...detalleDelControl(cierre, c.clave),
      constancia: c.reconocido
        ? lineaDeQuien("cierre.reconocido_por", c.reconocidoPor, c.reconocidoEn)
        : null,
      observacion: c.reconocido ? c.texto : null,
    });
  }
  return controles;
}

const nombreDelMedio = (tipo: string, nombre: string | null): string =>
  nombre ?? nombreDelTipo(tipo);

function armarLaLinea(
  l: NonNullable<CierreParaLaPantalla["conciliacion"]>["lineas"][number],
): LineaVista {
  const declarable = l.estadoDeConteo !== "CONTADO";
  const conDato = l.estadoDeConteo === "CONTADO" || l.estadoDeConteo === "DECLARADO";
  let diferencia = texto({}, "caja.sin_declarar");
  if (l.estadoDeConteo === "CONFORME") diferencia = texto({}, "caja.conforme");
  else if (l.diferencia !== null) diferencia = formatearImporte(l.diferencia);
  const negativa = l.diferencia !== null && l.diferencia.startsWith("-");
  return {
    clave: `${l.medioDePagoId}|${l.cuentaDeCobroId ?? ""}`,
    medioDePagoId: l.medioDePagoId,
    cuentaDeCobroId: l.cuentaDeCobroId,
    titulo: nombreDelMedio(l.medioTipo, l.medioNombre),
    cuenta: l.cuentaNombre,
    registrado: formatearImporte(l.registrado),
    correcciones: esCero(l.correcciones) ? null : formatearImporte(l.correcciones),
    declarado: conDato && l.declarado !== null ? formatearImporte(l.declarado) : null,
    declarable,
    declaradoCanonico: l.estadoDeConteo === "DECLARADO" && l.declarado !== null ? l.declarado : "",
    diferencia,
    tonoDeDiferencia:
      l.diferencia === null || esCero(l.diferencia) ? "neutro" : negativa ? "peligro" : "aviso",
  };
}

/** El importe sin el signo: bajo «Salida de dinero» ya se entiende que salió. */
const sinSigno = (monto: string): string => formatearImporte(monto.replace(/^-/, ""));

function armarLasSalidas(salidas: CierreParaLaPantalla["salidas"]): SalidasVistas | null {
  if (salidas === null) return null;
  return {
    titulo: texto({}, "caja.salida.titulo"),
    rotuloDelTotal: texto({}, "cierre.salidas.total"),
    total: sinSigno(salidas.total),
    salidas: salidas.salidas.map((s) => {
      const medio = nombreDelMedio(s.medioTipo, s.medioNombre);
      const cuenta = rotuloDeLaCuenta(s.medioTipo, s.cuentaNombre);
      return {
        id: s.id,
        encabezado: [rotuloDelMovimiento(s.nombre), s.rubro, s.motivo]
          .filter((parte) => parte !== null && parte !== "")
          .join(" · "),
        detalle: cuenta === null ? medio : `${medio} · ${cuenta}`,
        importe: sinSigno(s.importe),
        anulada: s.anulada ? texto({}, "caja.estado.anulado") : null,
      };
    }),
  };
}

/** De lo que entrega la composición al modelo de la pantalla, o el motivo por el que no se puede armar (la pantalla sale con el genérico). */
export function armarElModeloDelCierre(
  cierre: CierreParaLaPantalla,
  acciones: AccionesDelCierre,
): ModeloDelCierre | Readonly<{ error: ErrorDelModelo }> {
  const fecha = fechaCivilDesdeTexto(cierre.fechaDeNegocio);
  if (!fecha.ok) return { error: "FECHA_INVALIDA" };
  if (!Object.hasOwn(ESTADO_DE_LA_PANTALLA, cierre.estado)) return { error: "ESTADO_DESCONOCIDO" };
  const estado = ESTADO_DE_LA_PANTALLA[cierre.estado];
  const controles = armarLosControles(cierre);
  if (controles === null) return { error: "CONTROL_SIN_TEXTO" };
  const de = (severidad: string) => controles.filter((c) => c.severidad === severidad);
  return {
    fechaDeNegocio: cierre.fechaDeNegocio,
    fecha: fechaParaMostrar(fecha.valor),
    estado,
    etiquetaDeEstado: texto({}, ETIQUETA_DE_ESTADO[estado]),
    tonoDeEstado: TONO_DE_ESTADO[estado],
    cerradaPor: lineaDeQuien("cierre.cerrada_por", cierre.cerradaPor, cierre.cerradaEn),
    huella: cierre.huella,
    bloquean: de("BLOQUEA"),
    porReconocer: de("RECONOCIBLE"),
    informan: de("INFORMA"),
    lineas: cierre.conciliacion === null ? null : cierre.conciliacion.lineas.map(armarLaLinea),
    cobros:
      cierre.cobros === null
        ? null
        : cierre.cobros.cobros.map((c) => ({
            cobroId: c.cobroId,
            importe: formatearImporte(c.importe),
            medioDePagoId: c.medioDePagoId,
            cuentaDeCobroId: c.cuentaDeCobroId,
            medio:
              c.cuentaNombre === null
                ? nombreDelMedio(c.medioTipo, c.medioNombre)
                : `${nombreDelMedio(c.medioTipo, c.medioNombre)} · ${c.cuentaNombre}`,
            registradoPor: c.registradoPor,
            puedeCorregir: c.correccionPosible && acciones.corregirMedio,
            anulado: c.anulado ? texto({}, "caja.estado.anulado") : null,
            ingreso: c.aCuenta
              ? [
                  texto({}, "cuenta_corriente.movimiento.origen_cobro_a_cuenta", {
                    fecha: fechaParaMostrar(fecha.valor),
                  }),
                  c.ingreso?.quienPago,
                ]
                  .filter(Boolean)
                  .join(" · ")
              : c.ingreso === null
                ? null
                : [texto({}, "caja.ingreso.titulo"), datosDelIngreso(c.ingreso)]
                    .filter(Boolean)
                    .join(" · "),
            tickets: c.tickets.map((t) => ({
              id: t.id,
              rotulo: texto({}, "ventas.ticket.numero", { numero: String(t.numero) }),
              href: t.enlace ? `/ventas/tickets-del-dia/${t.id}` : null,
            })),
            corregidoPor:
              c.ultimaCorreccion === null
                ? null
                : lineaDeQuien(
                    "cierre.corregido_por",
                    c.ultimaCorreccion.por,
                    c.ultimaCorreccion.en,
                  ),
            motivo: c.ultimaCorreccion === null ? null : c.ultimaCorreccion.motivo,
          })),
    hayMasCobros: cierre.cobros !== null && cierre.cobros.hayMas,
    medios: cierre.medios.map((m) => ({
      medioDePagoId: m.medioDePagoId,
      titulo: nombreDelMedio(m.tipo, m.nombre),
      cuentas: m.cuentas.map((c) => ({ id: c.cuentaDeCobroId, nombre: c.nombre })),
    })),
    tituloDeLasCorrecciones: texto({}, "cierre.diferencia_de_jornada.posterior"),
    // Solo con la jornada cerrada: en cualquier otro estado no se dibuja (el control de hoy ya las cuenta).
    correcciones:
      estado === "CERRADA"
        ? cierre.correccionesPosteriores.map((c) => ({
            id: c.id,
            titulo: texto({}, "cierre.diferencia_de_jornada.titulo"),
            importe: formatearImporte(c.importe),
            donde: [
              c.cajaNombre,
              nombreDelMedio(c.medioTipo, c.medioNombre),
              ...(c.cuentaNombre === null ? [] : [c.cuentaNombre]),
            ].join(" · "),
            motivo: c.motivo,
            constancia: lineaDeQuien("cierre.registrado_por", c.registradoPor, c.registradoEn),
          }))
        : [],
    salidas: estado === "CERRADA" ? armarLasSalidas(cierre.salidas) : null,
    cajasDelDia: estado === "CERRADA" ? cierre.cajasDelDia : [],
    acciones,
  };
}

/** `true` si lo que devolvió `armarElModeloDelCierre` es un error. */
export const esErrorDelModelo = (
  resultado: ModeloDelCierre | Readonly<{ error: ErrorDelModelo }>,
): resultado is Readonly<{ error: ErrorDelModelo }> => "error" in resultado;
