import { fechaCivilDesdeTexto } from "../../../primitivas/tiempo/fecha-civil";

/** El corte AAAAMMDD de la perilla como instante (00:00 de Argentina, UTC-3); `null` si la perilla no lo fija (0, ILIMITADO o una fecha que no existe): sin corte no se carga nada. */
export function corteDeFacturas(valor: number | "ILIMITADO"): Date | null {
  if (valor === "ILIMITADO" || !Number.isInteger(valor) || valor < 10_000_101) return null;
  const t = String(valor);
  if (t.length !== 8) return null;
  const fecha = fechaCivilDesdeTexto(`${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)}`);
  if (!fecha.ok) return null;
  return new Date(`${fecha.valor}T03:00:00.000Z`);
}

/**
 * ¿Esta factura a cuenta suma deuda en una cuenta corriente? Ya cargada, sí. Marcada sin efecto, no. Sin marca, solo si la carga la va a poder asentar: con cliente, a cuenta, con la carga encendida y
 * creada desde el corte, y con la ficha del cliente (suspendida también: la carga se reintenta hasta que se habilite). Lo que no va a sumar deuda en ninguna cuenta no se le descuenta a nadie.
 */
export function facturaSumaDeuda(
  d: Readonly<{
    marca: "CARGADA" | "SIN_EFECTO" | null;
    clienteId: string | null;
    aCuenta: boolean;
    creadoEn: Date;
    corte: Date | null;
    conFicha: boolean;
  }>,
): boolean {
  if (d.marca !== null) return d.marca === "CARGADA";
  if (d.clienteId === null || !d.aCuenta || d.corte === null) return false;
  return d.creadoEn.getTime() >= d.corte.getTime() && d.conFicha;
}
