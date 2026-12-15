import type { ClaveDeTexto } from "../../../../../src/capacidades/vocabulario/catalogo";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { formatearPuntoDeVenta } from "../../patrones/formato-fiscal";

/**
 * El modelo de vista de «Traer desde ARCA» (DEC-FIS-050): de lo que contestó el servidor (los puntos de venta de ARCA que Pedernal no tiene), lo que
 * se ve. Puro: sin React ni servidor, y sin lógica de negocio: el servidor ya filtró y ordenó. Los textos salen del catálogo; cuando no se pudo
 * consultar a ARCA sale el mensaje aprobado del motivo (los mismos de «Activar facturación»).
 * Chequeo: `test/web/configuracion-fiscal-traer-desde-arca-modelo.test.ts`.
 */

/**
 * Lo que entrega el servidor (`PuntosDeArcaParaTraerParaLaPantalla` de la composición), sin importarlo: la UI no importa la composición. Solo números y
 * motivos con nombre.
 */
export type PuntosDeArcaParaTraerParaLaPantalla =
  | Readonly<{ estado: "CONSULTADO"; paraTraer: readonly number[]; yaEstan: readonly number[] }>
  | Readonly<{
      estado: "SIN_CONSULTAR";
      motivo:
        | "CERTIFICADO_FALTANTE"
        | "CERTIFICADO_VENCIDO"
        | "CERTIFICADO_NO_SIRVE"
        | "CUIT_NO_REPRESENTADA"
        | "SERVICIO_NO_AUTORIZADO"
        | "ARCA_NO_RESPONDE";
    }>;

type Motivo = Extract<PuntosDeArcaParaTraerParaLaPantalla, { estado: "SIN_CONSULTAR" }>["motivo"];

const MENSAJE_DEL_MOTIVO: Readonly<Record<Motivo, ClaveDeTexto>> = {
  CERTIFICADO_FALTANTE: "fiscal.pantalla.config_cartel_falta_cargar",
  CERTIFICADO_VENCIDO: "error.fiscal_arca_certificado_vencido",
  CERTIFICADO_NO_SIRVE: "error.fiscal_arca_certificado_no_sirve",
  CUIT_NO_REPRESENTADA: "error.fiscal_arca_cuit_no_representada",
  SERVICIO_NO_AUTORIZADO: "error.fiscal_arca_servicio_no_autorizado",
  ARCA_NO_RESPONDE: "error.fiscal_arca_no_disponible",
};

/** Los motivos que se arreglan cargando el certificado: solo ahí se ofrece «Cargar certificado». */
const SE_ARREGLA_CON_EL_CERTIFICADO: ReadonlySet<Motivo> = new Set([
  "CERTIFICADO_FALTANTE",
  "CERTIFICADO_VENCIDO",
  "CERTIFICADO_NO_SIRVE",
]);

export type PantallaDeTraerArmada = Readonly<{
  titulo: string;
  /** Cuando no se pudo preguntar a ARCA: el mensaje del motivo y si se ofrece «Cargar certificado». */
  sinConsultar: Readonly<{ mensaje: string; ofreceCargarCertificado: boolean }> | null;
  /** Lo que se puede traer, por número (ya formateado) y con el número crudo para el pedido. */
  filas: readonly Readonly<{ numero: number; texto: string }>[];
  textoDeDisponibles: string;
  /** Cuando se consultó y no hay nada para traer: el texto del vacío y el aviso de «Factura en línea». */
  vacio: Readonly<{ mensaje: string; avisoEnLinea: string }> | null;
  /** «Ya están en Pedernal: …» (solo si hay alguno) y «El que se agrega queda en Pruebas…» (siempre que se consultó). */
  yaEstan: string | null;
  quedaEnPruebas: string | null;
}>;

export function armarTraerDesdeArca(r: PuntosDeArcaParaTraerParaLaPantalla): PantallaDeTraerArmada {
  const titulo = texto({}, "fiscal.pantalla.config_pv_traer");
  const textoDeDisponibles = texto({}, "fiscal.pantalla.activar_pv_disponibles");
  if (r.estado === "SIN_CONSULTAR") {
    return {
      titulo,
      sinConsultar: {
        mensaje: texto({}, MENSAJE_DEL_MOTIVO[r.motivo]),
        ofreceCargarCertificado: SE_ARREGLA_CON_EL_CERTIFICADO.has(r.motivo),
      },
      filas: [],
      textoDeDisponibles,
      vacio: null,
      yaEstan: null,
      quedaEnPruebas: null,
    };
  }
  return {
    titulo,
    sinConsultar: null,
    filas: r.paraTraer.map((numero) => ({ numero, texto: formatearPuntoDeVenta(numero) })),
    textoDeDisponibles,
    vacio:
      r.paraTraer.length > 0
        ? null
        : {
            mensaje: texto({}, "fiscal.pantalla.config_pv_traer_vacio"),
            avisoEnLinea: texto({}, "fiscal.pantalla.activar_aviso_en_linea"),
          },
    yaEstan:
      r.yaEstan.length === 0
        ? null
        : texto({}, "fiscal.pantalla.config_pv_traer_ya_estan", {
            numeros: r.yaEstan.map(formatearPuntoDeVenta).join(", "),
          }),
    quedaEnPruebas: texto({}, "fiscal.pantalla.config_pv_traer_queda_en_pruebas"),
  };
}
