import { pantallaDeOperacion } from "./operacion";
import {
  leerLaHojaDelSaldoAFavor,
  puedeAplicarSaldoAFavor,
  motivoSinDeshacerAplicacion,
  puedeDeshacerAplicacionDeSaldo,
  puedeVerLaCuenta,
} from "../servidor/saldo-a-favor";
import { ErrorDelDetalle } from "../ui/patrones/ErrorDelDetalle";
import { textosDeCobrar } from "../ui/plantillas/cobrar/textos-de-cobrar";
import { PantallaDeSaldoAFavor } from "../ui/plantillas/cuenta-corriente/PantallaDeSaldoAFavor.cliente";
import { rutaDeLaFichaDeCuenta } from "../ui/plantillas/cuenta-corriente/rutas-de-cuenta-corriente";
import { textosDeSaldoAFavor } from "../ui/plantillas/cuenta-corriente/textos-de-saldo-a-favor";
import {
  aplicarSaldoAFavorAccion,
  deshacerAplicacionAccion,
} from "../app/s/app/acciones-de-saldo-a-favor";

// «Aplicar saldo a favor» (T1b-2b): se llega desde la ficha de la cuenta o desde «Cobrar deuda» (A-119), cada una con su dirección para que «Volver» regrese a donde se estaba. Del navegador viene solo el
// id del cliente: el servidor lo valida contra la empresa. «Aplicar» sale apagado sin `cuenta_corriente.aplicar_saldo_a_favor` y «Deshacer», con su motivo, sin `cuenta_corriente.deshacer_saldo_a_favor`.
export function paginaDelSaldoAFavor(parteId: string) {
  const textos = textosDeSaldoAFavor();
  const cobrar = textosDeCobrar();
  return pantallaDeOperacion(
    { titulo: "cuenta_corriente.saldo_a_favor.aplicar_titulo" },
    async ({ contexto }) => {
      const respuesta = await leerLaHojaDelSaldoAFavor(contexto, parteId);
      if (!respuesta.ok) return <ErrorDelDetalle error={respuesta.error} />;
      const hoja = respuesta.dato;
      return (
        <PantallaDeSaldoAFavor
          // Después de aplicar o deshacer la página se relee: una hoja nueva es un formulario nuevo (y una clave nueva).
          key={`${hoja.saldoAFavor.monto}-${String(hoja.aplicaciones.length)}`}
          hoja={hoja}
          textos={textos}
          conexion={{
            sinConexion: cobrar.noSePuedeEnviar,
            verificando: cobrar.verificando,
            enviando: cobrar.enviando,
          }}
          puedeAplicar={await puedeAplicarSaldoAFavor(contexto)}
          puedeDeshacer={await puedeDeshacerAplicacionDeSaldo(contexto)}
          motivoSinDeshacer={await motivoSinDeshacerAplicacion(contexto)}
          aplicar={aplicarSaldoAFavorAccion}
          deshacer={deshacerAplicacionAccion}
          hrefDeLaFicha={(await puedeVerLaCuenta(contexto)) ? rutaDeLaFichaDeCuenta(parteId) : null}
        />
      );
    },
  );
}
