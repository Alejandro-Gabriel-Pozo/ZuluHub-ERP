import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";

/** La sección «Tipos de la empresa» de «Tipos de habitación», lo que cada tipo de sucursal dice de su asignación y el selector de la ventana «Editar tipo» (maqueta «Tarifas», DEC-RES-080). */

/** Un tipo de la empresa activo, como lo entrega la composición. */
export type TipoDeEmpresaDeLaLista = Readonly<{ id: string; nombre: string; version: number }>;

export type SelectorDeTipoDeEmpresa = Readonly<{
  etiqueta: string;
  sinAsignar: string;
  valor: string;
  opciones: readonly Readonly<{ valor: string; etiqueta: string }>[];
}>;

export type SeccionDeTiposDeEmpresa = Readonly<{
  titulo: string;
  agregar: Readonly<{ texto: string }> | null;
  tituloDeEditar: string;
  filas: readonly Readonly<{
    id: string;
    version: number;
    nombre: string;
    editar: Readonly<{ texto: string }> | null;
    baja: Readonly<{ texto: string }> | null;
  }>[];
}>;

export function armarLosTiposDeEmpresa(
  tipos: readonly TipoDeEmpresaDeLaLista[],
  ofertas: Readonly<{ editarTiposDeEmpresa?: boolean | undefined }>,
  d: DiccionarioResuelto = {},
) {
  const nombres = new Map(tipos.map((t) => [t.id, t.nombre]));
  const gestiona = ofertas.editarTiposDeEmpresa === true;
  const seccion: SeccionDeTiposDeEmpresa = {
    titulo: texto(d, "reservas.tipos_de_empresa.titulo"),
    agregar: gestiona ? { texto: texto(d, "reservas.tipos_de_empresa.agregar") } : null,
    tituloDeEditar: texto(d, "reservas.tipos_de_empresa.editar"),
    filas: tipos.map((t) => ({
      id: t.id,
      version: t.version,
      nombre: t.nombre,
      editar: gestiona ? { texto: texto(d, "catalogo.accion.editar") } : null,
      baja: gestiona ? { texto: texto(d, "reservas.habitaciones.dar_de_baja") } : null,
    })),
  };
  return {
    seccion,
    linea: (id: string | null): string => {
      const nombre = id === null ? undefined : nombres.get(id);
      return nombre === undefined
        ? texto(d, "reservas.tipos_de_empresa.sin_asignar")
        : texto(d, "reservas.tipos_de_empresa.asignado", { tipo: nombre });
    },
    selector: (actual: string | null): SelectorDeTipoDeEmpresa | null =>
      tipos.length === 0
        ? null
        : {
            etiqueta: texto(d, "reservas.tipos_de_empresa.campo"),
            sinAsignar: texto(d, "reservas.tipos_de_empresa.sin_asignar"),
            valor: actual ?? "",
            opciones: tipos.map((t) => ({ valor: t.id, etiqueta: t.nombre })),
          },
  };
}
