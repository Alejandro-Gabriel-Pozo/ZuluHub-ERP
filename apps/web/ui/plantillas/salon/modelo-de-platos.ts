import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { formatearCantidad, formatearImporte } from "../../patrones/formato-fiscal";

/**
 * Los platos de UNA cuenta, armados para la pantalla: los usa la mesa con una cuenta y cada cuenta de una mesa dividida (una regla, un lugar). Puro: sin React ni servidor. Se agrupan por su estado de comanda y
 * solo un plato todavía no enviado se puede quitar o cambiar de «Sale ahora» a «Sale después».
 */

export type LineaDeLaFichaDeLaPantalla = Readonly<{
  lineaId: string;
  posicion: number;
  descripcion: string;
  varianteNombre: string | null;
  cantidad: string;
  precioUnitario: string;
  pasoDeCantidad: string;
  importe: string;
  nota: string | null;
  compartida: boolean;
  quedaOtraParte: boolean;
  comanda: string;
  numeroDeEnvio: number | null;
  envioId: string | null;
  deLaMesa: number | null;
}>;

/** «Envío 1»: `comandas.texto.envio_envio_n` dice «Envío N» (la N final es el lugar del número). */
const numeroDeEnvio = (d: DiccionarioResuelto, numero: number): string => {
  const rotulo = texto(d, "comandas.texto.envio_envio_n");
  return rotulo.endsWith("N")
    ? `${rotulo.slice(0, -1)}${String(numero)}`
    : `${rotulo} ${String(numero)}`;
};

/** «Envío 1», con los textos aprobados por defecto (para lo que arma la pantalla en el navegador, que no recibe un diccionario). */
export const tituloDelEnvio = (numero: number): string => numeroDeEnvio({}, numero);

const GRUPOS = [
  { comanda: "PARA_ENVIAR", clave: "comandas.texto.salida_para_enviar" },
  { comanda: "ESPERA", clave: "comandas.texto.salida_esperan_para_despues" },
  { comanda: "ENVIADA", clave: "comandas.texto.salida_enviadas" },
] as const;

type GrupoDeComanda = (typeof GRUPOS)[number]["comanda"];

export type PlatoArmado = Readonly<{
  id: string;
  /** «2 × Milanesa · Grande». */
  nombre: string;
  /** «Envío 1», «De la mesa 3» o «Compartido» (textos aprobados); vacío si no aplica. */
  nota: string;
  importe: string | null;
  /** Solo un plato todavía no enviado: «Sale ahora» (`AHORA`) o «Sale después» (`DESPUES`). */
  salida: "AHORA" | "DESPUES" | null;
  quitable: boolean;
  /** La parte de un ítem repartido entre cuentas: no se anula desde una cuenta. */
  compartida: boolean;
  /** Al anularlo se pregunta qué pasó con el producto: siempre, salvo la parte de un plato que se sigue haciendo. */
  preguntarQuePaso: boolean;
  /** La cantidad tal como la guarda la cuenta, como texto decimal sin ceros de más («2», «1.5»): es lo que se propone al anular. */
  cantidad: string;
  /** El envío en que salió; `null` si todavía no se envió. */
  envioId: string | null;
  /** La nota libre para la cocina del plato (SAL-G): se ve bajo el plato y, sin enviar, se edita; `null` si no tiene. */
  notaDeCocina: string | null;
}>;

export type GrupoArmado = Readonly<{
  comanda: GrupoDeComanda;
  titulo: string;
  platos: readonly PlatoArmado[];
}>;

/** «2.0000» pasa a «2» y «1.5000» a «1.5», sin pasar por `number`. */
const sinCerosDeMas = (cantidad: string): string =>
  cantidad.includes(".") ? cantidad.replace(/0+$/, "").replace(/\.$/, "") : cantidad;

function armarElPlato(d: DiccionarioResuelto, l: LineaDeLaFichaDeLaPantalla): PlatoArmado {
  const enviado = l.comanda === "ENVIADA";
  const variante = l.varianteNombre === null ? "" : ` · ${l.varianteNombre}`;
  const notas = [
    l.numeroDeEnvio === null ? "" : numeroDeEnvio(d, l.numeroDeEnvio),
    l.deLaMesa === null ? "" : `${texto(d, "salon.texto.unir_de_la_mesa")} ${String(l.deLaMesa)}`,
    l.compartida ? texto(d, "salon.texto.unir_compartido") : "",
  ].filter((n) => n !== "");
  return {
    id: l.lineaId,
    nombre: `${formatearCantidad(l.cantidad)} × ${l.descripcion}${variante}`,
    nota: notas.join(" · "),
    importe: l.compartida ? null : formatearImporte(l.importe),
    salida: enviado ? null : l.comanda === "ESPERA" ? "DESPUES" : "AHORA",
    quitable: !enviado,
    compartida: l.compartida,
    preguntarQuePaso: !l.quedaOtraParte,
    cantidad: sinCerosDeMas(l.cantidad),
    envioId: l.envioId,
    notaDeCocina: l.nota,
  };
}

/** Lo de una cuenta: sus platos agrupados («Para enviar», «Esperan para después», «Enviadas»; solo los grupos con platos), sus envíos sin repetir y lo que falta enviar. */
export function armarLosPlatos(
  d: DiccionarioResuelto,
  lineas: readonly LineaDeLaFichaDeLaPantalla[],
) {
  const armados = lineas.map((l) => ({ l, plato: armarElPlato(d, l) }));
  const envios = new Map<number, string>();
  for (const { l } of armados) {
    if (l.numeroDeEnvio !== null && l.envioId !== null) envios.set(l.numeroDeEnvio, l.envioId);
  }
  return {
    platos: armados.map((p) => p.plato),
    grupos: GRUPOS.flatMap((g) => {
      const de = armados.filter((p) => p.l.comanda === g.comanda).map((p) => p.plato);
      return de.length === 0 ? [] : [{ comanda: g.comanda, titulo: texto(d, g.clave), platos: de }];
    }),
    envios: [...envios.entries()]
      .sort(([a], [b]) => a - b)
      .map(([numero, envioId]) => ({ envioId, titulo: numeroDeEnvio(d, numero) })),
    hayParaEnviar: armados.some((p) => p.l.comanda === "PARA_ENVIAR"),
    hayEnEspera: armados.some((p) => p.l.comanda === "ESPERA"),
    sinPlatos: armados.length === 0,
  };
}
