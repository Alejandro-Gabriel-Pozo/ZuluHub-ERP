/** De dónde salen los textos de la cuenta del proveedor. */
export const DE_LA_FICHA = {
  decidio:
    "el dueño: textos de la cuenta del proveedor aprobados el 04/12/2026 (DEC-COM-057); lo reutilizado, ya aprobado en su pantalla",
  donde:
    "Pedernal-docs, ficha de pantalla FICHA-CP-2c.md y maqueta pago-a-cuenta-y-retenciones.html; arquitectura/decisiones/registro/DEC-COM-057.json",
};
export const USO = "apps/web/ui/plantillas/compras/cuenta/";
export const REUTILIZADO = {
  usos: [`${USO}textos-de-cuenta.ts`, "reutilizado de otra pantalla"],
  fuente: DE_LA_FICHA,
};
/** «¿Este pago es el del pedido…?» en «Pagar a cuenta». */
export const TEXTOS_DE_LA_PREGUNTA_DEL_PEDIDO = {
  "compras.pagos.es_el_del_pedido": { usos: [`${USO}textos-de-cuenta.ts`], fuente: DE_LA_FICHA },
  "compras.pagos.si": { usos: [`${USO}textos-de-cuenta.ts`], fuente: DE_LA_FICHA },
  "compras.pagos.no": { usos: [`${USO}textos-de-cuenta.ts`], fuente: DE_LA_FICHA },
};
