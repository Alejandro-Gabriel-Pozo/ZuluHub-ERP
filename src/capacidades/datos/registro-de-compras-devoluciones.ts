import type { DefinicionDeDato, Proposito } from "./tipos-de-datos";

/**
 * Los datos de «Devoluciones al proveedor» (Compras N4) del registro de datos (ver `registro.ts`), en su propio archivo (una línea en el registro por módulo, sin pisar a los demás): los campos de la hoja
 * «Devolver al proveedor» y el motivo de «Anular devolución». Quién los pone: gerente y administrador (`devoluciones_a_proveedor.registrar` y `.anular`, DEC-0712, SUPUESTO (DEC-0712) a confirmar por el dueño). Qué es
 * válido lo decide el servidor al guardar (la pantalla no copia ninguna regla): la cantidad es la de todo el módulo (`decimal.ts`), el motivo de la devolución es un valor activo de la lista del sistema de
 * motivos de rechazo (`MOTIVOS_DE_RECHAZO`: lo comprueba la base, 0084) y el motivo de la anulación es el de toda anulación de compras (`registrar-compra.ts`).
 */

const HOJA_DE_DEVOLVER =
  "apps/web/ui/plantillas/compras/devoluciones/PantallaDeDevolver.cliente.tsx";
const ANULAR_DEVOLUCION =
  "apps/web/ui/plantillas/compras/devoluciones/AnularDevolucion.cliente.tsx";
const REGISTRAR_DEVOLUCION = ["devoluciones_a_proveedor.registrar"] as const;
const REQUIERE_COMPRAS = { modulo: "compras", estadoDeEmpresa: ["ACTIVE"] } as const;

const DE_DEVOLVER = (para: string): Proposito => ({
  para,
  fuente:
    "Pedernal-docs, captura `10-ux-ui, captura compras-devolver-al-proveedor.png` (textos aprobados el 09/11/2026, `control.html`), `11-especificaciones/conceptos/devolucion-al-proveedor.md` §1 y `e9-compras-especificacion.md` §3.8; quién: gerente y administrador (`devoluciones_a_proveedor.registrar`, DEC-0712, a confirmar por el dueño); aceptada por delegación de pantallas (DEC-COM-020)",
});

export const DATOS_DE_COMPRAS_DEVOLUCIONES = {
  "devolucion-que-cubre-la-nota": {
    // Cuáles sirven (mismo proveedor, sin otra nota vigente) lo decide el servidor y la base al cargar la nota.
    ficha: "src/modulos/compras/casos-de-uso/notas-de-credito.ts",
    propositos: [
      {
        para: "Qué devoluciones de mercadería cubre la nota de crédito que se está cargando.",
        fuente:
          "Pedernal-docs, `11-especificaciones/decisiones-del-dueno-2026-11.md` filas 173 y 174; dueño 22/12/2026, hoja 5, pregunta 10 (DEC-COM-222); quién: gerente y administrador (`notas_de_credito_de_proveedor.registrar`)",
      },
    ],
    consumidores: ["apps/web/ui/plantillas/compras/notas/FormularioDeCargarNota.cliente.tsx"],
    ponerPor: ["notas_de_credito_de_proveedor.registrar"],
    requiere: REQUIERE_COMPRAS,
  },
  "proveedor-de-la-devolucion": {
    // Sin primitiva: es la elección de UN proveedor entre los del directorio; el servidor vuelve a validar que exista, sea de la empresa y tenga el rol (`PROVEEDOR_NO_ENCONTRADO`).
    ficha: "src/modulos/compras/casos-de-uso/devoluciones.ts",
    propositos: [
      DE_DEVOLVER(
        "Proveedor a quien se devuelve la mercadería, elegido buscando por nombre entre los proveedores del directorio.",
      ),
    ],
    consumidores: [HOJA_DE_DEVOLVER],
    ponerPor: REGISTRAR_DEVOLUCION,
    requiere: REQUIERE_COMPRAS,
  },
  "deposito-de-la-devolucion": {
    // El depósito sale de los depósitos activos de la sucursal que informa stock; el servidor vuelve a validar que sea de la sucursal, esté activo y en el alcance (`DEPOSITO_NO_ENCONTRADO`).
    ficha: "src/modulos/compras/casos-de-uso/devoluciones.ts",
    propositos: [
      DE_DEVOLVER(
        "Depósito de la sucursal (normal, cuarentena o rechazo) de donde sale la mercadería devuelta, solo cuando la sucursal tiene más de uno (con uno solo, sale de ahí sin preguntar).",
      ),
    ],
    consumidores: [HOJA_DE_DEVOLVER],
    ponerPor: REGISTRAR_DEVOLUCION,
    requiere: REQUIERE_COMPRAS,
  },
  "razon-de-devolucion-al-proveedor": {
    // Una lista, no dos: el motivo es un valor activo de la lista del sistema `MOTIVOS_DE_RECHAZO` (decisión del dueño del 16/11/2026, `0084_compras_devoluciones.sql`); la base lo comprueba al guardar y el servidor no acepta texto libre.
    ficha: "src/modulos/compras/dominio/devolucion.ts",
    propositos: [
      DE_DEVOLVER(
        "Motivo de la devolución: se elige de la lista del sistema de motivos de rechazo; obligatorio y sin texto libre.",
      ),
    ],
    consumidores: [HOJA_DE_DEVOLVER],
    ponerPor: REGISTRAR_DEVOLUCION,
    requiere: REQUIERE_COMPRAS,
  },
  "numero-del-remito-de-devolucion": {
    // El largo máximo vive UNA vez en el dominio (`LARGO_MAXIMO_DEL_REMITO_DE_DEVOLUCION`): la pantalla no lo copia y el servidor vuelve a validar el número.
    ficha: "src/modulos/compras/dominio/devolucion.ts",
    propositos: [
      DE_DEVOLVER(
        "Número del remito de devolución que acompaña la mercadería (opcional; si se escribe, va con su fecha).",
      ),
    ],
    consumidores: [HOJA_DE_DEVOLVER],
    ponerPor: REGISTRAR_DEVOLUCION,
    requiere: REQUIERE_COMPRAS,
  },
  "fecha-del-remito-de-devolucion": {
    ficha: "src/primitivas/tiempo/fecha-civil.ts",
    propositos: [
      DE_DEVOLVER(
        "Fecha impresa en el remito de devolución (opcional; si se escribe, va con su número).",
      ),
    ],
    consumidores: [HOJA_DE_DEVOLVER],
    ponerPor: REGISTRAR_DEVOLUCION,
    requiere: REQUIERE_COMPRAS,
  },
  "cantidad-a-devolver-al-proveedor": {
    // La cantidad es la misma de todo el módulo (hasta 4 decimales, mayor que cero, en la unidad base del producto): la regla vive UNA vez en `decimal.ts` y el servidor la vuelve a aplicar; el tope lo pone el control `stock.existencia_negativa`.
    ficha: "src/modulos/compras/dominio/decimal.ts",
    propositos: [
      DE_DEVOLVER(
        "Cuánto se devuelve de un producto que hay en el depósito, en la unidad base del producto; en blanco, no se devuelve.",
      ),
    ],
    consumidores: [HOJA_DE_DEVOLVER],
    ponerPor: REGISTRAR_DEVOLUCION,
    requiere: REQUIERE_COMPRAS,
  },
  "compra-de-origen-de-la-devolucion": {
    // Sin primitiva: es la elección de UNA línea de compra entre las que el servidor ofrece (confirmadas, del proveedor y la sucursal, con algo por devolver); opcional («Sin elegir» = sin origen). El servidor vuelve a
    // validar que la compra sea de la empresa y del proveedor, esté confirmada y que lo devuelto no pase de lo recibido (el disparador de 0084, `devolucion_excede_lo_recibido`).
    ficha: "src/modulos/compras/dominio/devolucion.ts",
    propositos: [
      {
        para: "De qué compra (y línea) viene el producto que se devuelve, entre las compras confirmadas del proveedor con algo por devolver; opcional. Con compra elegida, lo recibido de ella es el tope de lo que se puede devolver.",
        fuente:
          "Pedernal-docs, `11-especificaciones/conceptos/devolucion-al-proveedor.md` (la devolución sale de lo recibido) y respuesta escrita del dueño el 17/12/2026, «Decisiones para confirmar», punto D1: «sí, opción A» (elegir de qué compra viene, con lo recibido como tope; DEC-COM-191); quién: gerente y administrador (`devoluciones_a_proveedor.registrar`)",
      },
    ],
    consumidores: [HOJA_DE_DEVOLVER],
    ponerPor: REGISTRAR_DEVOLUCION,
    requiere: REQUIERE_COMPRAS,
  },
  "motivo-de-anulacion-de-devolucion": {
    // La regla del motivo (1 a 500 caracteres, de una línea, con una letra) vive UNA vez en el dominio: toda anulación de compras usa la misma `motivoDeAnulacionDesdeTexto`.
    ficha: "src/modulos/compras/dominio/registrar-compra.ts",
    propositos: [
      {
        para: "Motivo obligatorio de anular una devolución al proveedor; la mercadería vuelve al depósito con un registro espejo.",
        fuente:
          "Pedernal-docs, `11-especificaciones/e9-compras-especificacion.md` D-E9-5 (anulación espejo por origen) y `conceptos/devolucion-al-proveedor.md`; quién: gerente y administrador (`devoluciones_a_proveedor.anular`, DEC-0712, a confirmar por el dueño); aceptada por delegación de pantallas (DEC-COM-020)",
      },
    ],
    consumidores: [ANULAR_DEVOLUCION],
    ponerPor: ["devoluciones_a_proveedor.anular"],
    requiere: REQUIERE_COMPRAS,
  },
} as const satisfies Readonly<Record<string, DefinicionDeDato>>;
