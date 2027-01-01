import type { ClaveDeInterruptor } from "../../../../../src/capacidades/planes/interruptores-del-negocio";
import type { ClaveDeTexto } from "../../../../../src/capacidades/vocabulario/catalogo";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";

/** Cómo se llama cada función en la pantalla. Una función nueva no compila sin su texto. */
const TITULO: Readonly<Record<ClaveDeInterruptor, ClaveDeTexto>> = {
  cobro_de_senas: "configuracion.cobro_de_senas",
  facturar_antes_de_cobrar: "configuracion.facturar_antes_de_cobrar",
  conteo_ciego: "configuracion.conteo_ciego",
  limpieza_de_habitaciones: "configuracion.limpieza_de_habitaciones",
};

export type FuncionArmada = Readonly<{
  clave: ClaveDeInterruptor;
  titulo: string;
  estado: string;
  encendida: boolean;
  boton: string;
  /** Con lo que se la enviaría: lo contrario de como está, y el número que se leyó. */
  cambio: Readonly<{ encendido: boolean; numeroVisto: number }>;
  /** El plan no la incluye: se la muestra apagada, se lo dice y no se puede encender. */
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
  return lista.map((f) => {
    // Sin el plan no rige, esté como esté el interruptor.
    const encendida = f.incluida && f.encendida;
    return {
      clave: f.clave,
      titulo: texto({}, TITULO[f.clave]),
      estado: texto({}, encendida ? "configuracion.encendido" : "configuracion.apagado"),
      encendida,
      boton: texto({}, encendida ? "configuracion.apagar" : "configuracion.encender"),
      cambio: { encendido: !encendida, numeroVisto: f.numero },
      nota: f.incluida ? null : texto({}, "error.funcion_no_incluida"),
      bloqueada: !f.incluida,
    };
  });
}
