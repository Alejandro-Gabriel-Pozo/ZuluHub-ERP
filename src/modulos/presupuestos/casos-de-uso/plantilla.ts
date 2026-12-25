import { createHash } from "node:crypto";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import { accionesDeCaso } from "../../../capacidades/permisos/declaracion";
import { err, ok } from "../../../primitivas/resultado/resultado";
import { tipoDeImagenDe } from "../dominio/imagen-de-plantilla";
import { datosDePlantillaDesdeEntrada, type EntradaDeDatosDePlantilla } from "../dominio/plantilla";
import type { ImagenGuardada, PlantillaGuardada } from "../persistencia/repositorio-de-plantillas";
import { esId, huellaDe, prepararCaso, type R } from "./comun";
import type { DependenciasDePresupuestos, TxDePresupuestos } from "./contrato";
import { DECLARACIONES } from "./declaraciones";

export type EntradaDeCargarImagen = Readonly<{
  /** Lo genera quien llama: es el id de la imagen y parte de la clave del objeto. */
  id: string;
  bytes: Uint8Array;
}>;
export type SalidaDeCargarImagen = Readonly<{ imagenId: string; yaExistia: boolean }>;

export type EntradaDeGuardarPlantilla = Readonly<{
  /** Lo genera la pantalla por intento: es el id de la versión y la clave de idempotencia. */
  id: string;
  /** La versión que se vio al abrir la pantalla; 0 si todavía no había ninguna. */
  versionEsperada: number;
  datos: EntradaDeDatosDePlantilla;
  firmaId: string;
}>;
export type SalidaDeGuardarPlantilla = Readonly<{
  plantilla: PlantillaGuardada;
  yaEstaba: boolean;
}>;

/** Los datos que solo cambia el gerente (DEC-VEN-126, DEC-VEN-136, DEC-VEN-140), como quedan en la constancia. */
const datosProtegidos = (
  d: Pick<
    PlantillaGuardada,
    "banco" | "tipoDeCuenta" | "cbu" | "alias" | "titular" | "firmante" | "cargo"
  >,
  imagenId: string,
) => ({
  banco: d.banco,
  tipoDeCuenta: d.tipoDeCuenta,
  cbu: d.cbu,
  alias: d.alias,
  titular: d.titular,
  // «responsable», como el rótulo de la pantalla: la auditoría rechaza las claves que dicen «firma».
  responsable: d.firmante,
  cargo: d.cargo,
  imagenId,
});

/** El permiso de los datos de cobro y de firma, mirado dentro de la transacción. */
const exigirDatosDeCobro = (
  tx: TxDePresupuestos,
  contexto: ContextoOperativo,
  dependencias: DependenciasDePresupuestos,
) =>
  exigirAccion(dependencias.reglas, "presupuestos.cambiar_datos_de_cobro", () =>
    tx.autorizacion.delActor(contexto),
  );

/**
 * Cargar la imagen de la firma (guards `presupuestos.configurar_documento` y `presupuestos.cambiar_datos_de_cobro`: la imagen de la firma es solo del gerente). El servidor mira los BYTES (PNG o JPG, con su tope), guarda el objeto en `archivos/<empresa>/<id>` ANTES de la
 * transacción (el almacén nunca pisa) y después la fila. Repetición: el mismo contenido devuelve la imagen ya cargada, sin escribir ni auditar. Si la transacción falla
 * queda un objeto huérfano que nadie cita.
 */
export function armarCargarImagenDePlantilla(dependencias: DependenciasDePresupuestos) {
  const acciones = accionesDeCaso(DECLARACIONES.cargarImagenDePlantilla);
  return async function cargarImagenDePlantilla(
    contexto: ContextoOperativo,
    entrada: EntradaDeCargarImagen,
  ): Promise<R<SalidaDeCargarImagen>> {
    const { empresaId } = contexto;
    if (!esId(entrada.id)) return err("IDENTIFICADOR_INVALIDO");
    const tipo = tipoDeImagenDe(entrada.bytes);
    if (!tipo.ok) return tipo;
    const huella = createHash("sha256").update(entrada.bytes).digest("hex");
    // El permiso se mira ANTES de tocar el almacén: quien no puede configurar no deja ni un objeto.
    const previa = await dependencias.transacciones.ejecutar(
      { contexto },
      async (tx): Promise<R<ImagenGuardada | null>> => {
        const previo = await prepararCaso(tx, contexto, dependencias.reglas, acciones);
        if (!previo.ok) return previo;
        const permiso = await exigirDatosDeCobro(tx, contexto, dependencias);
        if (!permiso.ok) return permiso;
        return ok(await tx.plantillasDePresupuesto.imagenPorContenido(empresaId, huella));
      },
    );
    if (!previa.ok) return previa;
    if (previa.valor !== null) return ok({ imagenId: previa.valor.id, yaExistia: true });

    const imagen: ImagenGuardada = {
      id: entrada.id.toLowerCase(),
      tipo: tipo.valor,
      tamanoEnBytes: entrada.bytes.length,
      huellaSha256: huella,
      clave: `archivos/${empresaId}/${entrada.id.toLowerCase()}`,
    };
    const almacen = dependencias.almacen;
    if (almacen === undefined) return err("ALMACEN_NO_DISPONIBLE");
    try {
      const guardado = await almacen.guardar({
        clave: imagen.clave,
        bytes: entrada.bytes,
        tipoDeContenido: imagen.tipo,
      });
      // La clave ya tiene otra cosa: ese id se usó para otra imagen.
      if (guardado.tipo === "OTRO_CONTENIDO") return err("CLAVE_REUTILIZADA");
      if (guardado.tipo === "FALLO") return err("ALMACEN_NO_DISPONIBLE");
    } catch {
      // Sin sus variables de entorno el almacén no se arma: es «no disponible», no un error sin nombre.
      return err("ALMACEN_NO_DISPONIBLE");
    }

    return dependencias.transacciones.ejecutar(
      { contexto },
      async (tx): Promise<R<SalidaDeCargarImagen>> => {
        const previo = await prepararCaso(tx, contexto, dependencias.reglas, acciones);
        if (!previo.ok) return previo;
        // Se vuelve a mirar en la transacción que escribe: pudo dejar de ser gerente mientras se guardaba el objeto.
        const permiso = await exigirDatosDeCobro(tx, contexto, dependencias);
        if (!permiso.ok) return permiso;
        const persona = previo.valor.persona;
        if (!(await tx.plantillasDePresupuesto.insertarImagen(empresaId, imagen, persona))) {
          // Otra carga del mismo contenido ganó, o el id es de otra imagen (o de otra empresa, que no se ve).
          const ganadora = await tx.plantillasDePresupuesto.imagenPorContenido(empresaId, huella);
          return ganadora === null
            ? err("CLAVE_REUTILIZADA")
            : ok({ imagenId: ganadora.id, yaExistia: true });
        }
        await tx.auditoria.registrar({
          empresaId,
          actorPersonaId: persona,
          accion: "PLANTILLA_DE_PRESUPUESTO_IMAGEN_CARGADA",
          entidad: "archivo_de_presupuesto",
          entidadId: imagen.id,
          antes: null,
          despues: { tipo: imagen.tipo, tamanoEnBytes: imagen.tamanoEnBytes },
        });
        return ok({ imagenId: imagen.id, yaExistia: false });
      },
    );
  };
}

/**
 * Guardar la plantilla del documento (guard `presupuestos.configurar_documento`): escribe una VERSIÓN nueva; las anteriores quedan. Repetición: el mismo id con lo mismo devuelve esa versión;
 * pedir lo que ya dice la vigente no escribe (aunque la versión vista sea vieja). Concurrencia: dos guardados distintos sobre la misma versión, entra uno (`VERSION_DESACTUALIZADA` el otro).
 */
export function armarGuardarPlantilla(dependencias: DependenciasDePresupuestos) {
  const acciones = accionesDeCaso(DECLARACIONES.guardarPlantillaDePresupuesto);
  return async function guardarPlantillaDePresupuesto(
    contexto: ContextoOperativo,
    entrada: EntradaDeGuardarPlantilla,
  ): Promise<R<SalidaDeGuardarPlantilla>> {
    const { empresaId } = contexto;
    const { firmaId } = entrada;
    if (!esId(entrada.id) || !esId(firmaId)) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    const esperada = entrada.versionEsperada;
    if (!Number.isSafeInteger(esperada) || esperada < 0) return err("VERSION_DESACTUALIZADA");
    const datos = datosDePlantillaDesdeEntrada(entrada.datos);
    if (!datos.ok) return datos;
    // El titular entra en la huella solo si tiene valor: las versiones guardadas antes de tenerlo se siguen reconociendo.
    const { titular, ...sinTitular } = datos.valor;
    const huella = huellaDe([titular === null ? sinTitular : datos.valor, firmaId.toLowerCase()]);
    return dependencias.transacciones.ejecutar(
      { contexto },
      async (tx): Promise<R<SalidaDeGuardarPlantilla>> => {
        const previo = await prepararCaso(tx, contexto, dependencias.reglas, acciones);
        if (!previo.ok) return previo;
        const repo = tx.plantillasDePresupuesto;
        const mismoPedido = await repo.porId(empresaId, entrada.id);
        if (mismoPedido !== null) {
          return mismoPedido.huella === huella
            ? ok({ plantilla: mismoPedido, yaEstaba: true })
            : err("CLAVE_REUTILIZADA");
        }
        const vigente = await repo.vigente(empresaId);
        if (vigente !== null && vigente.huella === huella) {
          return ok({ plantilla: vigente, yaEstaba: true });
        }
        if ((vigente?.version ?? 0) !== esperada) return err("VERSION_DESACTUALIZADA");
        // Cambiar un dato de cobro o de firma pide además su permiso, que es solo del gerente. La base lo vuelve a exigir (0241, 0252).
        const antes = vigente === null ? null : datosProtegidos(vigente, vigente.firmaId);
        const despues = datosProtegidos(datos.valor, firmaId.toLowerCase());
        if (huellaDe(antes) !== huellaDe(despues)) {
          const permiso = await exigirDatosDeCobro(tx, contexto, dependencias);
          if (!permiso.ok) return permiso;
        }
        const firma = await repo.imagenPorId(empresaId, firmaId);
        if (firma === null) return err("IMAGEN_INVALIDA");
        const plantilla: PlantillaGuardada = {
          ...datos.valor,
          id: entrada.id,
          version: esperada + 1,
          firmaId,
          huella,
        };
        // Otra persona guardó esa versión entre la lectura y esta fila (o el id es de otra empresa): no se escribe nada.
        if (!(await repo.insertar(empresaId, plantilla, previo.valor.persona))) {
          return err("VERSION_DESACTUALIZADA");
        }
        await tx.auditoria.registrar({
          empresaId,
          actorPersonaId: previo.valor.persona,
          accion: "PLANTILLA_DE_PRESUPUESTO_GUARDADA",
          entidad: "plantilla_de_presupuesto",
          entidadId: plantilla.id,
          antes: vigente === null ? null : { version: vigente.version, ...antes },
          // Los datos de cobro y de firma quedan en la constancia, anterior y nuevo: es adonde va la plata de quien paga y quién firma.
          despues: { version: plantilla.version, ...despues },
        });
        return ok({ plantilla, yaEstaba: false });
      },
    );
  };
}
