import type { ErrorDePerilla } from "../../../capacidades/planes/derechos";
import type { ErrorDePresentacion } from "../dominio/presentaciones";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { ErrorDeAlcance } from "../../../capacidades/permisos/alcance";
import type { EmpresaNoOpera } from "../../../contexto/estados";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import type { ErrorDeContenido, ErrorDeLugar } from "../dominio/conjuntos";
import type { ErrorDeCotizacion } from "../dominio/cotizar";
import type { ErrorDeFicha, ErrorDeFotoDeProducto } from "../dominio/producto";
import type { ErrorDeFichaDeOpcion } from "../dominio/ficha-de-opcion";
import type { ErrorDeFormaDeVenta } from "../dominio/forma-de-venta";
import type { ErrorDeOpciones } from "../dominio/opciones";
import type { MotivoDeRechazoDeClasificacion } from "../../../primitivas/clasificacion/arbol";

/**
 * Los errores con nombre de los comandos del catálogo (E2 mínimo §3.5). Cada comando devuelve un subconjunto; el contrato público de cada
 * uno es el que documenta su caso de uso. Los de la base (restricciones) se traducen con `ERRORES_DE_CATALOGO_POR_RESTRICCION`.
 */
export type ErrorDeCatalogo =
  | ErrorDeFicha
  | ErrorDeFotoDeProducto
  | ErrorDeFormaDeVenta
  | ErrorDeOpciones
  | ErrorDeFichaDeOpcion
  | ErrorDeCotizacion
  | ErrorDeAlcance
  | MotivoDeRechazo
  | EmpresaNoOpera
  | ErrorDePersistencia
  | MotivoDeRechazoDeClasificacion
  | "NODO_DESACTIVADO"
  | "CLASIFICACION_EN_ESA_FECHA"
  | "NOMBRE_DE_NODO_INVALIDO"
  | "NODO_DUPLICADO"
  | "IDENTIFICADOR_INVALIDO"
  | "ID_REUTILIZADO"
  | "CLASE_INVALIDA"
  | "CLASE_CON_DEPENDENCIAS"
  | "UNIDAD_INVALIDA"
  | "FORMA_DE_VENTA_INVALIDA"
  | "FORMA_DE_VENTA_NO_SOPORTADA"
  | "PRODUCTO_DUPLICADO"
  | "CODIGO_DUPLICADO"
  | "LOTE_DE_CODIGOS_INVALIDO"
  | "CODIGO_DE_BARRAS_DUPLICADO"
  | "VERSION_DESACTUALIZADA"
  | "OPCIONES_DESACTUALIZADAS"
  | "NOMBRE_DE_SECCION_INVALIDO"
  | "SECCION_DUPLICADA"
  | "ORDEN_INVALIDO"
  | "CARTA_DE_LA_SUCURSAL_YA_EXISTE"
  | "CODIGO_DE_CARTA_REPETIDO"
  | "CODIGO_DE_CARTA_INVALIDO"
  | "NOMBRE_DE_CARTA_INVALIDO"
  | "RUBRO_DE_CARTA_INVALIDO"
  | "LUGAR_DE_CARTA_INVALIDO"
  | "MENSAJE_DE_PORTADA_INVALIDO"
  | "ESTADO_DE_CARTA_INVALIDO"
  | "MODELO_DE_CARTA_INVALIDO"
  | "CARA_DE_CARTA_INVALIDA"
  | "COLOR_DE_CARTA_INVALIDO"
  | "LOGO_DE_CARTA_INVALIDO"
  | "LOGO_DE_CARTA_CUENTA_NO_DECLARADA"
  | "FOTO_DE_PRODUCTO_CUENTA_NO_DECLARADA"
  | "PORTADA_DE_CARTA_INVALIDA"
  | "PORTADA_DE_CARTA_CUENTA_NO_DECLARADA"
  | "NOMBRE_DE_DIRECCION_INVALIDO"
  | "NOMBRE_DE_DIRECCION_EN_USO"
  | "RED_DE_CARTA_INVALIDA"
  | "CUENTA_DE_IMAGEN_INVALIDA"
  | "CUENTA_DE_IMAGEN_YA_DECLARADA"
  | "CUENTA_DE_IMAGEN_RETIRADA"
  | "CUENTA_DE_IMAGEN_TOPE"
  | "CUENTA_DE_IMAGEN_NO_ENCONTRADA"
  | "MOTIVO_DE_RETIRO_INVALIDO"
  | "CLAVE_REUTILIZADA"
  | "CARTA_SIN_PRODUCTOS_VISIBLES"
  | "LISTA_DE_SECCIONES_INCOMPLETA"
  | "SECCION_REPETIDA"
  | "PRODUCTO_CON_EXISTENCIA"
  | "PRODUCTO_CON_CONTEO_ABIERTO"
  | ErrorDePerilla
  | "OPCION_INVALIDA"
  | "PRECIO_INVALIDO"
  | "RECARGO_DE_EMPRESA_SE_EDITA_EN_OPCIONES"
  | "PRECIO_DE_PRODUCTO_CON_VARIANTE"
  | "COPIA_A_SI_MISMO"
  | "NADA_PARA_COPIAR"
  | "GRUPO_NO_ENCONTRADO"
  | "GRUPO_DE_VARIANTE_SIN_CONSUMO"
  | "INSUMO_NO_ENCONTRADO"
  | "INSUMO_NO_ADMITIDO"
  | "INSUMO_ES_EL_MISMO_PRODUCTO"
  | "CONSUMO_REPETIDO"
  | "CANTIDAD_INVALIDA"
  | "ESCALA_SIN_TAMANO"
  | "ERROR_DE_LA_BASE_NO_TRADUCIDO"
  | "PRODUCTO_NO_COMPRABLE"
  | "PRESENTACION_NO_ENCONTRADA"
  | "PRESENTACION_REPETIDA"
  | "FICHA_DE_OPCION_NO_ENCONTRADA"
  | "FICHA_DE_OPCION_DUPLICADA"
  | "FICHA_DE_OPCION_DESACTIVADA"
  | "FICHA_NO_COINCIDE_CON_LA_OPCION"
  | "OPCION_NO_ENCONTRADA"
  | "GRUPO_INACTIVO"
  | "GRUPO_DE_TAMANO_NO_VA_A_LA_GUIA"
  | "DESCRIPCION_EN_GRUPO_DE_TAMANO"
  | "NOMBRE_DE_FAMILIA_INVALIDO"
  | "FAMILIA_DUPLICADA"
  | "FAMILIA_NO_ENCONTRADA"
  | "ALCANCE_NO_SOPORTADO"
  | "FAMILIA_LLENA"
  | "RENGLON_REPETIDO"
  | "RENGLON_NO_ENCONTRADO"
  | "LISTA_DE_RENGLONES_INCOMPLETA"
  | "MODO_DE_ORDEN_INVALIDO"
  | "PRODUCTO_EN_OTRA_FAMILIA"
  | "PRODUCTO_NO_EN_LA_FAMILIA"
  | "FORMA_DE_FAMILIA_INVALIDA"
  | "NOMBRE_EN_FAMILIA_INVALIDO"
  | "NOMBRE_EN_FAMILIA_REPETIDO"
  | ErrorDePresentacion
  /** Combos (E8, 0181): la forma del contenido, un lugar o plato inválido y el control de versión del contenido. */
  | ErrorDeContenido
  | ErrorDeLugar
  | "CONJUNTO_DESACTUALIZADO"
  | Readonly<{
      error: "PRECIO_DESACTUALIZADO";
      /** Lo que rige ahora en el mismo alcance (null si no hay ninguna fila). */
      vigente: Readonly<{ precioId: string; precio: string | null }> | null;
    }>;
