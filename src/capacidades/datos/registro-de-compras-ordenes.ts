import type { DefinicionDeDato, Proposito } from "./tipos-de-datos";

/**
 * Los datos de «Nueva orden» de compra (N4) del registro de datos (ver `registro.ts`), en su propio archivo (una línea en el registro por módulo, sin pisar a los demás): proveedor, sucursal de destino, entrega
 * prevista, producto, cantidad y precio de cada línea, y el motivo de anular. Los pone quien crea o anula órdenes (`ordenes_de_compra.crear` y `ordenes_de_compra.anular`, gerente y administrador). Las reglas de cada
 * valor viven UNA vez, en su primitiva o en el caso de uso; la pantalla no copia ninguna: manda lo escrito y el servidor decide.
 */

const REQUIERE_COMPRAS = { modulo: "compras", estadoDeEmpresa: ["ACTIVE"] } as const;
const PANTALLA_DE_NUEVA_ORDEN =
  "apps/web/ui/plantillas/compras/ordenes/PantallaDeNuevaOrden.cliente.tsx";
const ACCIONES_DE_LA_ORDEN = "apps/web/ui/plantillas/compras/ordenes/AccionesDeLaOrden.cliente.tsx";
const CREAR_ORDEN = ["ordenes_de_compra.crear"] as const;

const FUENTE_DE_LA_ORDEN =
  "Pedernal-docs, maqueta `10-ux-ui/prototipos-gastronomia/orden.html` (aprobada por el dueño el 09/11/2026, ajustada el 18/11/2026, fila 285) y ficha `11-especificaciones/conceptos/orden-de-compra.md`; quién: gerente y administrador (`ordenes_de_compra.crear` y `ordenes_de_compra.anular`, decisión del dueño del 16/11/2026); aceptada por delegación de pantallas (fila 174)";
const DE_LA_ORDEN = (para: string): Proposito => ({ para, fuente: FUENTE_DE_LA_ORDEN });

export const DATOS_DE_COMPRAS_ORDENES = {
  "proveedor-de-la-orden": {
    // Sin primitiva: es la elección de UN proveedor entre los del directorio; el servidor vuelve a validar que exista, sea de la empresa y tenga el rol (`PROVEEDOR_NO_ENCONTRADO`).
    ficha: "src/modulos/compras/casos-de-uso/ordenes.ts",
    propositos: [
      DE_LA_ORDEN(
        "Proveedor al que se le pide la orden, elegido buscando por nombre entre los proveedores del directorio.",
      ),
    ],
    consumidores: [PANTALLA_DE_NUEVA_ORDEN],
    ponerPor: CREAR_ORDEN,
    requiere: REQUIERE_COMPRAS,
  },
  "sucursal-de-destino-de-la-orden": {
    // Sin primitiva: es la elección de UNA sucursal abierta de las que la persona puede elegir; el servidor vuelve a validar que exista, esté activa y en su alcance. Sin elegir, la orden no tiene destino (nunca «todas»).
    ficha: "src/modulos/compras/casos-de-uso/ordenes.ts",
    propositos: [
      DE_LA_ORDEN(
        "Sucursal adonde se pide que llegue la mercadería (opcional); viene elegida la sucursal con la que se trabaja en este dispositivo.",
      ),
    ],
    consumidores: [PANTALLA_DE_NUEVA_ORDEN],
    ponerPor: CREAR_ORDEN,
    requiere: REQUIERE_COMPRAS,
  },
  "entrega-prevista-de-la-orden": {
    ficha: "src/primitivas/tiempo/fecha-civil.ts",
    propositos: [
      DE_LA_ORDEN(
        "Fecha en que se espera la mercadería (opcional); no puede ser anterior al día en que se pide, lo decide el servidor al pedir.",
      ),
    ],
    consumidores: [PANTALLA_DE_NUEVA_ORDEN],
    ponerPor: CREAR_ORDEN,
    requiere: REQUIERE_COMPRAS,
  },
  "producto-de-la-orden": {
    // Sin primitiva: es la elección de UN producto entre los que el servidor ofrece para comprar (`productosParaComprar`); la pantalla solo manda el id y el servidor vuelve a validar que sea de la empresa y comprable.
    ficha: "src/modulos/compras/casos-de-uso/lectura-para-comprar.ts",
    propositos: [
      DE_LA_ORDEN(
        "Producto de cada línea de la orden, elegido buscando por nombre entre los productos que el servidor ofrece para comprar (la unidad base sale de ese producto).",
      ),
    ],
    consumidores: [PANTALLA_DE_NUEVA_ORDEN],
    ponerPor: CREAR_ORDEN,
    requiere: REQUIERE_COMPRAS,
  },
  "cantidad-pedida-de-la-orden": {
    ficha: "src/primitivas/cantidad/cantidad.ts",
    propositos: [
      DE_LA_ORDEN(
        "Cantidad que se pide de un producto, en la unidad base del producto (mayor que cero, lo decide el servidor).",
      ),
    ],
    consumidores: [PANTALLA_DE_NUEVA_ORDEN],
    ponerPor: CREAR_ORDEN,
    requiere: REQUIERE_COMPRAS,
  },
  "precio-pedido-de-la-orden": {
    ficha: "src/primitivas/dinero/importe.ts",
    propositos: [
      DE_LA_ORDEN(
        "Precio por unidad base que se acuerda con el proveedor, en pesos (opcional: vacío es «Sin precio», nunca cero).",
      ),
    ],
    consumidores: [PANTALLA_DE_NUEVA_ORDEN],
    ponerPor: CREAR_ORDEN,
    requiere: REQUIERE_COMPRAS,
  },
  "motivo-de-anulacion-de-la-orden": {
    ficha: "src/modulos/compras/dominio/registrar-compra.ts",
    propositos: [
      DE_LA_ORDEN(
        "Motivo obligatorio de anular una orden en borrador o pedida (no se anula una con recepciones vigentes).",
      ),
    ],
    consumidores: [ACCIONES_DE_LA_ORDEN],
    ponerPor: ["ordenes_de_compra.anular"],
    requiere: REQUIERE_COMPRAS,
  },
} as const satisfies Readonly<Record<string, DefinicionDeDato>>;
