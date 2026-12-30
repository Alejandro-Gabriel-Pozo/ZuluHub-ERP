import type { ClaveDeInterruptor } from "../../../../../src/capacidades/planes/interruptores-del-negocio";
import type { ClaveDeTexto } from "../../../../../src/capacidades/vocabulario/catalogo";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";

/** Cómo se llama cada función en la pantalla. Una función nueva no compila sin su texto. */
const TITULO: Readonly<Record<ClaveDeInterruptor, ClaveDeTexto>> = {
  cobro_de_senas: "configuracion.cobro_de_senas",
};

export type FuncionArmada = Readonly<{
  clave: ClaveDeInterruptor;
  titulo: string;
  estado: string;
  encendida: boolean;
  boton: string;
  /** Con lo que se la enviaría: lo contrario de como está, y el número que se leyó. */
  cambio: Readonly<{ encendido: boolean; numeroVisto: number }>;
  /** El plan no la incluye: se lo dice, y encender queda apagado (apagar se puede siempre). */
  nota: string | null;
  bloqueada: boolean;
}>;

/** Lo que la pantalla necesita saber de cada función. */
type FuncionLeida = Readonly<{
  clave: ClaveDeInterruptor;
  incluida: boolean;
  encendida: boolean;
  numero: number;
}>;

export function armarLasFunciones(lista: readonly FuncionLeida[]): readonly FuncionArmada[] {
  return lista.map((f) => ({
    clave: f.clave,
    titulo: texto({}, TITULO[f.clave]),
    estado: texto({}, f.encendida ? "configuracion.encendido" : "configuracion.apagado"),
    encendida: f.encendida,
    boton: texto({}, f.encendida ? "configuracion.apagar" : "configuracion.encender"),
    cambio: { encendido: !f.encendida, numeroVisto: f.numero },
    nota: f.incluida ? null : texto({}, "error.funcion_no_incluida"),
    bloqueada: !f.incluida && !f.encendida,
  }));
}
