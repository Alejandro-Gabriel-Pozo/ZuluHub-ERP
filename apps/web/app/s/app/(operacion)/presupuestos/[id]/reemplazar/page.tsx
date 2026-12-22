import { redirect } from "next/navigation";
import { pantallaDeOperacion } from "../../../../../../../pantallas/operacion";
import { discriminaIvaParaEmitir } from "../../../../../../../servidor/facturacion";
import {
  cargarUnPresupuesto,
  clientesParaElegir,
  nuevaClaveDePresupuesto,
} from "../../../../../../../servidor/presupuestos";
import { ErrorDelDetalle } from "../../../../../../../ui/patrones/ErrorDelDetalle";
import { FormularioDePresupuesto } from "../../../../../../../ui/plantillas/presupuestos/FormularioDePresupuesto.cliente";
import { formularioDe } from "../../../../../../../ui/plantillas/presupuestos/modelo-de-presupuestos";
import { rutaDelPresupuesto } from "../../../../../../../ui/plantillas/presupuestos/rutas-de-presupuestos";
import { reemplazarPresupuestoAccion } from "../../../../acciones-de-presupuestos";

export default async function PaginaDeReemplazarPresupuesto({
  params,
}: Readonly<{ params: Promise<{ id: string }> }>) {
  const { id } = await params;
  return pantallaDeOperacion({ titulo: "presupuestos.accion.reemplazar" }, async ({ contexto }) => {
    const respuesta = await cargarUnPresupuesto(contexto, id);
    if (!respuesta.ok) return <ErrorDelDetalle error={respuesta.error} />;
    const ficha = respuesta.dato;
    // Un estado que no admite esta operación vuelve al detalle (el servidor la rechazaría igual).
    if (!(ficha.estado === "ENVIADO" || ficha.estado === "ACEPTADO"))
      redirect(rutaDelPresupuesto(ficha.id));
    const discrimina = await discriminaIvaParaEmitir(contexto);
    return (
      <FormularioDePresupuesto
        operacion={{
          tipo: "REEMPLAZAR",
          claveDeCreacion: nuevaClaveDePresupuesto(),
          reemplazaA: ficha.id,
          versionEsperada: ficha.version,
        }}
        inicial={formularioDe(ficha)}
        clientes={await clientesParaElegir(contexto)}
        discriminaIva={discrimina.ok && discrimina.dato.discriminaIva}
        guardar={reemplazarPresupuestoAccion}
      />
    );
  });
}
