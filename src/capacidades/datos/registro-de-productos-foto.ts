import type { DefinicionDeDato } from "./tipos-de-datos";

/**
 * La foto de un producto en la carta en línea (DEC-CAT-044), en su propio archivo para que `registro-de-productos.ts` no pase el tope de líneas por archivo
 * (mismo motivo que separa `registro-de-compras-cuenta.ts` de `registro-de-compras.ts`): solo cambia la ubicación, ningún dato ni consumidor. `registro.ts` los junta con el resto.
 */

const FICHA_DE_PRODUCTO = "apps/web/ui/plantillas/catalogo/FormularioDeFichaDeProducto.cliente.tsx";
/** La hoja del plato en «Carta en línea» (DEC-CAT-048): los mismos dos campos, con el mismo caso de uso. */
const HOJA_DEL_PLATO = "apps/web/ui/plantillas/carta/HojaDelPlato.cliente.tsx";
const REQUIERE_CATALOGO = { modulo: "catalogo", estadoDeEmpresa: ["ACTIVE"] } as const;
const FUENTE =
  "Pedernal-docs/11-especificaciones/decisiones-del-dueno-2026-12.md (maqueta aprobada el 11/12/2026 y decisión de Cloudinary del dueño el 12/12/2026); arquitectura/decisiones/registro/DEC-CAT-044.json";

export const DATOS_DE_PRODUCTOS_FOTO = {
  // La misma primitiva que el logo y la portada de la carta (dirección de Cloudinary, en PARTES, sin subir archivos).
  "foto-de-producto": {
    ficha: "src/capacidades/activos/direccion-externa.ts",
    propositos: [
      {
        para: "Foto de un producto en la carta en línea; vacío: sin foto (fila de solo texto, como hoy).",
        fuente: FUENTE,
      },
    ],
    consumidores: [FICHA_DE_PRODUCTO, HOJA_DEL_PLATO],
    ponerPor: ["productos.editar"],
    requiere: REQUIERE_CATALOGO,
  },
  // Sin primitiva de texto: es un sí o un no del dominio del catálogo (`FichaValida.fotoVisible`).
  "foto-visible-de-producto": {
    ficha: "src/modulos/catalogo/dominio/producto.ts",
    propositos: [
      {
        para: "Si la foto se muestra en la carta, aparte de «Ocultar» del producto; tildado por defecto al cargarla.",
        fuente: FUENTE,
      },
    ],
    consumidores: [FICHA_DE_PRODUCTO, HOJA_DEL_PLATO],
    ponerPor: ["productos.editar"],
    requiere: REQUIERE_CATALOGO,
  },
} as const satisfies Readonly<Record<string, DefinicionDeDato>>;
