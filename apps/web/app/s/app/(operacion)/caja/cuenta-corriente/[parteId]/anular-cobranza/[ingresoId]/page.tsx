import { pantallaDeOperacion } from "../../../../../../../../../pantallas/operacion";
import { puedeAnularCobranzaACuenta } from "../../../../../../../../../servidor/saldo-a-favor";
import { textosDeCobrar } from "../../../../../../../../../ui/plantillas/cobrar/textos-de-cobrar";
import { FormularioDeAnularCobranzaACuenta } from "../../../../../../../../../ui/plantillas/cuenta-corriente/FormularioDeAnularCobranzaACuenta.cliente";
import { rutaDeLaFichaDeCuenta } from "../../../../../../../../../ui/plantillas/cuenta-corriente/rutas-de-cuenta-corriente";
import { textosDeSaldoAFavor } from "../../../../../../../../../ui/plantillas/cuenta-corriente/textos-de-saldo-a-favor";
import { anularCobranzaACuentaAccion } from "../../../../../../acciones-de-saldo-a-favor";

type PropsDePagina = Readonly<{ params: Promise<{ parteId: string; ingresoId: string }> }>;

// `/caja/cuenta-corriente/[parteId]/anular-cobranza/[ingresoId]`: «Anular cobranza a cuenta» (T1b-2b; maqueta T1b-2, C), desde la fila del cobro a cuenta en la ficha. Los dos ids vienen de la
// dirección: el servidor valida el ingreso (de la empresa y de un cobro a cuenta) al anular; uno ajeno o inventado es el genérico. «Anular cobranza» sale apagado sin el permiso (ayuda: el servidor decide).
export default async function PaginaDeAnularLaCobranza({ params }: PropsDePagina) {
  const { parteId, ingresoId } = await params;
  const textos = textosDeSaldoAFavor();
  const cobrar = textosDeCobrar();
  return pantallaDeOperacion(
    { titulo: "cuenta_corriente.cobro_a_cuenta.anular_titulo" },
    async ({ contexto }) => (
      <FormularioDeAnularCobranzaACuenta
        ingresoId={ingresoId}
        textos={textos}
        conexion={{
          sinConexion: cobrar.noSePuedeEnviar,
          verificando: cobrar.verificando,
          enviando: cobrar.enviando,
        }}
        puedeAnular={await puedeAnularCobranzaACuenta(contexto)}
        anular={anularCobranzaACuentaAccion}
        hrefDeLaFicha={rutaDeLaFichaDeCuenta(parteId)}
      />
    ),
  );
}
