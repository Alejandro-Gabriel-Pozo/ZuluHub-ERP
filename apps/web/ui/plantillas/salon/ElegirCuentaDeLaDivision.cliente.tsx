"use client";

import { Boton } from "../../componentes/Boton.cliente";
import type { CuentaHijaArmada } from "./modelo-de-dividir";
import estilos from "./PantallaDeLaMesa.module.css";

/**
 * A qué cuenta de una mesa dividida se le está agregando (DEC-SAL-016): un botón por cuenta sin cobrar, con su «Cuenta N»; el apretado es la elegida. Con más de una no hay ninguna elegida hasta que se toca:
 * así nada se agrega a una cuenta que la persona no eligió. Sin textos propios.
 */
export function ElegirCuentaDeLaDivision({
  cuentas,
  elegida,
  ocupado,
  alElegir,
}: Readonly<{
  cuentas: readonly CuentaHijaArmada[];
  elegida: string | null;
  ocupado: boolean;
  alElegir: (cuentaId: string) => void;
}>) {
  return (
    <div className={estilos["acciones"]}>
      {cuentas.map((c) => (
        <Boton
          key={c.cuentaId}
          variante="secundaria"
          presionado={c.cuentaId === elegida}
          deshabilitado={ocupado}
          alTocar={() => {
            alElegir(c.cuentaId);
          }}
        >
          {c.titulo}
        </Boton>
      ))}
    </div>
  );
}
