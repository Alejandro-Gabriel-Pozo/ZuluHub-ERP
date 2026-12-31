"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";

/** Cómo sigue quien va a cargar la deuda a un cliente sin cuenta corriente (DEC-RES-171): el enlace para habilitarla, o a quién pedírselo (DEC-PAN-138). Lo arma el servidor según el permiso. */
export type SalidaParaHabilitar =
  Readonly<{ href: string; texto: string }> | Readonly<{ pedir: string }>;

/**
 * El enlace abre aparte para no perder lo cargado; al volver a esta pestaña se le vuelve a pedir al servidor el estado de las cuentas, así el aviso se va si ya quedó habilitada y la deuda no se deja de cargar
 * por mirar un dato viejo.
 */
export function SalidaSinCuentaCorriente({
  salida,
  clienteId,
}: Readonly<{ salida: SalidaParaHabilitar; clienteId: string }>) {
  return "pedir" in salida ? (
    <p>{salida.pedir}</p>
  ) : (
    <EnlaceQueVuelveALeer href={`${salida.href}?cliente=${clienteId}`} texto={salida.texto} />
  );
}

function EnlaceQueVuelveALeer({ href, texto }: Readonly<{ href: string; texto: string }>) {
  const router = useRouter();
  useEffect(() => {
    const releer = (): void => {
      router.refresh();
    };
    window.addEventListener("focus", releer);
    return () => {
      window.removeEventListener("focus", releer);
    };
  }, [router]);
  return (
    <EnlaceDeAccion variante="secundaria" href={href} pestanaNueva>
      {texto}
    </EnlaceDeAccion>
  );
}
