/**
 * Los textos de las pantallas de saldos de proveedores (prefijo `compras.cuenta.`; Compras CP-5b, dueño 04/12/2026): la lista «Proveedores con saldo», la cuenta del proveedor (cifras, facturas a pagar, estado de cuenta) y la ventana
 * «Ajustar saldo». Los nueve los aprobó el dueño (DEC-COM-081); «Debemos más/menos» son dos claves por un cambio de nombre de la clave (el brief daba una con variante): el texto que ve el cliente es el aprobado.
 * Todo lo demás de las pantallas reutiliza textos ya aprobados («Saldo a favor», «Pendiente», «Pagos», «Fecha», «Motivo», «Importe», «Anular», «Anulado», «Anulación», «Registrado», «Sucursal», «Agregar», «Quitar», «Cancelar»…) y el
 * error sale con el genérico de compras (`compras.error.sin_permiso`), sin textos por motivo. Su propio archivo para que `catalogo-compras.ts` no pase el tope de líneas.
 */

const ARCHIVO_DE_TEXTOS = "apps/web/ui/plantillas/compras/cuenta/textos-de-saldos.ts";
const FUENTE = { decision: "DEC-COM-081" } as const;
const textos = [{ como: "FUNCION", archivo: ARCHIVO_DE_TEXTOS, nombre: "textosDeSaldos" }] as const;

export const TEXTOS_DE_SALDOS_DE_PROVEEDORES = {
  "compras.cuenta.proveedores_con_saldo": {
    porDefecto: "Proveedores con saldo",
    usos: [
      ...textos,
      { como: "FUNCION", archivo: "apps/web/ui/navegacion/menu.ts", nombre: "FILAS_DEL_MENU" },
    ],
    fuente: FUENTE,
  },
  "compras.cuenta.saldo": { porDefecto: "Saldo", usos: textos, fuente: FUENTE },
  "compras.cuenta.debemos": { porDefecto: "Debemos", usos: textos, fuente: FUENTE },
  "compras.cuenta.estado_de_cuenta": {
    porDefecto: "Estado de cuenta",
    usos: textos,
    fuente: FUENTE,
  },
  "compras.cuenta.facturas_a_pagar": {
    porDefecto: "Facturas a pagar",
    usos: textos,
    fuente: FUENTE,
  },
  "compras.cuenta.vencida": { porDefecto: "vencida", usos: textos, fuente: FUENTE },
  "compras.cuenta.ajustar_saldo": { porDefecto: "Ajustar saldo", usos: textos, fuente: FUENTE },
  "compras.cuenta.registrar_ajuste": {
    porDefecto: "Registrar ajuste",
    usos: textos,
    fuente: FUENTE,
  },
  "compras.cuenta.debemos_mas": { porDefecto: "Debemos más", usos: textos, fuente: FUENTE },
  "compras.cuenta.debemos_menos": { porDefecto: "Debemos menos", usos: textos, fuente: FUENTE },
} as const;
