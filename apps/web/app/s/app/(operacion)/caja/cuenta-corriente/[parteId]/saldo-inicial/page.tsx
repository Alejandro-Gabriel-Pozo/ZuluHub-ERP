import { pantallaDeOperacion } from "../../../../../../../../pantallas/operacion";
import { leerLaHojaDelSaldoInicial } from "../../../../../../../../servidor/saldo-inicial";
import { ErrorDelDetalle } from "../../../../../../../../ui/patrones/ErrorDelDetalle";
import { textosDeCobrar } from "../../../../../../../../ui/plantillas/cobrar/textos-de-cobrar";
import { PantallaDeSaldoInicial } from "../../../../../../../../ui/plantillas/cuenta-corriente/PantallaDeSaldoInicial.cliente";
import { rutaDeLaFichaDeCuenta } from "../../../../../../../../ui/plantillas/cuenta-corriente/rutas-de-cuenta-corriente";
import { textosDeCuentaCorriente } from "../../../../../../../../ui/plantillas/cuenta-corriente/textos-de-cuenta-corriente";
import { textosDeSaldoAFavor } from "../../../../../../../../ui/plantillas/cuenta-corriente/textos-de-saldo-a-favor";
import {
  anularSaldoInicialAccion,
  cargarSaldoInicialAccion,
} from "../../../../../acciones-de-saldo-inicial";

type PropsDePagina = Readonly<{ params: Promise<{ parteId: string }> }>;

// `/caja/cuenta-corriente/[parteId]/saldo-inicial`: cargar o anular lo que el cliente ya debía (0277), desde la ficha. El id viene de la dirección: el servidor lo valida contra la empresa.
export default async function PaginaDelSaldoInicial({ params }: PropsDePagina) {
  const { parteId } = await params;
  const textos = textosDeCuentaCorriente();
  const saldo = textosDeSaldoAFavor();
  const cobrar = textosDeCobrar();
  return pantallaDeOperacion(
    { titulo: "cuenta_corriente.saldo_inicial.titulo" },
    async ({ contexto }) => {
      const respuesta = await leerLaHojaDelSaldoInicial(contexto, parteId);
      if (!respuesta.ok) return <ErrorDelDetalle error={respuesta.error} />;
      const hoja = respuesta.dato;
      return (
        <PantallaDeSaldoInicial
          clienteId={hoja.clienteId}
          nombre={hoja.nombre}
          vigente={hoja.vigente}
          largoDelMotivo={hoja.largoDelMotivo}
          textos={{
            titulo: textos.saldoInicial,
            cargar: textos.cargarSaldoInicial,
            anular: textos.anularSaldoInicial,
            conCobros: textos.saldoInicialConCobros,
            cambio: textos.saldoInicialCambio,
            importe: textos.importe,
            motivo: saldo.motivo,
            verCuenta: saldo.verCuenta,
          }}
          conexion={{
            sinConexion: cobrar.noSePuedeEnviar,
            verificando: cobrar.verificando,
            enviando: cobrar.enviando,
          }}
          cargar={cargarSaldoInicialAccion}
          anular={anularSaldoInicialAccion}
          hrefDeLaFicha={rutaDeLaFichaDeCuenta(parteId)}
        />
      );
    },
  );
}
