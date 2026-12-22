"use client";

import { useRouter } from "next/navigation";
import { Selector } from "../../componentes/Selector";
import { ESTADOS_EN_PANTALLA, nombreDelEstado, t } from "./modelo-de-presupuestos";
import { RUTA_DE_PRESUPUESTOS } from "./rutas-de-presupuestos";

/** El filtro por estado de la lista: elegir cambia la dirección (`?estado=`) y el servidor vuelve a leer. */
export function FiltroDeEstado({ estado }: Readonly<{ estado: string }>) {
  const router = useRouter();
  return (
    <Selector
      dato="estado-del-presupuesto"
      etiqueta={t("presupuestos.campo.estado")}
      textoDeElegir={t("presupuestos.filtro.todos")}
      valor={estado}
      opciones={ESTADOS_EN_PANTALLA.map((valor) => ({
        valor,
        etiqueta: nombreDelEstado(valor, false),
      }))}
      alCambiar={(valor) => {
        router.push(
          valor === "" ? RUTA_DE_PRESUPUESTOS : `${RUTA_DE_PRESUPUESTOS}?estado=${valor}`,
        );
      }}
    />
  );
}
