import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import { cargarLaListaDeProveedoresConSaldo } from "../../../../../../servidor/saldos-de-proveedores";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import { PantallaDeProveedoresConSaldo } from "../../../../../../ui/plantillas/compras/cuenta/PantallaDeProveedoresConSaldo";
import { ordenDeLaDireccion } from "../../../../../../ui/plantillas/compras/cuenta/modelo-de-saldos";
import { textosDeSaldos } from "../../../../../../ui/plantillas/compras/cuenta/textos-de-saldos";

// `/compras/proveedores-con-saldo`: lo que se le debe a cada proveedor (Compras CP-5b). De la dirección solo sale el orden (`debemos` o `vencidas`; cualquier otra cosa vuelve a `debemos`); la empresa, la persona y los permisos los decide el
// servidor (`comprobantes_de_proveedor.pagar`, solo gerente y administrador, y alcance sobre todas las sucursales: lo que no se puede mostrar sale como el genérico, sin lista a medias). Mirar no escribe.
export default async function PaginaDeProveedoresConSaldo({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const orden = ordenDeLaDireccion((await searchParams)["orden"]);
  const textos = textosDeSaldos();
  return pantallaDeOperacion(
    { titulo: "compras.cuenta.proveedores_con_saldo", actual: "proveedores-con-saldo" },
    async ({ contexto }) => {
      const lista = await cargarLaListaDeProveedoresConSaldo(contexto);
      if (!lista.ok) return <ErrorDelDetalle error={lista.error} />;
      return (
        <PantallaDeProveedoresConSaldo
          proveedores={lista.dato.proveedores}
          orden={orden}
          textos={textos}
        />
      );
    },
  );
}
