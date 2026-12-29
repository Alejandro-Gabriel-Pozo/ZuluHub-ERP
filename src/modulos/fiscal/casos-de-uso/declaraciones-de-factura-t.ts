import type { DeclaracionDeCasoDeUso } from "../../../capacidades/permisos/declaracion";

/**
 * La factura T de una estadía (0302) y la acción que exige cada caso. Viven en `composicion/factura-t-de-estadia.ts` (cruzan reservas y las ventas cargadas), que lee la acción de acá:
 * vincularla es facturar esas noches; quitarla tiene su propio permiso.
 */
export const DECLARACIONES_DE_FACTURA_T = {
  vincularFacturaT: {
    accion: "comprobantes.emitir",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: "test/integracion/facturacion-factura-t-de-estadia.test.ts",
        it: "vincular deja las noches facturadas y auditadas; repetir es el mismo vínculo y esas noches no se facturan en B",
      },
    },
  },
  quitarFacturaT: {
    accion: "comprobantes.quitar_factura_t",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: "test/integracion/facturacion-factura-t-de-estadia.test.ts",
        it: "«Quitar»: solo gerente o administrador, sin borrar, una sola vez aunque sea a la vez; después las noches se facturan en B",
      },
    },
  },
} as const satisfies Record<string, DeclaracionDeCasoDeUso>;
