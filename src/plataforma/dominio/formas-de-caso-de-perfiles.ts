/** Los dos tipos de campo de un caso que llega por archivo: obligatorio u opcional (ver `pedido-de-caso.ts`). */
export const req = <T extends string>(tipo: T) => ({ tipo, opcional: false }) as const;
export const opc = <T extends string>(tipo: T) => ({ tipo, opcional: true }) as const;

/** La forma de los casos de perfiles de rubro (0450); `pedido-de-caso.ts` las suma a su lista cerrada. */
export const FORMAS_DE_PERFILES = {
  publicarPerfilDeRubro: {
    claveDeIdempotencia: req("clave"),
    codigo: req("texto"),
    nombre: req("texto"),
    vocabulario: req("mapaDeTextos"),
    modulos: req("listaDeTextos"),
    motivo: req("motivo"),
    numeroEsperado: req("numeroONulo"),
  },
  asignarPerfilesDeEmpresa: {
    claveDeIdempotencia: req("clave"),
    empresaId: req("id"),
    perfiles: req("listaDeTextos"),
    motivo: req("motivo"),
    numeroEsperado: req("numeroONulo"),
  },
} as const;
