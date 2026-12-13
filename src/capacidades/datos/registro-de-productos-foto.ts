import type { DefinicionDeDato } from "./tipos-de-datos";

/**
 * La foto de un producto en la carta en línea (DEC-CAT-044), en su propio archivo para que `registro-de-productos.ts` no pase el tope de líneas por archivo
 * (mismo motivo que separa `registro-de-compras-cuenta.ts` de `registro-de-compras.ts`): solo cambia la ubicación, ningún dato ni consumidor. `registro.ts` los junta con el resto.
 */

const FICHA_DE_PRODUCTO = "apps/web/ui/plantillas/catalogo/FormularioDeFichaDeProducto.cliente.tsx";
const REQUIERE_CATALOGO = { modulo: "catalogo", estadoDeEmpresa: ["ACTIVE"] } as const;
const FUENTE =
  "DEC-CAT-044: maqueta aprobada el 11/12/2026 (artifact 2BAMQKgAeMMJvrpFQg2uZy) y decisión de Cloudinary del dueño el 12/12/2026";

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
    consumidores: [FICHA_DE_PRODUCTO],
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
    consumidores: [FICHA_DE_PRODUCTO],
    ponerPor: ["productos.editar"],
    requiere: REQUIERE_CATALOGO,
  },
} as const satisfies Readonly<Record<string, DefinicionDeDato>>;
