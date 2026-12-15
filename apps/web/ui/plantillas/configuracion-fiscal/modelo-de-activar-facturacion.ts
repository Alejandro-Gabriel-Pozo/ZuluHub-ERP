import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import type { ClaveDeTexto } from "../../../../../src/capacidades/vocabulario/catalogo";
import type { TonoDeEstado } from "../../componentes/Insignia";
import { formatearPuntoDeVenta } from "../../patrones/formato-fiscal";

/**
 * El modelo de vista de «Activar facturación» (DEC-FIS-049): del diagnóstico del servidor, lo que se ve en cada paso (su estado, el
 * mensaje de la falla, la ruta en ARCA según la condición frente al IVA y los botones). Puro: sin React ni servidor, y sin lógica de
 * negocio nueva: el servidor ya decidió qué falla y por qué; acá solo se elige el texto aprobado de cada motivo. Los textos salen del catálogo.
 * Sin ruta para el servicio (su nombre exacto en ARCA no está verificado) ni para un punto de venta bloqueado o repetido: ahí sale solo el mensaje.
 * Previene: una ruta de ARCA adivinada para una condición que no se conoce (con `OTRA` o `SIN_DATO` salen las dos, rotuladas).
 * Chequeo: `modelo-de-activar-facturacion.test.ts`.
 */

/**
 * Lo que entrega el diagnóstico del servidor (`DiagnosticoDeActivacionParaLaPantalla` de la composición), sin importarlo: la UI no importa la
 * composición. Solo nombres: ninguna credencial de acceso, certificado ni texto de ARCA.
 */
export type PasoDeActivacionParaLaPantalla = Readonly<{
  paso: "CERTIFICADO" | "SERVICIO" | "PUNTO_DE_VENTA";
  estado: "LISTO" | "FALLA" | "PENDIENTE";
  motivo:
    | "CERTIFICADO_FALTANTE"
    | "CERTIFICADO_VENCIDO"
    | "CERTIFICADO_NO_SIRVE"
    | "CUIT_NO_REPRESENTADA"
    | "SERVICIO_NO_AUTORIZADO"
    | "SIN_PUNTOS_DE_VENTA"
    | "NO_FIGURA"
    | "REPETIDO"
    | "DADO_DE_BAJA"
    | "BLOQUEADO"
    | "SOLO_CAEA"
    | null;
}>;

export type DiagnosticoDeActivacionParaLaPantalla = Readonly<{
  numero: number;
  pasos: readonly PasoDeActivacionParaLaPantalla[];
  arcaNoResponde: boolean;
  puedePasar: boolean;
  condicion: "MONOTRIBUTO" | "RESPONSABLE_INSCRIPTO" | "OTRA" | "SIN_DATO";
  numerosDeArcaParaUsar: readonly number[];
}>;

type Motivo = NonNullable<PasoDeActivacionParaLaPantalla["motivo"]>;

/** El mensaje aprobado de cada motivo de falla (los de ARCA son los de DEC-0741, ya en el catálogo). */
const MENSAJE_DEL_MOTIVO: Readonly<Record<Motivo, ClaveDeTexto>> = {
  CERTIFICADO_FALTANTE: "fiscal.pantalla.config_cartel_falta_cargar",
  CERTIFICADO_VENCIDO: "error.fiscal_arca_certificado_vencido",
  CERTIFICADO_NO_SIRVE: "error.fiscal_arca_certificado_no_sirve",
  CUIT_NO_REPRESENTADA: "error.fiscal_arca_cuit_no_representada",
  SERVICIO_NO_AUTORIZADO: "error.fiscal_arca_servicio_no_autorizado",
  SIN_PUNTOS_DE_VENTA: "error.fiscal_arca_sin_puntos_de_venta",
  NO_FIGURA: "error.fiscal_punto_de_venta_no_habilitado_en_arca",
  REPETIDO: "error.fiscal_punto_de_venta_no_habilitado_en_arca",
  DADO_DE_BAJA: "error.fiscal_punto_de_venta_dado_de_baja_en_arca",
  BLOQUEADO: "error.fiscal_punto_de_venta_bloqueado_en_arca",
  SOLO_CAEA: "error.fiscal_punto_de_venta_solo_caea_en_arca",
};

/** Los motivos del punto de venta que se arreglan dándolo de alta en ARCA: solo en esos se muestra la ruta. */
const CON_RUTA_DE_ALTA: ReadonlySet<Motivo> = new Set([
  "SIN_PUNTOS_DE_VENTA",
  "NO_FIGURA",
  "DADO_DE_BAJA",
  "SOLO_CAEA",
]);

type RutaEnArca = Readonly<{
  /** Para qué condición es: `null` cuando se sabe la condición y la ruta es la única. */
  rotulo: string | null;
  /** El camino completo, con « › » entre pasos. */
  camino: string;
}>;

type PasoArmado = Readonly<{
  clave: PasoDiagnosticadoClave;
  nombre: string;
  estado: "LISTO" | "FALLA" | "PENDIENTE";
  textoDelEstado: string;
  tono: TonoDeEstado | "neutro";
  /** Solo en el primer paso que falla (o en el aviso de que ARCA no responde, que no es de un paso). */
  detalle: DetalleArmado | null;
}>;
type PasoDiagnosticadoClave = PasoDeActivacionParaLaPantalla["paso"];

export type DetalleArmado = Readonly<{
  mensaje: string;
  /** El motivo, para elegir los botones y el aviso del paso 3. */
  motivo: Motivo | null;
  /** «Cargar certificado», «Revisar de nuevo» y «Copiar»: los que corresponden a este paso. */
  botones: readonly ("CARGAR_CERTIFICADO" | "REVISAR" | "COPIAR")[];
  rutas: readonly RutaEnArca[];
  /** El aviso de «Factura en línea» y la condición cargada, solo en el paso del punto de venta. */
  avisoEnLinea: string | null;
  condicion: string | null;
  /** Lo que arma «Copiar»: el mensaje y la ruta, para mandárselo al contador. */
  paraCopiar: string;
}>;

export type PantallaDeActivarArmada = Readonly<{
  titulo: string;
  pasos: readonly PasoArmado[];
  /** ARCA no contestó: el aviso aprobado, con «Revisar de nuevo» aparte de los pasos. */
  avisoDeArca: Readonly<{ mensaje: string }> | null;
  puedePasar: boolean;
  /** Los números de ARCA que se pueden tomar con «Usar», ya con su texto. */
  paraUsar: readonly Readonly<{ numero: number; texto: string }>[];
  textoDeDisponibles: string;
}>;

const nombreDelPaso = (paso: PasoDiagnosticadoClave, numero: number): string =>
  paso === "CERTIFICADO"
    ? texto({}, "fiscal.pantalla.config_cert_certificado")
    : paso === "SERVICIO"
      ? texto({}, "fiscal.pantalla.activar_paso_servicio")
      : texto({}, "fiscal.pantalla.config_pv_titulo_con_numero", {
          numero: formatearPuntoDeVenta(numero),
        });

function rutasSegunLaCondicion(
  condicion: DiagnosticoDeActivacionParaLaPantalla["condicion"],
): readonly RutaEnArca[] {
  const monotributo = texto({}, "fiscal.pantalla.activar_ruta_pv_monotributo");
  const inscripto = texto({}, "fiscal.pantalla.activar_ruta_pv_inscripto");
  if (condicion === "MONOTRIBUTO") return [{ rotulo: null, camino: monotributo }];
  if (condicion === "RESPONSABLE_INSCRIPTO") return [{ rotulo: null, camino: inscripto }];
  // Sin dato, dudosa u otra: nunca se adivina una. Las dos, cada una con el texto aprobado de su condición.
  return [
    {
      rotulo: texto({}, "fiscal.pantalla.emitir_condicion_monotributo"),
      camino: monotributo,
    },
    {
      rotulo: texto({}, "fiscal.pantalla.emitir_condicion_responsable_inscripto"),
      camino: inscripto,
    },
  ];
}

const textoDeLaCondicion = (
  condicion: DiagnosticoDeActivacionParaLaPantalla["condicion"],
): string | null =>
  condicion === "MONOTRIBUTO"
    ? texto({}, "fiscal.pantalla.emitir_condicion_monotributo")
    : condicion === "RESPONSABLE_INSCRIPTO"
      ? texto({}, "fiscal.pantalla.emitir_condicion_responsable_inscripto")
      : null;

function detalleDe(
  paso: PasoDeActivacionParaLaPantalla,
  nombre: string,
  diagnostico: DiagnosticoDeActivacionParaLaPantalla,
): DetalleArmado {
  const motivo = paso.motivo as Motivo;
  const mensaje = texto({}, MENSAJE_DEL_MOTIVO[motivo]);
  const conRuta = paso.paso === "PUNTO_DE_VENTA" && CON_RUTA_DE_ALTA.has(motivo);
  const rutas = conRuta ? rutasSegunLaCondicion(diagnostico.condicion) : [];
  const enArca = texto({}, "fiscal.pantalla.activar_en_arca");
  const partes = [
    `${texto({}, "fiscal.pantalla.activar_titulo")}`,
    `${nombre}: ${mensaje}`,
    ...rutas.map((r) => `${enArca} ${r.rotulo === null ? "" : `${r.rotulo}: `}${r.camino}`),
  ];
  return {
    mensaje,
    motivo,
    botones: paso.paso === "CERTIFICADO" ? ["CARGAR_CERTIFICADO"] : ["REVISAR", "COPIAR"],
    rutas,
    avisoEnLinea: conRuta ? texto({}, "fiscal.pantalla.activar_aviso_en_linea") : null,
    condicion: conRuta ? textoDeLaCondicion(diagnostico.condicion) : null,
    paraCopiar: partes.join("\n"),
  };
}

const estadoDe = (
  estado: PasoDeActivacionParaLaPantalla["estado"],
): Pick<PasoArmado, "textoDelEstado" | "tono"> =>
  estado === "LISTO"
    ? { textoDelEstado: texto({}, "fiscal.pantalla.activar_estado_ok"), tono: "exito" }
    : estado === "FALLA"
      ? { textoDelEstado: texto({}, "fiscal.pantalla.activar_estado_falla"), tono: "peligro" }
      : { textoDelEstado: texto({}, "fiscal.pantalla.config_cartel_pendiente"), tono: "neutro" };

export function armarActivarFacturacion(
  diagnostico: DiagnosticoDeActivacionParaLaPantalla,
): PantallaDeActivarArmada {
  const pasos = diagnostico.pasos.map((paso): PasoArmado => {
    const nombre = nombreDelPaso(paso.paso, diagnostico.numero);
    return {
      clave: paso.paso,
      nombre,
      estado: paso.estado,
      ...estadoDe(paso.estado),
      detalle: paso.estado === "FALLA" ? detalleDe(paso, nombre, diagnostico) : null,
    };
  });
  return {
    titulo: texto({}, "fiscal.pantalla.activar_titulo"),
    pasos,
    avisoDeArca: diagnostico.arcaNoResponde
      ? { mensaje: texto({}, "error.fiscal_arca_no_disponible") }
      : null,
    puedePasar: diagnostico.puedePasar,
    paraUsar: diagnostico.numerosDeArcaParaUsar.map((numero) => ({
      numero,
      texto: texto({}, "fiscal.pantalla.activar_pv_usar", {
        numero: formatearPuntoDeVenta(numero),
      }),
    })),
    textoDeDisponibles: texto({}, "fiscal.pantalla.activar_pv_disponibles"),
  };
}
