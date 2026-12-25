import type { FuenteDeTexto } from "./tipos-de-ficha-de-reservas";

/** Lo que la sección «Tipos de la empresa» suma a la ficha de «Tipos de habitación» (`ficha-de-reservas.ts`): sus botones y sus textos. */
const USO_DEL_MODELO = "modelo de la sección (modelo-de-tipos-de-empresa.ts)";
const USO_DEL_SERVIDOR = "error del servidor";
const TIPOS_DE_EMPRESA: FuenteDeTexto = {
  decidio:
    "el dueño, según lo transmitido por Padre el 23/12/2026 («Los textos estan bien, son lo más claro y generico...»; DEC-RES-084, por asentar)",
  donde:
    "Pedernal-docs: por asentar; la maqueta «Tarifas» y arquitectura/decisiones/registro/DEC-RES-084.json del repositorio de código",
};
const AVISO_DE_TIPO_AJENO: FuenteDeTexto = {
  decidio: "el dueño, hoja 12 (25/12/2026), transmitido por Padre",
  donde:
    "Pedernal-docs: por asentar; arquitectura/decisiones/registro/DEC-RES-086.json del repositorio de código",
};
export const BOTONES_DE_TIPOS_DE_EMPRESA = [
  {
    id: "agregar-tipo-de-empresa",
    texto: "reservas.tipos_de_empresa.agregar",
    hace: { envia: "tipos_de_empresa.editar" },
    sinPermiso: "AUSENTE",
  },
  {
    id: "editar-tipo-de-empresa",
    texto: "catalogo.accion.editar",
    hace: { envia: "tipos_de_empresa.editar" },
    sinPermiso: "AUSENTE",
  },
  {
    id: "dar-de-baja-tipo-de-empresa",
    texto: "reservas.habitaciones.dar_de_baja",
    hace: { envia: "tipos_de_empresa.editar" },
    sinPermiso: "AUSENTE",
  },
] as const;

export const TEXTOS_DE_LA_FICHA_DE_TIPOS_DE_EMPRESA = {
  "catalogo.accion.editar": { usos: [USO_DEL_MODELO], fuente: TIPOS_DE_EMPRESA },
  "reservas.habitaciones.dar_de_baja": { usos: [USO_DEL_MODELO], fuente: TIPOS_DE_EMPRESA },
  "reservas.error.tipo_de_empresa_ya_existe": {
    usos: [`${USO_DEL_SERVIDOR} (nombre de tipo de la empresa repetido)`],
    fuente: TIPOS_DE_EMPRESA,
  },
  "reservas.error.tipo_de_empresa_en_la_sucursal": {
    usos: [`${USO_DEL_SERVIDOR} (tipo de la empresa ya usado en la sucursal)`],
    fuente: TIPOS_DE_EMPRESA,
  },
  "reservas.error.tipo_de_empresa_en_uso": {
    usos: [`${USO_DEL_SERVIDOR} (baja de un tipo de la empresa en uso)`],
    fuente: TIPOS_DE_EMPRESA,
  },
  "reservas.error.tipo_con_precios_compartidos": {
    usos: [`${USO_DEL_SERVIDOR} (reasignar un tipo con precios en una tarifa compartida)`],
    fuente: TIPOS_DE_EMPRESA,
  },
  "reservas.error.tipo_de_empresa_ajeno": {
    usos: [`${USO_DEL_SERVIDOR} (renombrar o dar de baja un tipo que usa una sucursal ajena)`],
    fuente: AVISO_DE_TIPO_AJENO,
  },
  "reservas.tipos_de_empresa.titulo": { usos: [USO_DEL_MODELO], fuente: TIPOS_DE_EMPRESA },
  "reservas.tipos_de_empresa.agregar": { usos: [USO_DEL_MODELO], fuente: TIPOS_DE_EMPRESA },
  "reservas.tipos_de_empresa.editar": { usos: [USO_DEL_MODELO], fuente: TIPOS_DE_EMPRESA },
  "reservas.tipos_de_empresa.campo": { usos: [USO_DEL_MODELO], fuente: TIPOS_DE_EMPRESA },
  "reservas.tipos_de_empresa.asignado": { usos: [USO_DEL_MODELO], fuente: TIPOS_DE_EMPRESA },
  "reservas.tipos_de_empresa.sin_asignar": { usos: [USO_DEL_MODELO], fuente: TIPOS_DE_EMPRESA },
} as const;
