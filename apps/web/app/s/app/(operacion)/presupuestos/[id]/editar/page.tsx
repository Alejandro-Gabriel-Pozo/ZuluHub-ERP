import { redirect } from "next/navigation";
import { pantallaDeOperacion } from "../../../../../../../pantallas/operacion";
import { discriminaIvaParaEmitir } from "../../../../../../../servidor/facturacion";
import {
  cargarUnPresupuesto,
  clientesParaElegir,
} from "../../../../../../../servidor/presupuestos";
import { ErrorDelDetalle } from "../../../../../../../ui/patrones/ErrorDelDetalle";
import { FormularioDePresupuesto } from "../../../../../../../ui/plantillas/presupuestos/FormularioDePresupuesto.cliente";
import { formularioDe } from "../../../../../../../ui/plantillas/presupuestos/modelo-de-presupuestos";
import { rutaDelPresupuesto } from "../../../../../../../ui/plantillas/presupuestos/rutas-de-presupuestos";
import { editarPresupuestoAccion } from "../../../../acciones-de-presupuestos";

export default async function PaginaDeEditarPresupuesto({
  params,
}: Readonly<{ params: Promise<{ id: string }> }>) {
  const { id } = await params;
  return pantallaDeOperacion({ titulo: "presupuestos.accion.editar" }, async ({ contexto }) => {
    const respuesta = await cargarUnPresupuesto(contexto, id);
    if (!respuesta.ok) return <ErrorDelDetalle error={respuesta.error} />;
    const ficha = respuesta.dato;
    // Un estado que no admite esta operación vuelve al detalle (el servidor la rechazaría igual).
    if (!(ficha.estado === "BORRADOR")) redirect(rutaDelPresupuesto(ficha.id));
    const discrimina = await discriminaIvaParaEmitir(contexto);
    return (
      <FormularioDePresupuesto
        operacion={{ tipo: "EDITAR", presupuestoId: ficha.id, versionEsperada: ficha.version }}
        inicial={formularioDe(ficha)}
        clientes={await clientesParaElegir(contexto)}
        discriminaIva={discrimina.ok && discrimina.dato.discriminaIva}
        guardar={editarPresupuestoAccion}
      />
    );
  });
}
