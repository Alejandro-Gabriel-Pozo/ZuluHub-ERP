import type { ClaveDeTexto } from "../../../../../../src/capacidades/vocabulario/catalogo";
import { fechaCivilDesdeTexto } from "../../../../../../src/primitivas/tiempo/fecha-civil";
import { fechaParaMostrar } from "../../../../../../src/primitivas/tiempo/fecha-para-mostrar";
import { formatearCantidad, formatearImporte } from "../../../patrones/formato-fiscal";
import { cantidadConUnidad } from "../../produccion/modelo-de-ordenes";
import { RUTAS_DE_STOCK } from "../rutas-de-stock";

/**
 * El modelo de vista de «Diferencias observadas» (PR-STK-OBS; DEC-STK-022 y DEC-STK-023), solo lectura: el selector de depósitos, el período y una tarjeta por depósito e ingrediente en el orden
 * del servidor (faltantes de más valor primero), con sus períodos del más nuevo al más viejo. Lo que faltó o sobró va con su palabra y sin signo; el valor y el porcentaje, también sin signo, porque la
 * palabra ya dice el sentido. `null` es «sin dato» y nunca se muestra como cero. Cantidades e importes son texto decimal: nunca pasan por `Number` (ADR-006). Puro.
 */

type TextoDe = (clave: ClaveDeTexto, valores?: Readonly<Record<string, string>>) => string;

export type PeriodoDeLaComposicion = Readonly<{
  fechaDesde: string;
  fechaHasta: string;
  duracionDias: number;
  intervaloDistinto: boolean;
  faltante: string;
  faltantePorDia: string | null;
  porcentaje: string | null;
  sinConsumoParaComparar: boolean;
  valor: string | null;
  recetaCambio: boolean;
  afectaVariasRecetas: boolean;
  unicoConDiferencia: boolean;
  libroCambioDespuesDelConteo: boolean;
  ajustesManualesNetos: string;
  traspasosNetos: string;
}>;

export type DiferenciasDeLaComposicion = Readonly<{
  depositos: readonly Readonly<{ id: string; nombre: string }>[];
  depositoId: string | null;
  desde: string;
  hasta: string;
  filas: readonly Readonly<{
    depositoId: string;
    deposito: string | null;
    articuloId: string;
    nombre: string;
    unidadId: string;
    sinDatoSuficiente: boolean;
    periodos: readonly PeriodoDeLaComposicion[];
    estable: boolean;
    recetaReal: Readonly<{ cantidad: string; declarada: string; unidadId: string }> | null;
  }>[];
}>;

export type PeriodoDeLaVista = Readonly<{
  id: string;
  /** «DD/MM/AAAA – DD/MM/AAAA» del conteo de apertura al de cierre. */
  fechas: string;
  /** «7 días», o «Intervalo distinto (9 días)» cuando el intervalo no es como el anterior. */
  duracion: string;
  intervaloDistinto: boolean;
  /** «Faltó» o «Sobró» (cero se muestra como «Faltó»: no hay palabra para «sin diferencia»). */
  sentido: string;
  cantidad: string;
  /** El porcentaje del consumo sin signo; `null` si no hay consumo para comparar. */
  porcentaje: string | null;
  sinConsumoParaComparar: boolean;
  /** El valor sin signo, o `null` si el ajuste del cierre no tiene costo («Sin costo»). */
  valor: string | null;
  porDia: string | null;
  marcas: readonly string[];
}>;

export type FilaDeLaVista = Readonly<{
  id: string;
  nombre: string;
  deposito: string | null;
  sinDatoSuficiente: boolean;
  estable: boolean;
  recetaReal: string | null;
  periodos: readonly PeriodoDeLaVista[];
}>;

export type VistaDeDiferencias = Readonly<{
  opciones: readonly Readonly<{ id: string; nombre: string; href: string; actual: boolean }>[];
  accion: string;
  desde: string;
  hasta: string;
  filas: readonly FilaDeLaVista[];
}>;

/** Una cantidad decimal es cero si no tiene ningún dígito distinto de cero («0.0000», «-0.0000»). */
const esCero = (texto: string): boolean => !/[1-9]/.test(texto);

const sinSigno = (texto: string): string => (texto.startsWith("-") ? texto.slice(1) : texto);

/** Las dos fechas van juntas o ninguna: la composición no mezcla un lado elegido con uno por defecto. */
export const hrefDeDiferencias = (
  depositoId: string | null,
  periodo?: Readonly<{ desde: string; hasta: string }>,
): string => {
  const params = new URLSearchParams({
    ...(depositoId === null ? {} : { deposito: depositoId }),
    ...(periodo === undefined ? {} : { desde: periodo.desde, hasta: periodo.hasta }),
  }).toString();
  return params === "" ? RUTAS_DE_STOCK.diferencias : `${RUTAS_DE_STOCK.diferencias}?${params}`;
};

const unValor = (v: string | string[] | undefined): string | undefined =>
  typeof v === "string" ? v : undefined;

/** Lo que la pantalla le pasa a la composición desde la dirección: el depósito y las dos fechas, como texto; la forma la valida la composición. */
export function leerLasDiferencias(
  params: Readonly<Record<string, string | string[] | undefined>>,
): Readonly<{ depositoId?: string; desde?: string; hasta?: string }> {
  const depositoId = unValor(params["deposito"]);
  const desde = unValor(params["desde"]);
  const hasta = unValor(params["hasta"]);
  return {
    ...(depositoId === undefined ? {} : { depositoId }),
    ...(desde === undefined ? {} : { desde }),
    ...(hasta === undefined ? {} : { hasta }),
  };
}

const fecha = (texto: string): string => {
  const f = fechaCivilDesdeTexto(texto);
  return f.ok ? fechaParaMostrar(f.valor) : "";
};

function periodoDeLaVista(
  p: PeriodoDeLaComposicion,
  unidadId: string,
  textoDe: TextoDe,
): PeriodoDeLaVista {
  const dias = String(p.duracionDias);
  const marcas: string[] = [];
  if (p.recetaCambio) marcas.push(textoDe("stock.observada.receta_cambio"));
  if (p.afectaVariasRecetas) marcas.push(textoDe("stock.observada.varias_recetas"));
  if (p.unicoConDiferencia) marcas.push(textoDe("stock.observada.unico"));
  if (p.libroCambioDespuesDelConteo) marcas.push(textoDe("stock.observada.libro_cambio"));
  if (!esCero(p.ajustesManualesNetos))
    marcas.push(
      textoDe("stock.observada.ajustes", {
        cantidad: cantidadConUnidad(p.ajustesManualesNetos, unidadId),
      }),
    );
  if (!esCero(p.traspasosNetos))
    marcas.push(
      textoDe("stock.observada.traspasos", {
        cantidad: cantidadConUnidad(p.traspasosNetos, unidadId),
      }),
    );
  return {
    id: `${p.fechaDesde}-${p.fechaHasta}`,
    fechas: `${fecha(p.fechaDesde)} – ${fecha(p.fechaHasta)}`,
    duracion: p.intervaloDistinto
      ? textoDe("stock.observada.intervalo_distinto", { dias })
      : textoDe("stock.observada.dias", { dias }),
    intervaloDistinto: p.intervaloDistinto,
    sentido: textoDe(
      p.faltante.startsWith("-") ? "stock.observada.sobro" : "stock.observada.falto",
    ),
    cantidad: cantidadConUnidad(sinSigno(p.faltante), unidadId),
    porcentaje: p.porcentaje === null ? null : formatearCantidad(sinSigno(p.porcentaje)),
    sinConsumoParaComparar: p.sinConsumoParaComparar,
    valor: p.valor === null ? null : formatearImporte(sinSigno(p.valor)),
    porDia:
      p.faltantePorDia === null
        ? null
        : textoDe("stock.observada.por_dia", {
            cantidad: cantidadConUnidad(sinSigno(p.faltantePorDia), unidadId),
          }),
    marcas,
  };
}

export function armarLasDiferencias(
  dato: DiferenciasDeLaComposicion,
  textoDe: TextoDe,
): VistaDeDiferencias {
  return {
    opciones: dato.depositos.map((d) => ({
      id: d.id,
      nombre: d.nombre,
      href: hrefDeDiferencias(d.id, { desde: dato.desde, hasta: dato.hasta }),
      actual: d.id === dato.depositoId,
    })),
    accion: RUTAS_DE_STOCK.diferencias,
    desde: dato.desde,
    hasta: dato.hasta,
    filas: dato.filas.map((f) => ({
      id: `${f.depositoId}-${f.articuloId}`,
      nombre: f.nombre,
      deposito: f.deposito,
      sinDatoSuficiente: f.sinDatoSuficiente,
      estable: f.estable,
      recetaReal:
        f.recetaReal === null
          ? null
          : textoDe("stock.observada.receta_real", {
              real: cantidadConUnidad(f.recetaReal.cantidad, f.recetaReal.unidadId),
              declarada: cantidadConUnidad(f.recetaReal.declarada, f.recetaReal.unidadId),
            }),
      periodos: [...f.periodos].reverse().map((p) => periodoDeLaVista(p, f.unidadId, textoDe)),
    })),
  };
}
