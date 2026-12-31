import { randomUUID } from "node:crypto";
import type { ClaveAccion } from "../../../src/capacidades/modulos/catalogo";
import type { ClaveDeTexto } from "../../../src/capacidades/vocabulario/catalogo";
import { texto } from "../../../src/capacidades/vocabulario/vocabulario";
import {
  ajustarAccion,
  anularAccion,
  registrarEntradaAccion,
  registrarSalidaAccion,
  transferirAccion,
} from "../app/s/app/acciones-de-movimientos";
import { cargarLasOpcionesDeMovimiento } from "../servidor/movimientos-de-stock";
import { ofertaConNombreDelPermiso, puedeLaAccion } from "../servidor/permisos-de-la-persona";
import { puedeRecibir } from "../servidor/recepciones";
import { ErrorDelDetalle } from "../ui/patrones/ErrorDelDetalle";
import { RUTA_DE_RECIBIR } from "../ui/plantillas/compras/rutas-de-compras";
import { RUTA_DE_TICKETS_DEL_DIA } from "../ui/plantillas/venta/rutas-de-venta";
import { FormularioDeMovimiento } from "../ui/plantillas/stock/movimientos/FormularioDeMovimiento.cliente";
import {
  opcionesDeArticulo,
  opcionesDeDeposito,
  opcionesDeMotivo,
  opcionesDeSentido,
  RUTAS_DE_MOVIMIENTOS,
  type TipoDeMovimiento,
} from "../ui/plantillas/stock/movimientos/modelo-de-formularios";
import { pestanasDeStock } from "../ui/plantillas/stock/pestanas-de-stock";
import { PestanasDeStock } from "../ui/plantillas/stock/PestanasDeStock";
import { pantallaDeOperacion } from "./operacion";

/** Cada tipo con su título, el permiso que lo habilita y su acción de servidor (la clave de idempotencia, y al anular el movimiento, se ligan con `bind`). */
const DEL_TIPO: Readonly<
  Record<TipoDeMovimiento, Readonly<{ titulo: ClaveDeTexto; permiso: ClaveAccion }>>
> = {
  ENTRADA: { titulo: "stock.accion.entrada", permiso: "stock.registrar_entrada" },
  SALIDA: { titulo: "stock.accion.salida", permiso: "stock.registrar_salida" },
  TRANSFERIR: { titulo: "stock.accion.transferir", permiso: "stock.transferir" },
  AJUSTAR: { titulo: "stock.accion.ajustar", permiso: "stock.ajustar" },
  ANULAR: { titulo: "stock.accion.anular", permiso: "stock.anular" },
};

const accionDe = (tipo: TipoDeMovimiento, movimientoId: string, depositoId: string) => {
  const clave = randomUUID();
  switch (tipo) {
    case "ENTRADA":
      return registrarEntradaAccion.bind(null, clave);
    case "SALIDA":
      return registrarSalidaAccion.bind(null, clave);
    case "TRANSFERIR":
      return transferirAccion.bind(null, clave);
    case "AJUSTAR":
      return ajustarAccion.bind(null, clave);
    case "ANULAR":
      return anularAccion.bind(null, clave, movimientoId, depositoId);
  }
};

/**
 * Una pantalla de movimiento de stock a mano (maqueta `stock.html`, 09/11/2026): las pestañas de Stock y el formulario del tipo, dentro del armazón de operación. La sucursal la fija el servidor; los depósitos y
 * artículos que se ofrecen son los que el servidor deja mover. La clave de idempotencia se genera una vez al abrir la página: repetir el envío (doble toque, red cortada) no duplica. «Registrar» sale apagado
 * sin el permiso y dice cuál falta (el servidor igual decide). El aviso de entrada parecida enlaza «Recibir» y «Tickets del día» solo si la persona puede entrar. Anular recibe el movimiento por la dirección (y el depósito
 * desde el que se vino, para volver a él): uno que no existe o no es anulable sale con el genérico al enviar.
 */
export function pantallaDeMovimiento(tipo: TipoDeMovimiento, movimientoId = "", depositoId = "") {
  const { titulo, permiso } = DEL_TIPO[tipo];
  return pantallaDeOperacion({ titulo }, async ({ contexto }) => {
    const opciones = await cargarLasOpcionesDeMovimiento(contexto);
    if (!opciones.ok) return <ErrorDelDetalle error={opciones.error} />;
    const dato = opciones.dato;
    const textoDe = (clave: ClaveDeTexto) => texto({}, clave);
    const oferta = await ofertaConNombreDelPermiso(contexto, permiso);
    const accesos = [
      ...((await puedeRecibir(contexto))
        ? [{ href: RUTA_DE_RECIBIR, etiqueta: textoDe("compras.recepcion.recibir") }]
        : []),
      ...((await puedeLaAccion(contexto, "ventas.ver"))
        ? [{ href: RUTA_DE_TICKETS_DEL_DIA, etiqueta: textoDe("ventas.tickets.menu") }]
        : []),
    ];
    return (
      <>
        <PestanasDeStock pestanas={pestanasDeStock("movimientos")} />
        <FormularioDeMovimiento
          tipo={tipo}
          accion={accionDe(tipo, movimientoId, depositoId)}
          textos={{
            deposito: textoDe("stock.pantalla.depositos"),
            origen: textoDe("stock.accion.origen"),
            destino: textoDe("stock.accion.destino"),
            articulo: textoDe("stock.accion.articulo"),
            sentido: textoDe("stock.accion.ajustar"),
            cantidad: textoDe("stock.accion.cantidad"),
            motivo: textoDe("stock.accion.motivo"),
            costo: textoDe("stock.accion.costo_por_unidad"),
            opcional: textoDe("catalogo.campo.opcional"),
            lote: textoDe("lotes.lote.lote"),
            vence: textoDe("stock.lotes.vence"),
            detalle: textoDe("stock.accion.detalle"),
            fecha: textoDe("stock.formulario.fecha"),
            enviar: textoDe(tipo === "ANULAR" ? "stock.accion.anular" : "stock.accion.registrar"),
            cancelar: textoDe("catalogo.accion.cancelar"),
          }}
          depositos={opcionesDeDeposito(dato.depositos, tipo)}
          articulos={opcionesDeArticulo(dato.articulos)}
          motivos={opcionesDeMotivo(
            tipo === "ENTRADA" ? dato.motivosDeEntrada : dato.motivosDeSalida,
            textoDe,
          )}
          sentidos={opcionesDeSentido(textoDe)}
          aviso={{
            detalleDelAviso: textoDe("stock.carga_a_mano.suman_solos"),
            corregirLaFecha: textoDe("stock.lote_vencido.corregir"),
            confirmar: textoDe(
              tipo === "SALIDA"
                ? "stock.carga_a_mano.registrar_igual"
                : "stock.lote_vencido.cargar",
            ),
            accesos,
          }}
          hrefDeCancelar={RUTAS_DE_MOVIMIENTOS.lista}
          puedeEnviar={oferta.permitida}
          motivoSinPermiso={oferta.motivo ?? undefined}
        />
      </>
    );
  });
}
