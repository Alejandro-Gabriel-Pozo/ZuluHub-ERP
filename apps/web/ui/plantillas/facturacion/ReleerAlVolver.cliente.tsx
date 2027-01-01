"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * Al volver a esta pestaña se le piden de nuevo los datos al servidor, sin perder lo cargado. Previene: habilitar la cuenta corriente en otra pestaña, volver, seguir viendo el aviso viejo y emitir sin
 * cargar la deuda. Va aparte y solo lo usa la página: quien importa el formulario no arrastra la navegación de Next.
 */
export function ReleerAlVolver() {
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
  return null;
}
