import { DEL_REEMPLAZO as R } from "./del-reemplazo-de-compras";
import { REGISTRAR_UN_GASTO } from "./del-gasto-de-compras";
import type { DefinicionDeDato, Proposito } from "./tipos-de-datos";

/**
 * El motivo de la diferencia con el total del papel (COM-02b, DEC-COM-175) del registro de datos (ver `registro.ts`), en su propio archivo: el de la factura está en su tope de líneas. Un solo dato y un solo componente de campo para las cinco
 * pantallas que cargan un comprobante del proveedor; la regla del motivo vive una vez en el dominio y que corresponda (la diferencia pasa de $ 1 por alícuota) lo decide el servidor al guardar.
 */

// Los permisos de cada carga (los mismos de `registro-de-compras-factura-y-pago.ts`: un fragmento no importa a otro).
const REGISTRAR_COMPRA_CON_FACTURA = [
  "recepciones.registrar",
  "comprobantes_de_proveedor.registrar",
] as const;
const REGISTRAR_UNA_NOTA = [
  "notas_de_credito_de_proveedor.registrar",
  "notas_de_debito_de_proveedor.registrar",
] as const;
const REQUIERE_COMPRAS = { modulo: "compras", estadoDeEmpresa: ["ACTIVE"] } as const;

const CAMPO_DEL_MOTIVO_DE_LA_DIFERENCIA =
  "apps/web/ui/plantillas/compras/CampoDelMotivoDeLaDiferencia.cliente.tsx";
const DE_LA_DIFERENCIA = (para: string): Proposito => ({
  para,
  fuente:
    "Decisión del dueño del 07/12/2026 (DEC-COM-175; el tope y el texto del error, DEC-COM-120 a DEC-COM-122) y maqueta `compras-motivo-de-la-diferencia.html` (aprobada el 07/12/2026); brief `PR-COM-02b-motivo-de-la-diferencia-en-pantalla.md` de Compras; quién: los mismos permisos de cada carga (comprobantes_de_proveedor.registrar, reemplazar y las notas)",
});

const QUIEN_CARGA = [
  ...REGISTRAR_COMPRA_CON_FACTURA,
  ...R.accion,
  ...REGISTRAR_UNA_NOTA,
  ...REGISTRAR_UN_GASTO,
] as const;
const CAMPOS_DEL_IVA_IMPRESO = "apps/web/ui/plantillas/compras/CamposDelIvaImpreso.cliente.tsx";
const DEL_IVA_IMPRESO = (para: string): Proposito => ({
  para,
  fuente:
    "Decisión del dueño (acta A-68 en `arquitectura/decisiones/autorizaciones-del-dueno.md`, DEC-COM-290); quién: los mismos permisos de cada carga de un comprobante del proveedor",
});

export const DATOS_DE_COMPRAS_MOTIVO = {
  "motivo-de-la-diferencia": {
    // La regla del motivo vive UNA vez en el dominio; que corresponda (pasa de $ 1 por alícuota) lo decide el servidor. Un componente de campo para las cinco pantallas.
    ficha: "src/modulos/compras/dominio/diferencia-del-total.ts",
    propositos: [
      DE_LA_DIFERENCIA(
        "Motivo de la diferencia entre el total del papel y el calculado en la factura de «Nueva compra»; solo se pide cuando pasa de $ 1 por alícuota y queda con quién y cuándo.",
      ),
      DE_LA_DIFERENCIA(
        "Motivo de la diferencia entre el total del papel y el calculado en «Cargar factura»; solo se pide cuando pasa de $ 1 por alícuota y queda con quién y cuándo.",
      ),
      DE_LA_DIFERENCIA(
        "Motivo de la diferencia entre el total del papel y el calculado en la factura nueva de «Reemplazar factura» (no es el motivo del reemplazo); solo se pide cuando pasa de $ 1 por alícuota.",
      ),
      DE_LA_DIFERENCIA(
        "Motivo de la diferencia entre el total del papel y el calculado en la factura de un gasto; solo se pide cuando pasa de $ 1 por alícuota y queda con quién y cuándo.",
      ),
      DE_LA_DIFERENCIA(
        "Motivo de la diferencia entre el total de la nota del proveedor y la suma de sus importes; aparece cuando el servidor lo pide al guardar y queda con quién y cuándo.",
      ),
    ],
    consumidores: [CAMPO_DEL_MOTIVO_DE_LA_DIFERENCIA],
    ponerPor: [
      ...REGISTRAR_COMPRA_CON_FACTURA,
      ...R.accion,
      ...REGISTRAR_UNA_NOTA,
      ...REGISTRAR_UN_GASTO,
    ],
    requiere: REQUIERE_COMPRAS,
  },
  "iva-impreso-de-factura": {
    // Qué es válido (no negativo, de una alícuota presente), la tolerancia y el crédito computable viven en el dominio.
    ficha: "src/modulos/compras/dominio/iva-impreso.ts",
    propositos: [
      DEL_IVA_IMPRESO(
        "El IVA de una alícuota tal como está impreso en la factura, el gasto o la nota del proveedor; opcional.",
      ),
    ],
    consumidores: [CAMPOS_DEL_IVA_IMPRESO],
    ponerPor: QUIEN_CARGA,
    requiere: REQUIERE_COMPRAS,
  },
  "motivo-de-iva-impreso": {
    ficha: "src/modulos/compras/dominio/iva-impreso.ts",
    propositos: [
      DEL_IVA_IMPRESO(
        "Motivo de que el IVA impreso se aparte del calculado; obligatorio solo fuera de la tolerancia.",
      ),
    ],
    consumidores: [CAMPOS_DEL_IVA_IMPRESO],
    ponerPor: QUIEN_CARGA,
    requiere: REQUIERE_COMPRAS,
  },
} as const satisfies Record<string, DefinicionDeDato>;
