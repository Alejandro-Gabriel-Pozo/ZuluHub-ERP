import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { formatearImporte } from "../../patrones/formato-fiscal";
import { GIROS, type Giro } from "./modelo-de-orientacion";
import {
  rectangulo,
  type FiguraDelPlano,
  type MedidasDelSalon,
  type MesaDelPlano,
  type PlanoArmado,
} from "./modelo-del-plano";
import { RUTA_DEL_SALON, rutaDeLaCuentaDeMesa } from "./rutas-del-salon";

/**
 * El modelo de vista del mapa de mesas del salón (SAL-A; maqueta `salon.html`, aprobada el 09/11/2026): de lo que entrega el servidor (`cargarElMapaDeMesas`), lo que se ve y NADA más. Puro: sin
 * React ni servidor. Los textos salen del catálogo (`salon.texto.*`); no se arma ningún texto nuevo, solo se eligen los aprobados.
 *
 * Reglas (cada una con su prueba en `test/web/salon-mapa-modelo.test.ts`):
 *  - **El filtro sale de una lista cerrada.** Lo que no figura (o viene repetido) es «sin filtro»: se ven todas las mesas. El servidor vuelve a validarlo (`leerElPedidoDelMapa`).
 *  - **Cada estado se lee con ícono y texto**, nunca solo con color (`Insignia`). Un estado que esta pantalla no conoce no se inventa: sale sin rótulo y el servidor sigue siendo la fuente.
 *  - **El dinero llega como texto decimal con su moneda** y se muestra con `formatearImporte`; nunca pasa por `number`. Una moneda distinta de ARS no se muestra como pesos: la mesa sale sin total.
 *  - **Una mesa unida dice a qué mesa** («Unida a la mesa 5») y **una dividida lista sus cuentas** («Cuenta 1 · $ 100,00»); ninguna se oculta ni se suma.
 *  - **Cada mesa lleva a su ficha** (SAL-B, `/salon/cuenta/<id>`; el id viaja codificado): también la unida y la dividida (la ficha las muestra de solo lectura).
 *  - **El plano (etapa 1 del plano vivo) dibuja las mesas del mapa en su casilla con su estado**, el mismo de las tarjetas; no inventa estados (no existe «pidió la cuenta») ni decide nada: tocar una mesa lleva a su ficha como
 *    la tarjeta. Una mesa que no se puede ubicar (sin posición, forma o tamaño desconocidos, o que no entra en la cuadrícula) no se dibuja pero NUNCA se pierde: sigue en las tarjetas de abajo. El estado que el plano no conoce se dibuja
 *    neutro y sin rótulo. La orientación (desde qué lado se mira) es de pantalla y vive en `modelo-de-orientacion.ts`.
 *  - Sin el nombre del mozo ni los minutos abiertos: el mapa solo trae el id del mozo y esos rótulos no tienen texto aprobado (inventario `TX-S2-01`, pendiente). Se agregan cuando se acepten.
 */

/** Los filtros que se ofrecen. «Todas» no tiene texto aprobado con clave de salón (`TX-S1-01`, pendiente): quien está en un filtro lo apaga tocándolo de nuevo. */
export const FILTROS_DEL_MAPA = [
  { valor: "LIBRES", clave: "salon.texto.estado_libres" },
  { valor: "EN_PEDIDO", clave: "salon.texto.estado_en_pedido" },
  { valor: "OCUPADAS", clave: "salon.texto.estado_ocupadas" },
] as const;

export type FiltroOfrecido = (typeof FILTROS_DEL_MAPA)[number]["valor"];

/** El filtro que viene en la dirección (`?filtro=LIBRES`): solo uno de la lista cerrada; todo lo demás (otro valor, repetido, vacío) es «sin filtro». */
export function filtroDeLaDireccion(
  crudo: string | readonly string[] | undefined,
): FiltroOfrecido | null {
  if (typeof crudo !== "string") return null;
  const hallado = FILTROS_DEL_MAPA.find((f) => f.valor === crudo);
  return hallado === undefined ? null : hallado.valor;
}

type Importe = Readonly<{ moneda: string; monto: string }>;

/** Una mesa del mapa como la entrega la composición (la UI no importa los módulos). */
export type MesaDelMapaDeLaPantalla = Readonly<{
  mesaId: string;
  numero: number;
  /** Dónde está en el plano; sin alguno de los cuatro, la mesa no se dibuja en el plano (sigue en las tarjetas). */
  forma?: string;
  tamano?: string;
  columna?: number;
  fila?: number;
  estado: string;
  total?: Importe;
  unidaAMesa?: number;
  cuentasHijas?: readonly Readonly<{ cuentaId: string; numero: number; total: Importe }>[];
}>;

const MONEDA = "ARS";

const ESTADOS = {
  LIBRE: { clave: "salon.texto.estado_libre", tono: "exito" },
  EN_PEDIDO: { clave: "salon.texto.estado_en_pedido", tono: "aviso" },
  OCUPADA: { clave: "salon.texto.estado_ocupada", tono: "info" },
  // «Unida» no tiene rótulo propio: dice «Unida a la mesa N» (`salon.texto.unir_unida_a_la_mesa`).
  UNIDA: { clave: "salon.texto.unir_unida_a_la_mesa", tono: "info" },
} as const;

type TonoDelMapa = (typeof ESTADOS)[keyof typeof ESTADOS]["tono"];

const importeDeLaMesa = (i: Importe | undefined): string | null =>
  i === undefined || i.moneda !== MONEDA ? null : formatearImporte(i.monto);

type FilaDelMapa = Readonly<{
  id: string;
  /** La ficha de la mesa. */
  href: string;
  /** «Mesa 7». */
  titulo: string;
  /** El estado: su texto y su tono (el tono pone el ícono). `null` si el estado no se conoce. */
  estado: Readonly<{ texto: string; tono: TonoDelMapa }> | null;
  /** «$ 1.234,56»; `null` si la mesa no tiene cuenta (o su moneda no es ARS). */
  total: string | null;
  /** Una por cuenta hija de una mesa dividida: «Cuenta 1 · $ 100,00». Vacía si la mesa no está dividida. */
  cuentas: readonly string[];
}>;

/** El plano vivo del salón: las mesas en su casilla (sin girar; la orientación la aplica la pantalla) con su estado, y los textos del control y de la leyenda ya resueltos. */
export type PlanoDelSalonArmado = Readonly<{
  plano: PlanoArmado;
  /** «Orientación». */
  rotuloDeOrientacion: string;
  /** Los cuatro lados desde donde se puede mirar el salón, en el orden de la lista cerrada. */
  orientaciones: readonly Readonly<{ giro: Giro; texto: string }>[];
  /** Libre, En pedido y Ocupada: los estados que el plano distingue, con su texto (la leyenda; ningún estado se dice solo con color). */
  leyenda: readonly Readonly<{ estado: string; texto: string; tono: TonoDelMapa }>[];
}>;

export type MapaArmado = Readonly<{
  /** El plano del salón; `null` si no llegaron las medidas del salón. */
  plano: PlanoDelSalonArmado | null;
  /** El rótulo del mapa («Mesas»). */
  etiqueta: string;
  filtros: readonly Readonly<{
    valor: FiltroOfrecido;
    texto: string;
    activo: boolean;
    /** Apuntar al filtro activo vuelve a «sin filtro». */
    href: string;
  }>[];
  filas: readonly FilaDelMapa[];
}>;

const hrefDelFiltro = (valor: FiltroOfrecido | null): string =>
  valor === null ? RUTA_DEL_SALON : `${RUTA_DEL_SALON}?filtro=${valor}`;

/** «Cuenta 1»: `salon.texto.dividir_cuenta_n` dice «Cuenta N» (la N final es el lugar del número; si una marca la redacta sin esa N, el número va al final). */
const cuentaN = (d: DiccionarioResuelto, numero: number): string => {
  const rotulo = texto(d, "salon.texto.dividir_cuenta_n");
  return rotulo.endsWith("N")
    ? `${rotulo.slice(0, -1)}${String(numero)}`
    : `${rotulo} ${String(numero)}`;
};

function armarLaFila(d: DiccionarioResuelto, mesa: MesaDelMapaDeLaPantalla): FilaDelMapa {
  const conocido = Object.hasOwn(ESTADOS, mesa.estado)
    ? ESTADOS[mesa.estado as keyof typeof ESTADOS]
    : null;
  const unida = mesa.estado === "UNIDA" && mesa.unidaAMesa !== undefined;
  const rotulo =
    conocido === null
      ? null
      : {
          texto: unida
            ? `${texto(d, conocido.clave)} ${String(mesa.unidaAMesa)}`
            : texto(d, conocido.clave),
          tono: conocido.tono,
        };
  return {
    id: mesa.mesaId,
    href: rutaDeLaCuentaDeMesa(mesa.mesaId),
    titulo: texto(d, "salon.texto.admin_mesa_numero", { numero: String(mesa.numero) }),
    estado: rotulo,
    total: importeDeLaMesa(mesa.total),
    cuentas: (mesa.cuentasHijas ?? []).flatMap((h) => {
      const importe = importeDeLaMesa(h.total);
      return importe === null ? [] : [`${cuentaN(d, h.numero)} · ${importe}`];
    }),
  };
}

const CLAVES_DE_ORIENTACION: Readonly<
  Record<
    Giro,
    | "salon.texto.plano_orientacion_abajo"
    | "salon.texto.plano_orientacion_izquierda"
    | "salon.texto.plano_orientacion_arriba"
    | "salon.texto.plano_orientacion_derecha"
  >
> = {
  0: "salon.texto.plano_orientacion_abajo",
  90: "salon.texto.plano_orientacion_izquierda",
  180: "salon.texto.plano_orientacion_arriba",
  270: "salon.texto.plano_orientacion_derecha",
};

/** Un entero positivo (casillas desde 1). */
const casillaValida = (n: number | undefined): n is number =>
  n !== undefined && Number.isInteger(n) && n >= 1;

/** La mesa en el plano, o `null` si no se puede ubicar: sin posición, forma o tamaño que las medidas no conocen, o que no entra entera en la cuadrícula (cierra ante la duda; la mesa sigue en las tarjetas). */
function mesaDelPlano(
  medidas: MedidasDelSalon,
  mesa: MesaDelMapaDeLaPantalla,
  fila: FilaDelMapa,
): MesaDelPlano | null {
  const { forma, tamano, columna, fila: filaDeLaMesa } = mesa;
  if (forma === undefined || tamano === undefined) return null;
  if (!casillaValida(columna) || !casillaValida(filaDeLaMesa)) return null;
  const r = rectangulo(medidas, forma, tamano, columna, filaDeLaMesa);
  if (r === null) return null;
  const { casilla } = r;
  if (
    casilla.columna + casilla.ancho - 1 > medidas.columnas ||
    casilla.fila + casilla.alto - 1 > medidas.filas
  ) {
    return null;
  }
  return {
    ...r,
    clave: mesa.mesaId,
    estado: fila.estado === null ? null : mesa.estado,
    numero: String(mesa.numero),
    nombre: fila.estado === null ? fila.titulo : `${fila.titulo}, ${fila.estado.texto}`,
    forma,
    href: fila.href,
    borrador: false,
    desactivada: false,
  };
}

/** Los tipos de figura que el plano dibuja (los de `TIPOS_DE_FIGURA` del dominio; la UI no importa los módulos y una prueba los compara). */
const TIPOS_DE_FIGURA_DIBUJABLES = [
  "BARRA",
  "PARED",
  "PUERTA",
  "COLUMNA",
  "COCINA",
  "FUERA_DEL_SALON",
] as const;

/** Una figura guardada del salón, tal como la entrega el servidor (el plano de la pantalla «Salón» la dibuja; no se toca). */
export type FiguraParaElMapa = Readonly<{
  id: string;
  tipo: string;
  columna: number;
  fila: number;
  ancho: number;
  alto: number;
}>;

/** Las figuras que se dibujan: de un tipo conocido y dentro de la cuadrícula (cierra ante la duda: lo que no se puede ubicar no se dibuja). */
function figurasDelMapa(
  medidas: MedidasDelSalon,
  figuras: readonly FiguraParaElMapa[],
): FiguraDelPlano[] {
  return figuras.flatMap((f): FiguraDelPlano[] => {
    const dentro =
      Number.isInteger(f.columna) &&
      Number.isInteger(f.fila) &&
      Number.isInteger(f.ancho) &&
      Number.isInteger(f.alto) &&
      f.columna >= 1 &&
      f.fila >= 1 &&
      f.ancho >= 1 &&
      f.alto >= 1 &&
      f.columna + f.ancho - 1 <= medidas.columnas &&
      f.fila + f.alto - 1 <= medidas.filas;
    if (!dentro || !(TIPOS_DE_FIGURA_DIBUJABLES as readonly string[]).includes(f.tipo)) return [];
    return [
      {
        clave: f.id,
        tipo: f.tipo,
        casilla: { columna: f.columna, fila: f.fila, ancho: f.ancho, alto: f.alto },
      },
    ];
  });
}

function armarElPlanoDelSalon(
  d: DiccionarioResuelto,
  medidas: MedidasDelSalon,
  mesas: readonly MesaDelMapaDeLaPantalla[],
  filas: readonly FilaDelMapa[],
  figuras: readonly FiguraParaElMapa[],
): PlanoDelSalonArmado {
  const dibujables = figurasDelMapa(medidas, figuras);
  return {
    plano: {
      etiqueta: texto(d, "salon.texto.admin_plano"),
      columnas: medidas.columnas,
      filas: medidas.filas,
      ...(dibujables.length === 0 ? {} : { figuras: dibujables }),
      mesas: mesas.flatMap((m, i) => {
        const fila = filas[i];
        const dibujada = fila === undefined ? null : mesaDelPlano(medidas, m, fila);
        return dibujada === null ? [] : [dibujada];
      }),
    },
    rotuloDeOrientacion: texto(d, "salon.texto.plano_orientacion"),
    orientaciones: GIROS.map((giro) => ({ giro, texto: texto(d, CLAVES_DE_ORIENTACION[giro]) })),
    leyenda: (["LIBRE", "EN_PEDIDO", "OCUPADA"] as const).map((estado) => ({
      estado,
      texto: texto(d, ESTADOS[estado].clave),
      tono: ESTADOS[estado].tono,
    })),
  };
}

/**
 * Arma la pantalla con las mesas que devolvió el servidor (ya filtradas por él) y el filtro que se pidió. El orden es el del servidor. Con las medidas del salón (que entrega el servidor) arma también
 * el plano; sin ellas, la pantalla es la de siempre (solo las tarjetas).
 */
export function armarElMapa(
  d: DiccionarioResuelto,
  mesas: readonly MesaDelMapaDeLaPantalla[],
  filtro: FiltroOfrecido | null,
  medidas?: MedidasDelSalon,
  figuras: readonly FiguraParaElMapa[] = [],
): MapaArmado {
  const filas = mesas.map((m) => armarLaFila(d, m));
  return {
    plano: medidas === undefined ? null : armarElPlanoDelSalon(d, medidas, mesas, filas, figuras),
    etiqueta: texto(d, "salon.texto.estado_mesas"),
    filtros: FILTROS_DEL_MAPA.map((f) => ({
      valor: f.valor,
      texto: texto(d, f.clave),
      activo: f.valor === filtro,
      href: hrefDelFiltro(f.valor === filtro ? null : f.valor),
    })),
    filas,
  };
}
