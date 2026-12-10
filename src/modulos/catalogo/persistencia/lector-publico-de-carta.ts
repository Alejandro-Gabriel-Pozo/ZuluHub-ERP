import { sql, type Kysely } from "kysely";
import type { EstadoDeEmpresa, EstadoDeTenant } from "../../../contexto/estados";
import { empresaId, sucursalId, tenantId } from "../../../primitivas/identificadores/marca";
import { ocultoPor } from "../dominio/carta-publica";
import type {
  CartaLeida,
  FamiliaLeida,
  GrupoLeido,
  OpcionLeida,
  PrecioLeido,
  ProductoLeido,
} from "../dominio/carta-publicada";
import { productoId } from "../dominio/identificadores";
import { caraDeCarta, logoDeCarta, modeloDeCarta, portadaDeCarta } from "./filas-de-carta";
import { FORMA_DE_UUID } from "./filas";
import type { CatalogoDb } from "./esquema";
import { crearRepositorioDePrecios } from "./repositorio-de-precios";

/** Las tres tablas que la carta pública mira y no son del catálogo (0044: columnas exactas). */
export type PublicoDeCartaDb = {
  empresa: { id: string; tenant_id: string; estado: string };
  tenant: { id: string; estado: string; marca_id: string };
  sucursal: { id: string; empresa_id: string; activa: boolean };
  /** 0077: solo el color y la empresa (la política deja ver la fila de la empresa de la carta pedida). */
  identidad_de_carta_empresa: { empresa_id: string; color_principal: string | null };
};

/**
 * La lectura de la puerta pública de una carta (carta real §4): SOLO LECTURA, con el rol `pedernal_publico` y dentro de UNA transacción de foto fija. Sin contexto
 * firmado: lo que se ve lo deciden los `GRANT` por columna y las políticas de 0043 y 0044, que miran `app.codigo_de_carta`. Trae FILAS; qué sale y a qué precio lo
 * decide `armarVidrieraPublicada` (pura). Cada consulta lleva su lista de columnas explícita: el rol no puede leer nada fuera de lo otorgado y una columna que se
 * agregue acá sin otorgarla falla en las pruebas.
 */
export interface LecturaPublicaDeCartas {
  /** `null` si el código no es de una carta en línea (también si su sucursal está cerrada): la misma respuesta para todo, sin oráculo. */
  porCodigo(codigo: string, ahora: Date): Promise<CartaLeida | null>;
  /**
   * Los códigos de las cartas EN LÍNEA de UNA empresa (la dueña del host dedicado que la puerta ya resolvió), ordenados por nombre y de a lo sumo `tope` (0096). Son CANDIDATAS: el
   * llamador confirma cada una con `porCodigo` (sucursal abierta, empresa que opera, plan que deja servirla) antes de mostrarla. Una empresa que no tiene la forma de un id no lee
   * nada y no toca la base. Con la política de 0096 ausente devuelve lista vacía (falla cerrado).
   */
  codigosDeLaEmpresa(empresa: string, tope: number): Promise<readonly string[]>;
  /**
   * El código de la carta EN LÍNEA con ese nombre de dirección (0123) dentro del alcance del host: la marca y, si el host es de una empresa, esa empresa (`null` = host de la marca). Sólo un
   * candidato: el llamador lo confirma con `porCodigo`. Ids que no tienen la forma de un id no leen nada y no tocan la base. Con la política de 0123 ausente devuelve `null` (falla cerrado).
   */
  codigoDeLaDireccion(
    alcance: Readonly<{ marcaId: string; empresaId: string | null }>,
    nombre: string,
  ): Promise<string | null>;
}

const COMO_ESTADO_DE_EMPRESA: readonly EstadoDeEmpresa[] = [
  "PROVISIONING",
  "ACTIVE",
  "SUSPENDED",
  "CANCELLED",
  "DELETING",
];
const COMO_ESTADO_DE_TENANT: readonly EstadoDeTenant[] = ["ACTIVE", "SUSPENDED"];

/** Lo que la base guarda y el dominio no conoce es una falla, no un dato: nunca se sirve a ciegas. */
function estadoDe<E extends string>(permitidos: readonly E[], texto: string): E {
  const estado = permitidos.find((e) => e === texto);
  if (estado === undefined) throw new RangeError(`estado inválido en la base: ${texto}`);
  return estado;
}

const aPrecioLeido = (
  f: Readonly<{ precio: string | null; sucursalId: string | null }> | null,
): PrecioLeido | null => (f === null ? null : { precio: f.precio, sucursalId: f.sucursalId });

export function crearLecturaPublicaDeCartas(db: {
  withTables<T extends object>(): Kysely<T & CatalogoDb & PublicoDeCartaDb>;
}): LecturaPublicaDeCartas {
  const k = db.withTables<object>();
  const precios = crearRepositorioDePrecios(k);
  return {
    async codigosDeLaEmpresa(empresa, tope) {
      if (!FORMA_DE_UUID.test(empresa)) return [];
      const id = empresa.toLowerCase();
      // La empresa del host: desde acá y hasta el final de la transacción, la política de 0096 deja ver solo las cartas EN LÍNEA de ESA empresa. El `where` repite la empresa y el estado.
      await sql`select set_config('app.empresa_del_host', ${id}, true)`.execute(k);
      const filas = await k
        .selectFrom("carta_publica")
        .select(["codigo"])
        .where("empresa_id", "=", id)
        .where("estado", "=", "EN_LINEA")
        .orderBy("nombre")
        .orderBy("id")
        .limit(tope)
        .execute();
      return filas.map((f) => f.codigo);
    },
    async codigoDeLaDireccion(alcance, nombre) {
      if (!FORMA_DE_UUID.test(alcance.marcaId)) return null;
      if (alcance.empresaId !== null && !FORMA_DE_UUID.test(alcance.empresaId)) return null;
      const marca = alcance.marcaId.toLowerCase();
      const empresa = alcance.empresaId === null ? "" : alcance.empresaId.toLowerCase();
      // Las tres variables valen hasta el final de la transacción; la política de 0123 compara contra ellas (sin subconsultas) y el `where` repite el nombre. Se vuelven a vaciar al terminar: una conexión
      // que se reuse no hereda el alcance de esta visita.
      await sql`select set_config('app.marca_del_host', ${marca}, true), set_config('app.empresa_del_nombre', ${empresa}, true), set_config('app.nombre_de_carta', ${nombre}, true)`.execute(
        k,
      );
      try {
        const fila = await k
          .selectFrom("carta_publica")
          .select(["codigo"])
          .where("nombre_de_direccion", "=", nombre)
          .where("estado", "=", "EN_LINEA")
          .executeTakeFirst();
        return fila?.codigo ?? null;
      } finally {
        await sql`select set_config('app.marca_del_host', '', true), set_config('app.empresa_del_nombre', '', true), set_config('app.nombre_de_carta', '', true)`.execute(
          k,
        );
      }
    },
    async porCodigo(codigo, ahora) {
      // El código de la visita: desde acá y hasta el final de la transacción, las políticas dejan ver solo esa carta (y solo si está en línea).
      await sql`select set_config('app.codigo_de_carta', ${codigo}, true)`.execute(k);
      const cartaFila = await k
        .selectFrom("carta_publica")
        .select([
          "id",
          "empresa_id",
          "sucursal_id",
          "codigo",
          "nombre",
          "rubro",
          "lugar",
          "mensaje_de_portada",
          "estado",
          "modelo",
          "cara",
          "color_propio",
          "logo_proveedor",
          "logo_cuenta",
          "logo_id_publico",
          "logo_version",
          "logo_extension",
          "portada_proveedor",
          "portada_cuenta",
          "portada_id_publico",
          "portada_version",
          "portada_extension",
          "red_instagram",
          "red_whatsapp",
          "red_ubicacion",
          "red_facebook",
        ])
        .where("codigo", "=", codigo)
        .executeTakeFirst();
      if (cartaFila === undefined) return null;
      const empresa = cartaFila.empresa_id;
      const sucursal = await k
        .selectFrom("sucursal")
        .select(["id", "activa"])
        .where("id", "=", cartaFila.sucursal_id)
        .where("empresa_id", "=", empresa)
        .executeTakeFirst();
      const empresaFila = await k
        .selectFrom("empresa")
        .select(["id", "tenant_id", "estado"])
        .where("id", "=", empresa)
        .executeTakeFirst();
      if (sucursal === undefined || empresaFila === undefined) return null;
      const tenantFila = await k
        .selectFrom("tenant")
        .select(["id", "estado", "marca_id"])
        .where("id", "=", empresaFila.tenant_id)
        .executeTakeFirst();
      if (tenantFila === undefined) return null;

      // Las cuentas ACTIVAS de la empresa de esta carta (la política del rol público deja ver solo esas): de otras, un logo no se muestra.
      const cuentasDeImagen = await k
        .selectFrom("cuenta_de_imagen_declarada")
        .select(["cuenta"])
        .where("empresa_id", "=", empresa)
        .where("proveedor", "=", "CLOUDINARY")
        .where("estado", "=", "ACTIVA")
        .orderBy("cuenta")
        .execute();
      const identidadDeLaEmpresa = await k
        .selectFrom("identidad_de_carta_empresa")
        .select(["color_principal"])
        .where("empresa_id", "=", empresa)
        .executeTakeFirst();

      const secciones = await k
        .selectFrom("seccion_de_carta")
        .select(["id", "nombre", "activa"])
        .where("empresa_id", "=", empresa)
        .orderBy("orden")
        // El rol público no lee `nombre_clave` (0044): el desempate es el mismo que el de gestión (`nombre_clave` = el nombre en minúsculas), con `id` si aun así empatan.
        .orderBy(sql`lower(nombre)`)
        .orderBy("id")
        .execute();
      const productosFilas = await k
        .selectFrom("producto")
        .select(["id", "nombre", "descripcion_en_carta", "seccion_de_carta_id", "activo"])
        .where("empresa_id", "=", empresa)
        .orderBy("nombre_clave")
        .orderBy("id")
        .execute();
      // Las familias que agrupan en la carta (FAM-2): activas y con «Agrupar en la carta» encendido, con sus miembros VIGENTES en el orden de la familia. El rol público lee solo lo otorgado por
      // columna (0079 y 0160: NO `nombre_en_familia_clave`) y la política deja ver solo las de la empresa de esta carta en línea. La sección de cada miembro sale de los productos que el rol público VE:
      // la base no le deja ver los desactivados ni los ocultos en esta sucursal (0149), así que un miembro que no se ve queda afuera de la regla «misma sección» (que en Catálogo mira a todos): ocultar
      // una gaseosa en un local no desarma el grupo de las demás.
      const familiasFilas = await k
        .selectFrom("familia_de_producto")
        .select(["id", "nombre", "activa", "agrupar_en_carta"])
        .where("empresa_id", "=", empresa)
        .where("activa", "=", true)
        .where("agrupar_en_carta", "=", true)
        .orderBy(sql`lower(nombre)`)
        .orderBy("id")
        .execute();
      const miembrosFilas =
        familiasFilas.length === 0
          ? []
          : await k
              .selectFrom("miembro_de_familia")
              .select(["familia_id", "producto_id", "posicion", "nombre_en_familia"])
              .where("empresa_id", "=", empresa)
              .where("quitado_en", "is", null)
              .orderBy("familia_id")
              .orderBy("posicion")
              .orderBy("producto_id")
              .execute();
      const seccionDelProducto = new Map(
        productosFilas.map((p) => [p.id, p.seccion_de_carta_id] as const),
      );
      const familias: FamiliaLeida[] = familiasFilas.map((f) => ({
        id: f.id,
        nombre: f.nombre,
        activa: f.activa,
        agruparEnCarta: f.agrupar_en_carta,
        miembros: miembrosFilas
          .filter((m) => m.familia_id === f.id && seccionDelProducto.has(m.producto_id))
          .map((m) => ({
            productoId: m.producto_id,
            seccionId: seccionDelProducto.get(m.producto_id) ?? null,
            nombreEnLaFamilia: m.nombre_en_familia,
          })),
      }));
      const disponibilidad = (
        await k
          .selectFrom("disponibilidad_de_producto")
          .select(["producto_id", "sucursal_id", "oculto"])
          .where("empresa_id", "=", empresa)
          .execute()
      ).map((d) => ({
        productoId: productoId(d.producto_id),
        sucursalId: d.sucursal_id === null ? null : sucursalId(d.sucursal_id),
        oculto: d.oculto,
      }));

      // Lo oculto en esta sucursal no se mira más (ni sus grupos ni sus precios): la regla es la única de `ocultoPor`.
      const sucursalDeLaCarta = sucursalId(cartaFila.sucursal_id);
      const visibles = productosFilas.filter(
        (p) =>
          ocultoPor(
            disponibilidad.filter((d) => d.productoId === p.id),
            sucursalDeLaCarta,
          ) === null,
      );
      const ids = visibles.map((p) => p.id);
      const gruposFilas =
        ids.length === 0
          ? []
          : await k
              .selectFrom("grupo_de_elecciones")
              .select([
                "id",
                "producto_id",
                "clase",
                "nombre",
                "es_obligatorio",
                "aparece_en_la_guia",
              ])
              .where("empresa_id", "=", empresa)
              .where("producto_id", "in", ids)
              .orderBy("producto_id")
              .orderBy("orden")
              .orderBy("id")
              .execute();
      const gruposIds = gruposFilas.map((g) => g.id);
      const opcionesFilas =
        gruposIds.length === 0
          ? []
          : await k
              .selectFrom("opcion")
              .select(["id", "grupo_id", "ficha_id"])
              .where("empresa_id", "=", empresa)
              .where("grupo_id", "in", gruposIds)
              .orderBy("grupo_id")
              .orderBy("orden")
              .orderBy("id")
              .execute();
      const versiones = new Map<string, { numero: number; nombre: string; recargo: string }>();
      if (opcionesFilas.length > 0) {
        const filas = await k
          .selectFrom("version_de_opcion")
          .select(["opcion_id", "numero", "nombre", "recargo"])
          .where("empresa_id", "=", empresa)
          .where(
            "opcion_id",
            "in",
            opcionesFilas.map((o) => o.id),
          )
          .execute();
        for (const f of filas) {
          const actual = versiones.get(f.opcion_id);
          if (actual === undefined || f.numero > actual.numero) versiones.set(f.opcion_id, f);
        }
      }

      // La descripción de la opción sale de su ficha (0126), solo si la ficha está activa: una ficha desactivada deja de mostrar su texto sin desvincular nada.
      const fichaIds = [
        ...new Set(opcionesFilas.flatMap((o) => (o.ficha_id === null ? [] : [o.ficha_id]))),
      ];
      const descripciones = new Map<string, string>();
      if (fichaIds.length > 0) {
        const fichas = await k
          .selectFrom("ficha_de_opcion")
          .select(["id", "descripcion"])
          .where("empresa_id", "=", empresa)
          .where("id", "in", fichaIds)
          .where("activa", "=", true)
          .execute();
        for (const f of fichas) descripciones.set(f.id, f.descripcion);
      }

      const precioDe = async (producto: string, opcion: string | null) =>
        aPrecioLeido(
          await precios.vigente(empresaId(empresa), producto, opcion, cartaFila.sucursal_id, ahora),
        );
      const productos: ProductoLeido[] = [];
      for (const p of visibles) {
        if (p.seccion_de_carta_id === null) continue;
        const grupos: GrupoLeido[] = [];
        for (const g of gruposFilas.filter((x) => x.producto_id === p.id)) {
          const clase = estadoDe(["VARIANTE", "INCLUIDA", "ADICIONAL"] as const, g.clase);
          const opciones: OpcionLeida[] = [];
          for (const o of opcionesFilas.filter((x) => x.grupo_id === g.id)) {
            const version = versiones.get(o.id);
            if (version === undefined) continue;
            opciones.push({
              nombre: version.nombre,
              recargoDeLaVersion: version.recargo,
              descripcion: o.ficha_id === null ? null : (descripciones.get(o.ficha_id) ?? null),
              // Las opciones incluidas no llevan precio propio (recargo siempre 0): no se pregunta.
              precio: clase === "INCLUIDA" ? null : await precioDe(p.id, o.id),
            });
          }
          grupos.push({
            titulo: g.nombre,
            clase,
            esObligatorio: g.es_obligatorio,
            apareceEnLaGuia: g.aparece_en_la_guia,
            opciones,
          });
        }
        const conTamanos = grupos.some((g) => g.clase === "VARIANTE");
        productos.push({
          id: p.id,
          nombre: p.nombre,
          descripcion: p.descripcion_en_carta,
          seccionId: p.seccion_de_carta_id,
          activo: p.activo,
          // Con tamaños el precio vive en cada tamaño: el del producto sin opción no se pregunta.
          precioBase: conTamanos ? null : await precioDe(p.id, null),
          grupos,
        });
      }
      return {
        carta: {
          id: cartaFila.id,
          codigo: cartaFila.codigo,
          nombre: cartaFila.nombre,
          rubro: cartaFila.rubro,
          lugar: cartaFila.lugar,
          mensajeDePortada: cartaFila.mensaje_de_portada,
          estado: estadoDe(["EN_LINEA", "FUERA_DE_LINEA"] as const, cartaFila.estado),
          sucursalId: sucursalDeLaCarta,
          modelo: modeloDeCarta(cartaFila.modelo),
          cara: caraDeCarta(cartaFila.cara),
          colorPropio: cartaFila.color_propio,
          logo: logoDeCarta(cartaFila),
          portada: portadaDeCarta(cartaFila),
          redes: {
            instagram: cartaFila.red_instagram,
            whatsapp: cartaFila.red_whatsapp,
            ubicacion: cartaFila.red_ubicacion,
            facebook: cartaFila.red_facebook,
          },
        },
        colorDeLaEmpresa: identidadDeLaEmpresa?.color_principal ?? null,
        cuentasDeImagen: cuentasDeImagen.map((c) => c.cuenta),
        sucursalActiva: sucursal.activa,
        empresaId: empresaId(empresa),
        tenantId: tenantId(tenantFila.id),
        marcaId: tenantFila.marca_id,
        estadoDeLaEmpresa: estadoDe(COMO_ESTADO_DE_EMPRESA, empresaFila.estado),
        estadoDelTenant: estadoDe(COMO_ESTADO_DE_TENANT, tenantFila.estado),
        secciones: secciones.map((s) => ({ id: s.id, nombre: s.nombre, activa: s.activa })),
        productos,
        disponibilidad,
        familias,
      };
    },
  };
}
