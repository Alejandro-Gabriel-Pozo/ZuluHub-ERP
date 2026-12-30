import { pantallaDeOperacion } from "../../../../../../../pantallas/operacion";
import { cargarLoSinConfirmar } from "../../../../../../../servidor/datos-fiscales";
import { ErrorDelDetalle } from "../../../../../../../ui/patrones/ErrorDelDetalle";
import { PantallaDeSinConfirmar } from "../../../../../../../ui/plantillas/compras/sin-confirmar/PantallaDeSinConfirmar";
import { textosDeSinConfirmar } from "../../../../../../../ui/plantillas/compras/sin-confirmar/textos-de-sin-confirmar";
import { confirmarDatosFiscalesAccion } from "../../../../acciones-de-datos-fiscales";

// `/compras/facturas/sin-confirmar`: lo cargado sin datos fiscales confirmados de la empresa (DEC-COM-272). La lectura y la confirmación exigen `compras.corregir` (gerente y administrador) en el servidor; lo demás sale como el genérico.
export default async function PaginaDeSinConfirmar() {
  return pantallaDeOperacion(
    { titulo: "compras.sin_datos_fiscales.titulo", actual: "facturas" },
    async ({ contexto }) => {
      const lista = await cargarLoSinConfirmar(contexto);
      if (!lista.ok) return <ErrorDelDetalle error={lista.error} />;
      return (
        <PantallaDeSinConfirmar
          filas={lista.dato}
          textos={textosDeSinConfirmar()}
          confirmar={confirmarDatosFiscalesAccion}
        />
      );
    },
  );
}
