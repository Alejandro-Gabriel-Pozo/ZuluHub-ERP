"use client";

import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";

/** Cómo sigue quien va a cargar la deuda a un cliente sin cuenta corriente (DEC-RES-171): el enlace para habilitarla, o a quién pedírselo (DEC-PAN-138). Lo arma el servidor según el permiso. */
export type SalidaParaHabilitar =
  Readonly<{ href: string; texto: string }> | Readonly<{ pedir: string }>;

/** El enlace abre aparte para no perder lo cargado; al volver, la página vuelve a leer las cuentas (`ReleerAlVolver`). */
export function SalidaSinCuentaCorriente({
  salida,
  clienteId,
}: Readonly<{ salida: SalidaParaHabilitar; clienteId: string }>) {
  return "pedir" in salida ? (
    <p>{salida.pedir}</p>
  ) : (
    <EnlaceDeAccion variante="secundaria" href={`${salida.href}?cliente=${clienteId}`} pestanaNueva>
      {salida.texto}
    </EnlaceDeAccion>
  );
}
