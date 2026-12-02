/**
 * CONTRATO de la LECTURA de la solapa «Opciones» del administrador (maqueta aprobada por el dueño el 02/12/2026): lo que la pantalla necesita para dibujar la lista y «Editar grupo»,
 * ya armado por el servidor (la pantalla no calcula nada). Acción `productos.ver`, alcance de la empresa del contexto. «Lleva receta» y «Se usa en N platos» son SOLO LECTURA y se
 * derivan: nadie los escribe.
 */
export type FichaParaEditar = Readonly<{
  id: string;
  descripcion: string;
  activa: boolean;
  /** Se manda de vuelta como `fichaVersion` al guardar (detecta que otra persona cambió la misma ficha). */
  version: number;
  /** Cuántas opciones (de cualquier plato de la empresa) la usan, incluida ésta. */
  usos: number;
}>;

export type OpcionParaEditar = Readonly<{
  id: string;
  nombre: string;
  recargo: string;
  factorDeTamano: string;
  orden: number;
  activa: boolean;
  /** Derivado: la versión vigente de la opción tiene consumo cargado. */
  llevaReceta: boolean;
  /** La descripción compartida de la opción; `null` si no tiene ficha. */
  ficha: FichaParaEditar | null;
}>;

export type GrupoParaEditar = Readonly<{
  id: string;
  clase: "VARIANTE" | "INCLUIDA" | "ADICIONAL";
  esTamano: boolean;
  nombre: string;
  esObligatorio: boolean;
  admiteVarias: boolean;
  seMuestraEnCarta: boolean;
  /** Siempre `false` en un grupo de tamaño. */
  apareceEnLaGuia: boolean;
  orden: number;
  activo: boolean;
  opciones: readonly OpcionParaEditar[];
}>;

export type OpcionesParaLaPantalla = Readonly<{
  productoId: string;
  /** La `versionDeOpciones` del producto: se manda de vuelta como `versionDeOpcionesEsperada` al guardar. */
  versionDeOpciones: number;
  grupos: readonly GrupoParaEditar[];
}>;
