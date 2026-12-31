/**
 * Los textos de las pantallas de saldos de proveedores (prefijo `compras.cuenta.`; Compras CP-5b, dueño 04/12/2026): la lista «Proveedores con saldo», la cuenta del proveedor (cifras, facturas a pagar, estado de cuenta) y la ventana
 * «Ajustar saldo» (más, desde CP-4a, los dos del reintegro: DEC-COM-116). Los nueve los aprobó el dueño (DEC-COM-081); «Debemos más/menos» son dos claves por un cambio de nombre de la clave (el brief daba una con variante): el texto que ve el cliente es el aprobado.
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
  // Los dos textos del reintegro del proveedor (CP-4a; dueño 04/12/2026, DEC-COM-116): la acción y su confirmación. «Reintegro» suelto se descartó.
  "compras.cuenta.recuperar_saldo_a_favor": {
    porDefecto: "Recuperar saldo a favor",
    usos: textos,
    fuente: { decision: "DEC-COM-116" },
  },
  // La fila del reintegro en el estado de cuenta (dueño, 05/12/2026): «Reintegro» suelto sigue descartado.
  "compras.cuenta.reintegro_del_proveedor": {
    porDefecto: "Reintegro del proveedor",
    usos: textos,
    fuente: { decision: "DEC-COM-116" },
  },
  // El motivo de no poder anular un ajuste que ya se reintegró (dueño, 29/12: «el mensaje lo dice»; el texto es de la sesión).
  "compras.cuenta.error_ajuste_con_reintegro": {
    porDefecto: "Este ajuste tiene un reintegro. Primero anulá el reintegro.",
    largoMaximo: 120,
    usos: ["DE_FICHA"],
    fuente: { decision: "DEC-COM-297" },
  },
  // Pedir más que lo que queda del saldo a favor (también si otra persona lo usó antes). SUPUESTO (DEC-COM-297) para la hoja del dueño.
  "compras.cuenta.error_reintegro_supera_el_saldo": {
    porDefecto: "El importe supera el saldo a favor disponible. Cargá un importe menor.",
    largoMaximo: 120,
    usos: ["DE_FICHA"],
    fuente: { decision: "DEC-COM-297" },
  },
  "compras.cuenta.registrar_reintegro": {
    porDefecto: "Registrar reintegro",
    usos: textos,
    fuente: { decision: "DEC-COM-116" },
  },
} as const;
