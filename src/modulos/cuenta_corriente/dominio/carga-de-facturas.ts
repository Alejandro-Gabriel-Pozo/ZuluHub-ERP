/**
 * ¿Esta factura a cuenta suma deuda en una cuenta corriente? Ya cargada, sí. Marcada sin efecto, no. Sin marca, solo si la carga la va a poder asentar: con cliente, a cuenta, con la carga encendida y
 * creada desde el corte, y el cliente tiene cuenta, en cualquier estado: suspendida (o con un permiso que falta) también suma, porque la carga se reintenta sola y la va a asentar; si no contara, se le cobraría al huésped y además se cargaría. Lo que no va a sumar deuda en ninguna cuenta no se le descuenta a nadie.
 */
export function facturaSumaDeuda(
  d: Readonly<{
    marca: "CARGADA" | "SIN_EFECTO" | null;
    clienteId: string | null;
    aCuenta: boolean;
    creadoEn: Date;
    corte: Date | null;
    conCuenta: boolean;
  }>,
): boolean {
  if (d.marca !== null) return d.marca === "CARGADA";
  if (d.clienteId === null || !d.aCuenta || d.corte === null) return false;
  return d.creadoEn.getTime() >= d.corte.getTime() && d.conCuenta;
}
