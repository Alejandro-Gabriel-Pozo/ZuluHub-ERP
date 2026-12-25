import type { FuenteDeTexto } from "./uso-y-fuente-de-texto";

/** La lista de tipos de la empresa (plan B' de Tarifas, B1; maqueta «Tarifas»): DEC-RES-084. */
const DE_TIPOS_DE_EMPRESA: FuenteDeTexto = { decision: "DEC-RES-084" };
const deEmpresa = (porDefecto: string) =>
  ({ porDefecto, usos: ["DE_FICHA"], fuente: DE_TIPOS_DE_EMPRESA }) as const;

export const TEXTOS_DE_TIPOS_DE_EMPRESA = {
  "reservas.tipos_de_empresa.titulo": deEmpresa("Tipos de la empresa"),
  "reservas.tipos_de_empresa.agregar": deEmpresa("Agregar tipo de la empresa"),
  "reservas.tipos_de_empresa.editar": deEmpresa("Editar tipo de la empresa"),
  "reservas.tipos_de_empresa.campo": deEmpresa("Tipo de la empresa"),
  "reservas.tipos_de_empresa.asignado": {
    ...deEmpresa("Tipo de la empresa: {tipo}"),
    marcadores: ["tipo"],
  },
  "reservas.tipos_de_empresa.sin_asignar": deEmpresa("Sin tipo de la empresa"),
  "reservas.error.tipo_de_empresa_ya_existe": deEmpresa(
    "Ya hay un tipo de la empresa con ese nombre.",
  ),
  "reservas.error.tipo_de_empresa_en_la_sucursal": deEmpresa(
    "Otro tipo de esta sucursal ya usa ese tipo de la empresa.",
  ),
  "reservas.error.tipo_de_empresa_en_uso": deEmpresa("Hay sucursales que usan este tipo."),
  "reservas.error.tipo_con_precios_compartidos": deEmpresa(
    "Este tipo tiene precios en una tarifa compartida.",
  ),
  // Renombrar o dar de baja un tipo que usa una sucursal fuera del alcance: dice a quién pedírselo (DEC-RES-086, texto del dueño).
  "reservas.error.tipo_de_empresa_ajeno": {
    ...deEmpresa(
      "Este tipo lo usan sucursales que no tenés a cargo. Pedíselo a alguien con acceso a todas las sucursales y permiso para editar los tipos.",
    ),
    largoMaximo: 160,
    fuente: { decision: "DEC-RES-086" },
  },
} as const;
