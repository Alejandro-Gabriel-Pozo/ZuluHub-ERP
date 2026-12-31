import type { ClientePropuestoParaLaPantalla } from "./eleccion-de-emision";
import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { fechaCivilDesdeTexto } from "../../../../../src/primitivas/tiempo/fecha-civil";
import { fechaParaMostrar } from "../../../../../src/primitivas/tiempo/fecha-para-mostrar";
import type { OpcionDelGrupo } from "../../componentes/GrupoDeOpciones";
import {
  formatearAlicuota,
  formatearCantidadConUnidad,
  formatearImporte,
} from "../../patrones/formato-fiscal";
import type { ClienteEscrito } from "./eleccion-de-emision";
import { nombreDeLaFila } from "./modelo-de-anulacion";
import {
  clienteDeLaRevision,
  puntoDeVentaDeLaRevision,
  type PuntoParaEmitir,
  type VistaDeLaRevision,
} from "./modelo-de-emision";

/** Lo que la pantalla de «facturar la estadía» muestra, tal como lo calculó el servidor: acá no se suma ni se multiplica nada. */
export type EstadiaParaFacturar = Readonly<{
  pendientes: Readonly<{
    noches: readonly Readonly<{ noche: string; importe: string }>[];
    consumos: readonly Readonly<{ cargoId: string; importe: string }>[];
  }>;
  numerosDeTicket: Readonly<Record<string, number>>;
  renglones: readonly Readonly<{
    descripcion: string;
    cantidad: string;
    precioUnitario: string;
    alicuota: string | null;
    importe: string;
  }>[];
  total: string;
  clientePropuesto?: ClientePropuestoParaLaPantalla | null;
  /** La estadía ya tiene cobros: a cuenta corriente va lo que falta cobrar, sin preguntar el importe. */
  hayCobros?: boolean;
  senaConOtrosDatos?: string | null;
  senaARehacer?: boolean;
  senaConOtraAlicuota?: string | null;
}>;

export type Seleccion = Readonly<{ noches: readonly string[]; consumos: readonly string[] }>;

const DE_NOCHE = "n:";
const DE_CONSUMO = "c:";

const dia = (iso: string): string => {
  const f = fechaCivilDesdeTexto(iso);
  return f.ok ? fechaParaMostrar(f.valor) : iso;
};

export const idsElegidos = (s: Seleccion): readonly string[] => [
  ...s.noches.map((n) => `${DE_NOCHE}${n}`),
  ...s.consumos.map((c) => `${DE_CONSUMO}${c}`),
];

export const seleccionDe = (ids: readonly string[]): Seleccion => ({
  noches: ids.filter((i) => i.startsWith(DE_NOCHE)).map((i) => i.slice(DE_NOCHE.length)),
  consumos: ids.filter((i) => i.startsWith(DE_CONSUMO)).map((i) => i.slice(DE_CONSUMO.length)),
});

/** Una casilla por noche y por consumo pendiente. */
export function opcionesDeLaEstadia(
  d: DiccionarioResuelto,
  estadia: EstadiaParaFacturar,
): readonly OpcionDelGrupo[] {
  return [
    ...estadia.pendientes.noches.map((n) => ({
      id: `${DE_NOCHE}${n.noche}`,
      etiqueta: dia(n.noche),
      nota: formatearImporte(n.importe),
    })),
    ...estadia.pendientes.consumos.map((c) => {
      const numero = estadia.numerosDeTicket[c.cargoId];
      return {
        id: `${DE_CONSUMO}${c.cargoId}`,
        etiqueta:
          numero === undefined
            ? formatearImporte(c.importe)
            : texto(d, "ventas.ticket.numero", { numero: String(numero) }),
        nota: numero === undefined ? undefined : formatearImporte(c.importe),
      };
    }),
  ];
}

export function vistaDeLaRevisionDeLaEstadia(
  d: DiccionarioResuelto,
  datos: Readonly<{
    estadia: EstadiaParaFacturar;
    cliente: ClienteEscrito;
    discriminaIva: boolean;
    puntos: readonly PuntoParaEmitir[];
    puntoElegido: string;
  }>,
): VistaDeLaRevision {
  const { estadia, discriminaIva } = datos;
  return {
    titulo: texto(d, "fiscal.pantalla.emitir_revisa_y_emiti"),
    cliente: clienteDeLaRevision(d, datos.cliente),
    renglones: {
      rotulo: texto(d, "fiscal.pantalla.rotulo_renglones"),
      filas: estadia.renglones.map((r, i) => ({
        id: i,
        descripcion: r.descripcion,
        cuenta: texto(d, "fiscal.pantalla.renglon_cuenta", {
          cantidad: formatearCantidadConUnidad(r.cantidad, null),
          precio: formatearImporte(r.precioUnitario),
        }),
        iva:
          discriminaIva && r.alicuota !== null
            ? nombreDeLaFila(d, r.alicuota, formatearAlicuota(r.alicuota))
            : null,
        importe: formatearImporte(r.importe),
      })),
      rotuloDelTotal: texto(d, "fiscal.pantalla.rotulo_total"),
      total: formatearImporte(estadia.total),
    },
    puntoDeVenta: puntoDeVentaDeLaRevision(d, datos.puntos, datos.puntoElegido),
    avisoDeAlicuota:
      (estadia.senaConOtraAlicuota ?? null) === null
        ? null
        : texto(d, "fiscal.pantalla.sena_con_otra_alicuota", {
            importe: formatearImporte(estadia.senaConOtraAlicuota as string),
          }),
    avisoDeSena:
      (estadia.senaConOtrosDatos ?? null) === null
        ? null
        : texto(
            d,
            estadia.senaARehacer === true
              ? "fiscal.pantalla.sena_a_rehacer"
              : "fiscal.pantalla.sena_con_otros_datos",
            {
              importe: formatearImporte(estadia.senaConOtrosDatos as string),
            },
          ),
  };
}
