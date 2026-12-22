import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import { discriminaIvaParaEmitir } from "../../../../../../servidor/facturacion";
import {
  clientesParaElegir,
  nuevaClaveDePresupuesto,
} from "../../../../../../servidor/presupuestos";
import { FormularioDePresupuesto } from "../../../../../../ui/plantillas/presupuestos/FormularioDePresupuesto.cliente";
import { formularioVacio } from "../../../../../../ui/plantillas/presupuestos/modelo-de-presupuestos";
import { crearPresupuestoAccion } from "../../../acciones-de-presupuestos";

// `/presupuestos/nuevo` (P3). La clave del alta se crea en el servidor por cada vista: un doble clic o un reintento son un solo presupuesto. La sucursal la pone el servidor.
export default async function PaginaDePresupuestoNuevo() {
  return pantallaDeOperacion({ titulo: "presupuestos.lista.nuevo" }, async ({ contexto }) => {
    const discrimina = await discriminaIvaParaEmitir(contexto);
    return (
      <FormularioDePresupuesto
        operacion={{ tipo: "CREAR", claveDeCreacion: nuevaClaveDePresupuesto() }}
        inicial={formularioVacio()}
        clientes={await clientesParaElegir(contexto)}
        // Sin facturación no se sabe si discrimina: no se pide IVA (los precios son finales y el total es el mismo).
        discriminaIva={discrimina.ok && discrimina.dato.discriminaIva}
        guardar={crearPresupuestoAccion}
      />
    );
  });
}
