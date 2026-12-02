import type { ClaveDeTexto } from "../vocabulario/catalogo";

/**
 * Los textos de la capacidad operativa que usa la ficha de la mesa (dueño, 02/12/2026: «Sí, corregir comensales; aprobado»; DEC-SAL-011), en su propio archivo para que `ficha-de-la-mesa.ts` no pase del
 * tope de líneas. Los comprueba `test/web/ficha-de-la-mesa.test.ts` junto con el resto de la ficha.
 */
const CAPACIDAD_APROBADA = {
  decidio:
    "el dueño, 02/12/2026 («Sí, corregir comensales; aprobado»: aprobó la maqueta, el plan y los textos de la capacidad operativa del salón; DEC-SAL-011)",
  donde:
    "Pedernal-docs: la decisión del 02/12/2026 (capacidad operativa del salón; por asentar en 11-especificaciones/decisiones-del-dueno-2026-11.md) y arquitectura/decisiones/registro/DEC-SAL-011.json del repositorio de código",
} as const;
const USO_DE_UNIR = "HojaDeUnir.cliente.tsx";
const USOS_DE_COMENSALES = [
  "AbrirLaMesa.cliente.tsx",
  "ComensalesDeLaCuenta.cliente.tsx",
  USO_DE_UNIR,
] as const;

export const TEXTOS_DE_CAPACIDAD = {
  "salon.texto.admin_guardar": {
    usos: ["ComensalesDeLaCuenta.cliente.tsx (corregir los comensales)"],
    fuente: CAPACIDAD_APROBADA,
  },
  "salon.texto.capacidad_comensales": { usos: USOS_DE_COMENSALES, fuente: CAPACIDAD_APROBADA },
  "salon.texto.capacidad_sillas": { usos: [USO_DE_UNIR], fuente: CAPACIDAD_APROBADA },
  "salon.texto.capacidad_hay_mas_comensales_que_sillas": {
    usos: USOS_DE_COMENSALES,
    fuente: CAPACIDAD_APROBADA,
  },
  "salon.texto.no_hay_un_servicio_abierto": {
    usos: ["error del servidor (SALON_SERVICIO_NO_ABIERTO) al tomar pedido y al agregar"],
    fuente: CAPACIDAD_APROBADA,
  },
} as const satisfies Partial<
  Record<ClaveDeTexto, { usos: readonly string[]; fuente: { decidio: string; donde: string } }>
>;
