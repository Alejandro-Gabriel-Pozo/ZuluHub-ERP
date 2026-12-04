import type { EmpresaId } from "../../../primitivas/identificadores/marca";

/** Un rubro de gasto tal como lo necesita Caja: nada más que si existe en la empresa y si sigue activo. */
type RubroParaCaja = Readonly<{ id: string; activo: boolean }>;

/**
 * Lo único que Caja sabe de los rubros de gasto (GS-CAJA; dueño, 04/12/2026): si el rubro existe en la empresa y está activo. Caja NO importa Compras: declara este puerto y lo implementa la
 * composición con el repositorio de rubros (como Compras consume `egresoDeCaja`). Es una lectura que además BLOQUEA el rubro en modo compartido (`FOR SHARE`): quien lo usa en una salida a la vez
 * que otra sesión lo desactiva se serializa con ella, y nunca queda una salida con un rubro desactivado. `null`: no existe o es de otra empresa (la lectura va filtrada por la empresa).
 */
export interface RubrosParaCaja {
  tomarCompartido(empresa: EmpresaId, id: string): Promise<RubroParaCaja | null>;
}
