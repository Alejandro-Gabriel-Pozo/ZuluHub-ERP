# ¿Qué define una primitiva y cómo se llega a reconocerla? (auditoría de solo lectura)

Repo: `/home/user/ZuluHub-ERP`, commit `c6ec0ff`. Script de medición: `/tmp/claude-0/s/046417089433/scratchpad/medir.mjs` (salida cruda en `.../medicion.json`).

## Resumen (10 líneas)

1. Hoy una primitiva se define por **ubicación y dependencias**: es un archivo bajo `src/primitivas/<carpeta>/` (18 carpetas, 102 archivos de código sin pruebas) que no importa nada más de `src/` (`arquitectura/reglas.cjs:24-29`, regla `primitivas-puras`). No hay un registro de primitivas: `src/primitivas/contratos.json` dice «Sin contratos… registrados» y `arquitectura/contratos/contratos.cjs:6` exporta `[]`.
2. El criterio de extracción está **solo en prosa** (`CLAUDE.md:210-211`, «se extrae cuando dos módulos reales la necesitan (ADR-014), no antes»). El ADR-014 y `Pedernal-docs/01-vision/primitivas-de-negocio.md` NO están en este repo; solo se los cita. Los motivos reales de cada extracción están en el comentario del archivo (ej. `papel/modelo-de-papel.ts:3-5`, `color/contraste.ts:1-5`).
3. Lo que el CI vigila de una primitiva: pureza de imports, sin Zod/React/Next (`reglas.cjs:105-107`), `interno.ts` solo para dinero/cantidad (`reglas.cjs:115-117`), sin reloj ni azar (tests `sin-reloj-ni-azar` en 5 carpetas), mutación por nivel (`rutas-sensibles-de-mutacion.json:3`, `dinero_exacto` en la línea 18) y que los campos de pantalla apunten a una primitiva (`tipos-de-datos.ts:14`, `ficha`).
4. Lo que NO se vigila: que **un valor que ya tiene primitiva se vuelva a escribir** salvo en un caso: los `LARGO_MAXIMO_*` (`fuente-unica-apoyo.ts`, presupuesto `validacion-de-datos.json`: 8 duplicados anotados). Listas de valores, regex, constantes de escala y fórmulas quedan sin vigilancia general.
5. Hay muchos comportamientos de primitiva fuera de `src/primitivas`. Ejemplos medidos: la regex de UUID escrita a mano en **35 archivos** aunque existe `esUuidCanonico` (`identificadores/marca.ts:65`); el 100 % definido en **10 lugares**; las alícuotas de IVA en **3 listas de código + 7 CHECK de SQL + 3 listas de pantalla**; los medios de pago en 3 listas de código y 4 CHECK.
6. Existe un precedente de vigilancia por pares: `test/arquitectura/compras-fuente-unica.test.ts` compara a mano la copia de compras con la de fiscal/caja, y `arquitectura/paridad/copias.json` (12 entradas, todas `transiciones`) compara dominio contra base. Son listas cerradas a mano, no un detector.
7. Medición de criterios mecánicos (sección d): lista de literales repetida en 2+ archivos de distinta unidad = 23 candidatas; regex literal igual = 12; constante con mismo nombre y valor = 9; CHECK `IN (...)` repetido = 44 conjuntos (28 en archivos distintos). Con ruido (ver falsos positivos).
8. Recomendación (e): un registro único `arquitectura/paridad/` ampliado (o uno hermano `arquitectura/primitivas/valores.json`) con una entrada por invariante transversal (alícuotas, medios de pago, tipos de tributo, 100 %, UUID, fecha civil) con `fuente` (la primitiva), `copias` permitidas y prueba; más una alarma de «candidata nueva» con presupuesto que solo baja, igual que `validacion-de-datos.json`.
9. «Suma de porcentajes = 100» hoy existe en TS (3 sitios con su propia escala) y en SQL (`0129:208`, `0132:112`), sin registro común: es el ejemplo típico de invariante que conviene registrar.
10. Lo que no pude verificar está al final (ADR-014, documento de primitivas y el informe `primitivas-y-base-comprobacion.md` no están en el repo).

---

## (a) Definición operativa hoy

### Qué hay

- `src/primitivas/` tiene 18 carpetas: cantidad, clasificacion, color, contacto, cuentas, dinero, domicilio, identificacion, identificacion-fiscal, identificadores, libro, papel, planilla, resultado, secreto, texto, tiempo, unidades. Cada una tiene su prueba al lado (`*.test.ts`), salvo `color/contraste.ts`, `papel/modelo-de-papel.ts` y `planilla/celda.ts`, que no tienen prueba propia ahí.
- No existe un registro o manifiesto de primitivas. Prueba: `src/primitivas/contratos.json:1` (`"usa": [], "noUsa": "Sin contratos arquitectónicos registrados todavía (G1)"`) y `arquitectura/contratos/contratos.cjs:1-6` («Arranca vacío (G1: el mecanismo no trae contratos de negocio)»). El guardián (`arquitectura/contratos/registro.cjs`) tiene el esquema para registrar contratos (qué protege, fuente de verdad, detector de uso y de definición, límites), pero hoy no hay ninguno cargado; por lo tanto **ninguna primitiva es un contrato del guardián**.
- `src/capacidades/datos/registro.ts` es el registro de **datos de pantalla**, no de primitivas: cada dato apunta a su primitiva con `ficha` (`src/capacidades/datos/tipos-de-datos.ts:14`: «Ruta de la primitiva (la "ficha del dato")»). La regla `registro.ts:37-48`: «Solo se registran datos cuya primitiva ya está en `main` y que tienen al menos una pantalla real que los pide». O sea, una primitiva se «reconoce» ahí solo si algún campo de pantalla la usa (`test/arquitectura/campos-con-dato.test.ts`).

### Reglas que la rodean (dependencias y uso)

| Regla                                      | Dónde                                                                                                                                               | Qué impone                                                                                                                                  |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `primitivas-puras`                         | `arquitectura/reglas.cjs:24-29`                                                                                                                     | una primitiva no importa nada de `src/` fuera de `src/primitivas/`                                                                          |
| contexto y puertos solo conocen primitivas | `reglas.cjs:31-35`, `:55-58`                                                                                                                        | las capas bajas dependen solo de primitivas                                                                                                 |
| sin Zod/React/Next                         | `reglas.cjs:103-107`                                                                                                                                | primitivas, contexto, capacidades y dominios no importan esas librerías                                                                     |
| `interno.ts` privado                       | `reglas.cjs:113-117`                                                                                                                                | los constructores sin parser de dinero y cantidad solo los usan las propias primitivas                                                      |
| `lint-dinero`                              | `arquitectura/lint-dinero.cjs:14,21-33`                                                                                                             | fuera de `src/primitivas/**` no se fuerza un tipo de dinero con `as`; dentro, reglas propias para dinero/cantidad                           |
| `formas.ts` (R-W5)                         | `reglas.cjs:392-394`                                                                                                                                | `formas.ts` de un módulo solo importa zod y primitivas                                                                                      |
| sin reloj ni azar                          | `src/primitivas/{contacto,domicilio,libro,tiempo}/sin-reloj-ni-azar.test.ts` y `src/capacidades/sin-reloj-ni-azar.test.ts`                          | las primitivas puras no leen reloj ni azar                                                                                                  |
| mutación por nivel                         | `arquitectura/rutas-sensibles-de-mutacion.json:3` y `:18`; grupos en `arquitectura/mutacion/*.json` (ej. `dinero-calculo-exacto-y-redondeo.json:3`) | dinero/cantidad/unidades/libro/secreto/identificadores/identificacion/tiempo son CRITICO; `src/primitivas/dinero/` es DINERO_EXACTO (100 %) |
| módulos entre sí                           | `arquitectura/reglas-de-modulos.cjs:46,54`                                                                                                          | solo por `publico.ts`; caja/catálogo/stock no importan ventas/salón (citan ADR-014 por la dirección de dependencia)                         |

Las primitivas son la **única** capa que cualquier módulo puede importar sin pasar por `publico.ts` (los módulos tienen que ir por `publico.ts` entre sí). Eso las vuelve el «lugar neutral» que usa el repo para resolver ciclos: ver `papel/modelo-de-papel.ts:3-5` («comandas ya importa ventas y ventas no puede importar comandas (ciclo): una regla, un lugar (ADR-014: dos módulos reales la necesitan)»).

### Texto normativo (CLAUDE.md)

- `CLAUDE.md:167` «Una regla, un lugar»: «Antes de crear una función, una regla o una constante, buscá si ya tiene dueño (registro de contratos, `primitivas/`, el `publico.ts` del módulo)».
- `CLAUDE.md:210-211`: «Antes de crear una abstracción o pieza común, verificá si otro módulo ya la tiene; se extrae cuando dos módulos reales la necesitan (ADR-014), no antes».
- Los `LARGO_MAXIMO_…` y el conjunto permitido de un dato «viven una vez, en su primitiva» (`CLAUDE.md`, misma viñeta; chequeo `test/arquitectura/fuente-unica.test.ts`).
- `CLAUDE.md` «Todo nace cerrado»: la validación declara lo permitido; chequeo `lista-de-permitidos.test.ts` (alarma, no un límite de seguridad; el encabezado de `lista-de-permitidos-apoyo.ts:1-45` lista lo que no ve).

**Definición operativa resumida:** una primitiva es un valor de negocio puro (tipo + constructor/validador + límites + formato) que vive en `src/primitivas/`, sin dependencias hacia arriba, con prueba propia, y cuyo tope/forma es la fuente que el resto debe importar. Lo que la hace «primitiva» es dónde vive y qué no importa, no una declaración.

## (b) Criterio de extracción y cómo se vigila

- Criterio escrito: «dos módulos reales la necesitan» (`CLAUDE.md:210-211`; citas en `papel/modelo-de-papel.ts:4`, `reglas.cjs:443`) y, para dominio, la necesidad técnica de evitar un ciclo o una violación de capa (`color/contraste.ts:2-5`: «Subió a primitiva porque `capacidades` no importa módulos de negocio… y la fórmula ya estaba escrita en otros lugares»; `identificacion-fiscal/condicion-iva.ts:3-9`: vive acá «porque la guarda también quien lleva el directorio de clientes y proveedores, que no puede importar fiscal»).
- Es decir: el disparador real es (1) **dos consumidores** y (2) **una regla de capa que impide que uno importe al otro**. Cuando se cumple (2) se extrae; cuando solo se cumple (1) pero la regla de capa lo permite, no hay nada que empuje a extraer.
- Vigilancia hoy: **nadie** mide el «dos consumidores». Lo que existe son vigilancias de copias ya reconocidas:
  - `fuente-unica.test.ts` + `fuente-unica-apoyo.ts:3-24`: tres formas, todas de `LARGO_MAXIMO_*` (constante con mismo nombre y valor en otro archivo; número escrito a mano igual al de una constante de primitiva; límite con otro nombre cuyo valor es el de una primitiva). Presupuesto: `arquitectura/deuda/validacion-de-datos.json` (8 duplicados, 44 «prohibidos» sumados por archivo), que solo baja. Escape documentado: el marcador `// fuente-unica: ajeno — …` (22 archivos lo usan, ej. `capacidades/vocabulario/catalogo.ts:52`).
  - `test/arquitectura/compras-fuente-unica.test.ts:1-40`: compara a mano medios de pago, alícuotas, condiciones de IVA y tipos de comprobante entre compras y fiscal/caja («compras no importa `fiscal`… copia… y la prueba falla si difieren»). Es la prueba de que se aceptó **duplicar** y vigilar la copia en vez de extraer.
  - `arquitectura/paridad/copias.json` + `test/arquitectura/paridad-con-la-base.test.ts:1-45`: registro dominio↔base, hoy solo `TRANSICIONES_DE_*` (12 entradas, 2 sin prueba, `MAXIMO_SIN_PRUEBA = 2`).
  - Fuera de estos casos, repetición = invisible.

## (c) Cosas que se comportan como primitivas pero no están en `src/primitivas`

Conteos de archivos sin pruebas (`*.test.*`), `src/` y `apps/`, medidos con grep sobre `c6ec0ff`.

### c.1 Regex de UUID canónico (primitiva existente y no usada)

- Existe: `src/primitivas/identificadores/marca.ts:64-65` (`UUID_CANONICO` privada + `esUuidCanonico` exportada) y otra copia en la propia primitiva `identificadores/uuid-determinista.ts:10` (`FORMA_DE_UUID`).
- Escrita a mano en **35 archivos** fuera de primitivas (31 archivos sí usan `esUuidCanonico`). Ejemplos: `apps/web/pantallas/comprobante-por-id.ts:3`, `src/composicion/cobro-a-cuenta.ts:59`, `src/composicion/cuenta-del-proveedor.ts:49`, `src/composicion/entradas-de-facturacion.ts:54`, `apps/plataforma/logica/arrepentimiento.ts:124`, `entrada-de-planes.ts:25`, `entrada-del-modulo.ts:16`, `entrada-del-plan.ts:21`, `src/modulos/identidad/casos-de-uso/enviar-invitacion.ts`, `src/modulos/empresas/persistencia/repositorios.ts`. Además, 3 migraciones con el equivalente en SQL.

### c.2 El 100 % / «suma de porcentajes = 100» (escala distinta en cada lugar)

Definiciones propias del 100 %:

- `src/primitivas/cantidad/interno.ts:15` `CIEN_POR_CIENTO = 100n * 10n ** ESCALA_DE_PORCENTAJE` (la fuente, 4 decimales, no exportada por `publico`).
- `src/primitivas/cuentas/reparto.ts:89` `CIEN_POR_CIENTO = 1_000_000n` (4 decimales).
- `src/primitivas/cuentas/reparto-por-porcentaje.ts:21` `CIEN = 100n * ESCALA` (2 decimales).
- `src/modulos/compras/dominio/comprobante.ts:244` `CIEN_POR_CIENTO = porcentajeDesdeTexto("100").unidades` (reexportada, usa la primitiva).
- `src/modulos/compras/dominio/diferencias.ts:40` `CIEN_POR_CIENTO = 100n * UNO_DE_CANTIDAD`.
- `src/modulos/compras/dominio/retencion.ts:27` `CIEN_EN_CENTESIMAS = 10_000n`.
- `src/modulos/compras/dominio/reparto-del-gasto.ts:59` `CENTESIMAS_DEL_TOTAL = 10_000n`.
- `src/modulos/stock/dominio/merma.ts:15` `CIEN = porcentajeDesdeTexto("100").unidades`.
- `src/modulos/portal/dominio/portal.ts:36` `CENTESIMAS_DEL_TOTAL = 10_000` (como `number`).
- `apps/web/ui/plantillas/compras/cuenta/modelo-de-cuenta.ts:187` `CIEN_EN_CENTESIMAS = 10_000n` y `PanelDeCuenta.cliente.tsx:365` con el `10_000n` escrito en el JSX.
- En SQL: `migraciones/0129_rubros_de_gasto_e_imputacion.sql:208` y `0132_ajuste_de_imputacion_de_gastos.sql:112` (`IF v_suma <> 100.00`).
  Nota: `CENTESIMAS_DEL_TOTAL` aparece con el mismo nombre en `reparto-del-gasto.ts:59` y `portal.ts:36` pero con tipos distintos (`bigint` y `number`): el detector de «mismo nombre y valor» (C1) no los junta.

### c.3 Alícuotas de IVA (21, 10,5, 27, 5, 2,5, 0, EXENTO, NO_GRAVADO)

Listas de código (mismo conjunto de 8 códigos):

- `src/modulos/fiscal/dominio/alicuota.ts:7-16` `CODIGOS_DE_ALICUOTA` (la fuente declarada).
- `src/modulos/compras/dominio/comprobante.ts:82-91` `ALICUOTAS_DE_COMPRA` (copia; la compara `compras-fuente-unica.test.ts`).
- `apps/web/ui/plantillas/facturacion/modelo-de-emision.ts:38-46` `ALICUOTAS_PARA_ELEGIR` (otro orden; «las del dominio, comprobado igual»).
- `apps/web/ui/plantillas/compras/nueva/modelo-de-factura.ts:21` `ALICUOTAS_PARA_ELEGIR` con solo 5 valores (`["21","10.5","27","EXENTO","NO_GRAVADO"]`; subconjunto, no se compara en la misma prueba).
- Subconjunto de 6 para el producto: `fiscal/dominio/alicuota.ts:30-37` `ALICUOTAS_DEL_PRODUCTO`.
- Tabla a código de ARCA: `src/adaptadores/arca/codigos.ts:42-49` `ID_DE_ALICUOTA`.
- Clave de texto de cada una: `apps/web/ui/plantillas/catalogo/modelo-de-ficha-de-producto.ts:27` y `compras/nueva/modelo-de-factura.ts:34` (`"10.5": "catalogo.alicuota.10_5"` repetido).
- Formato `10.5` → `10,5` repetido: `apps/web/ui/patrones/formato-fiscal.ts:82` y `apps/web/ui/plantillas/portal/arrastre-de-zonas.ts:61` (comentario «Un porcentaje como se escribe en pantalla (con coma decimal)»).
  SQL, el mismo `IN ('0','2.5','5','10.5','21','27','EXENTO','NO_GRAVADO')`: `0009_facturacion.sql:308,322`, `0025_catalogo.sql:160`, `0028_ventas.sql:157`, `0037_compras.sql:324,339`, y la versión de 6 valores en `0075_alicuota_del_producto.sql:35`. Mi script cuenta 6 apariciones del conjunto de 8 en SQL.

### c.4 Medios de pago (EFECTIVO, TARJETA_DEBITO, TARJETA_CREDITO, TRANSFERENCIA, QR, OTRO)

- `src/modulos/caja/estados.ts:22-29` `TIPOS_DE_MEDIO` (fuente).
- `src/modulos/compras/dominio/pago.ts:15-22` `MEDIOS_DE_PAGO` (copia; el comentario dice «la prueba `compras-fuente-unica.test.ts` falla si difieren»).
- `apps/web/ui/plantillas/compras/pago/modelo-de-pago.ts:10-17` `MEDIOS_PARA_ELEGIR` (otra copia).
- SQL: `0027_caja.sql:203`, `0037_compras.sql:425`, `0103_pago_compuesto.sql:35`, `0133_pago_a_cuenta_y_retenciones.sql:79` (4 CHECK iguales); `0103:48` agrega `COMPUESTO`.

### c.5 Tipos de tributo y de retención

- `src/modulos/compras/dominio/comprobante.ts:138-146` `TIPOS_DE_TRIBUTO` (7 valores) y `migraciones/0037_compras.sql:351-352` `tributo_tipo_ck` (mismo conjunto, escrito a mano). Sí hay prueba de paridad contra la base en `test/integracion/compras-persistencia.test.ts` (nombra `TIPOS_DE_TRIBUTO`/`tributo_tipo_ck`; requiere Postgres, no la corrí); no está en `copias.json` ni en `compras-fuente-unica.test.ts`.
- `src/modulos/compras/dominio/retencion.ts:13` `TIPOS_DE_RETENCION` (`GANANCIAS, IVA, INGRESOS_BRUTOS, SUSS, OTRA`) repetida en `apps/web/ui/plantillas/compras/cuenta/modelo-de-cuenta.ts:18`.

### c.6 Otras listas de valores repetidas (medidas por el script, sin orden)

- Tipos de documento `CDI|CUIL|CUIT|DNI|PASAPORTE`: `src/primitivas/identificacion-fiscal/documento.ts:42` (primitiva), `apps/web/ui/plantillas/facturacion/eleccion-de-emision.ts:33`, `apps/web/ui/plantillas/clientes/FormularioDeParte.cliente.tsx:49`; SQL `0009_facturacion.sql:222`, `0024:48`, `0034_clientes.sql:113,129`.
- Condición frente al IVA (`RESPONSABLE_INSCRIPTO`, `EXENTO`, `MONOTRIBUTO`): la primitiva `identificacion-fiscal/condicion-iva.ts:13-25` ya dice «No hay una segunda lista», y aun así `fiscal/dominio/emisor.ts:21` y `compras/dominio/comprobante.ts:75` tienen su subconjunto de tres (el de `emisor.ts` es declarado como subconjunto del emisor).
- Tipos de comprobante `FACTURA_A|…|NOTA_CREDITO_C`: `fiscal/dominio/comprobante-emitido.ts:22`, `compras/dominio/comprobante.ts:28`; SQL `0006_fiscal.sql:306`, `0009:153`, `0037:92,270`.
- Estados de comprobante: `fiscal/dominio/estados-de-comprobante.ts:13` y `apps/web/ui/plantillas/facturacion/filtros-del-listado.ts:42`.
- Letras `A|B|C`: `apps/web/.../filtros-del-listado.ts:53`, `src/composicion/entradas-de-facturacion.ts:148`, `compras/persistencia/repositorio-de-fichas.ts:79`.
- Tema de marca (`accent|on-primary|primary|secondary`): `apps/plataforma/logica/entrada-de-submarca.ts:35`, `src/capacidades/experiencia/tema-css.ts:9`, `src/modulos/marcas/dominio/tema.ts:15`.
- Estado de empresa (`ACTIVE|CANCELLED|DELETING|PROVISIONING|SUSPENDED`): `adaptadores/postgres/soporte-de-plataforma-comunes.ts:9`, `catalogo/persistencia/lector-publico-de-carta.ts:52`, `portal/persistencia/lector-publico-de-portal.ts:59`.
- Roles `ADMINISTRADOR|GERENTE|OPERADOR`: SQL `0002_identidad.sql:144,186` y `0094_permisos_configurables.sql:85`.
- Clases de stock `CUARENTENA|NORMAL|RECHAZO`: `composicion/devoluciones-al-proveedor-web.ts:167` y `modulos/stock/persistencia/modelo.ts:11`.
- Tipo de producto `ELABORADO|MATERIA_PRIMA|REVENTA`: `composicion/entradas-de-alta-rapida.ts:17`, `stock/persistencia/lecturas-de-recetas.ts:15`.

### c.7 Regex y formatos repetidos (medidos por el script)

- Fecha civil `YYYY-MM-DD` escrita a mano en **9** archivos fuera de primitivas, con las dos grafías `\d{4}-\d{2}-\d{2}` y `[0-9]{4}-…` (ej. `src/composicion/entradas-de-cierre.ts:17`, `entradas-de-cierre-de-orden.ts:12`, `entradas-de-facturar-tickets.ts:59,63,69`, `entradas-de-facturacion.ts:56`, `entradas-de-lotes.ts:19`, `src/modulos/stock/dominio/disponibilidad.ts:16`, `apps/web/ui/plantillas/compras/modelo-de-periodo.ts:7`, `apps/web/ui/plantillas/facturacion/filtros-del-listado.ts:92`, `apps/plataforma/logica/entrada-de-submarca.ts:29`), más las tres de la primitiva `tiempo/fecha-civil.ts:13` y `apps/web/ui/patrones/formato-fiscal.ts:12`. Primitiva existente: `fechaCivilDesdeTexto` (`tiempo/fecha-civil.ts:20`). Período `YYYY-MM`: `compras/dominio/periodo.ts:9` (solo ahí).
- Clave de idempotencia `^[A-Za-z0-9_-]{16,128}$`: `adaptadores/postgres/huella-canonica.ts:12`, `caja/dominio/idempotencia-de-operacion.ts:16`, `catalogo/dominio/cuenta-de-imagen.ts:25`, `comandas/casos-de-uso/comun.ts:98`; en SQL aparece en **27 CHECK** (`0004_plataforma.sql:137`, `0027_caja.sql:323,529`, …).
- Hash hex de 64: SQL `^[0-9a-f]{64}$` en **34 CHECK** (`0001_base.sql:176`, `0002:105`, `0004:139`, …).
- Texto permitido `^[A-Za-zÀ-ÖØ-öø-ÿ0-9 .,;:!?¿¡()/%$#&''"°ºª+*_-]+$`: **19** apariciones en SQL (`0026_cierre.sql:85,198`, `0027_caja.sql:153`, …); el mismo conjunto en TS es una primitiva (`src/primitivas/texto/texto-de-una-linea.ts`).
- Control chars `[\x01-\x1F\x7F-\x9F]`: 15 en SQL (`0005_administracion.sql:99,135`, `0006_fiscal.sql:159`, …).
- Contraste WCAG: la fórmula `c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4` está en la primitiva `src/primitivas/color/contraste.ts:21` **y** reescrita en `apps/plataforma/logica/contraste-de-submarca.ts:24` (la primitiva dice «UNA sola definición», `contraste.ts:1-2`).
- Separador de miles `/\B(?=(\d{3})+(?!\d))/g`: `apps/plataforma/logica/plan.ts:97`, `src/capacidades/experiencia/importe-tipeado.ts:116`, `numero-argentino.ts:47`, `src/primitivas/identificacion-fiscal/documento-tipeado.ts:57`.
- Regex de segundo factor: `^[A-Za-z0-9]{5}-[A-Za-z0-9]{5}$` en `apps/plataforma/logica/alta.ts:16`, `ingreso.ts:69`, `src/capacidades/autenticacion/cuerpos-de-segundo-factor.ts:18`; `^[A-Z2-7]{16,128}$` en `alta.ts:15` y `cuerpos-de-segundo-factor.ts:56`.
- Referencia `PD-XXXX-XXXX`: `src/capacidades/experiencia/mantenimiento.ts:17` y `src/plataforma/dominio/referencia.ts:15`.
- Nombre de migración `^(\d{4})_[a-z0-9_]+\.sql$`: `adaptadores/postgres/migraciones.ts:42` y `composicion/guarda-de-migracion.ts:25`.

### c.8 Constantes y límites repetidos con el mismo valor

- `MONEDA = "ARS"` definida de nuevo en `src/composicion/compras-lista-web.ts:24`, `ficha-de-proveedor-web.ts:47`, `apps/web/ui/plantillas/salon/modelo-del-mapa.ts:51`, `modelo-de-la-mesa.ts:68`, `src/modulos/compras/dominio/exportacion/armar-hojas.ts:115`; la primitiva exporta `ARS` (`dinero/moneda.ts:9`). El literal `"ARS"` aparece en 35 archivos fuera de primitivas (56 apariciones en 37 archivos contando primitivas).
- `ESCALA_DEL_COSTO = 6` en `stock/casos-de-uso/lectura-de-recetas.ts:26`, `produccion/casos-de-uso/cerrar-orden.ts:46`, `composicion/recetas-web.ts:290`.
- `TAMANO_DE_PAGINA = 50` en `catalogo/consultas/consultas.ts:30`, `compras/casos-de-uso/lectura.ts:51`, `stock/consultas/existencias.ts:12`, `stock/consultas/recetas-para-pantalla.ts:28`.
- `LARGO_MAXIMO_DEL_HOST = 253` en `capacidades/experiencia/ingreso.ts` y `modulos/marcas/dominio/host.ts`.
- `LARGO_MAXIMO_DEL_TOKEN = 512` en `apps/web/app/s/app/(entrada)/invitacion/page.tsx`, `apps/web/servidor/acciones.ts`, `src/composicion/sesion-y-empresa.ts`.
- `CODIGO_FUERA_DE_SECUENCIA = 10016` en `adaptadores/arca/errores-de-arca.ts` y `fiscal/dominio/numeracion.ts`.
- `LETRAS="A-Za-zÀ-ÖØ-öø-ÿ"`, `DIGITOS="0-9"`: `capacidades/experiencia/ruta-propia.ts`, `modulos/cierre/dominio/explicacion.ts` (y `DIGITOS` también en la primitiva `texto/texto-de-una-linea.ts`).
- `SIN_DATO = "—"`: en `apps/plataforma/logica/plan.ts` y en 6+ modelos de `apps/web/ui/plantillas/compras/*` (el script lista 7 archivos; está cortado en la salida cruda).
- Conjunto `LARGO_*`: 97 constantes `LARGO_/LONGITUD_/MAXIMO_/TOPE_/MAX_` exportadas con número fuera de primitivas contra 31 `LARGO_/LONGITUD_` dentro de primitivas (grep `export const (LARGO|LONGITUD|MAXIMO|TOPE|MAX)_…`).
- Largo del correo: `LARGO_MAXIMO_DEL_EMAIL_DE_CONTACTO = 254` (`contacto/email.ts:67`) más el caso real citado en `fuente-unica-apoyo.ts:20-23` (`formulario.ts` con otro nombre).

### c.9 Redondeo y cálculo repetido

- Fuera de `src/primitivas`, solo 7 usos de `Math.round` o `toFixed(` (grep) en `src/` y `apps/`: la disciplina de dinero (lint + ADR-006) está funcionando. No encontré redondeos de dinero repetidos; sí repetición de **escalas** y «100 %» (c.2) y de `10_000n` (4 decimales de la cantidad: `primitivas/cantidad/cantidad-para-mostrar.ts:37 ESCALA = 10_000n`, `modulos/stock/casos-de-uso/lectura-de-lotes.ts:314`, `apps/web/ui/plantillas/venta/modelo-de-venta-rapida.ts:19 DIEZMILESIMOS_POR_UNIDAD`).
- CUIT: **bien centralizado**. Validador/dígito verificador solo en `src/primitivas/identificacion-fiscal/cuit.ts:5,29`; hay un `^[0-9]{11}$` suelto en `src/adaptadores/arca/clasificar-consulta.ts:72` y en la base `0001_base.sql:244`.

## (d) Criterios mecánicos para detectar «candidatas a primitiva»: definición, medición y falsos positivos

Script: `/tmp/claude-0/s/046417089433/scratchpad/medir.mjs` (Node 22, regex sobre `git ls-files`; excluye `*.test.*`, `*.d.ts`, `pruebas/`; migraciones sin `reversiones/`). Universo: 2.993 archivos TS/TSX trackeados en `src` y `apps` (el script descarta pruebas) y 117 SQL. «Unidad» = módulo (`src/modulos/X`), capa de `src/` o app.

| #   | Criterio                                                                                       | Candidatas (2+ archivos) | De distinta unidad       | Falsos positivos típicos                                                                                                                                                                     |
| --- | ---------------------------------------------------------------------------------------------- | ------------------------ | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C1  | misma constante `NOMBRE = valor` (número o texto corto) en 2+ archivos                         | 33                       | 9                        | `MONEDA="ARS"` es candidata real; `TAMANO_DE_PAGINA=50` y `ESCALA_DEL_COSTO=6` coinciden pero pueden ser decisiones independientes; `SIN_DATO="—"` es un texto de UI                         |
| C1b | mismo VALOR numérico en constantes `LARGO_/MAXIMO_/TOPE_…` de nombres distintos entre unidades | 23                       | 23                       | alto ruido: 200, 64, 20, 40, 2000, 512 coinciden de casualidad (ej. `MAXIMO_DE_LINEAS_POR_PEDIDO` y `MAXIMO_DE_CLAVES` valen 200). Solo sirve combinado con nombre parecido                  |
| C2  | misma lista de literales de texto (≥4 elementos) con el mismo orden en 2+ archivos             | 37                       | 21                       | listas de columnas SQL (`estado\|id\|tenant_id`), nombres de campos de formulario, claves de permisos: son proyecciones, no dominio                                                          |
| C2o | igual, ignorando el orden                                                                      | 39                       | 23                       | igual; encuentra además `ALICUOTAS_PARA_ELEGIR` (otro orden que la fuente)                                                                                                                   |
| C3  | misma regex literal (≥12 caracteres) en 2+ archivos                                            | 17                       | 12                       | la regex de UUID tiene dos grafías (con y sin `i`) y la de fecha dos (`\d` y `[0-9]`); el script las cuenta como distintas, así que SUBESTIMA (la realidad es 35 UUID y 9 fechas, c.1 y c.7) |
| C4  | mismo `CHECK … IN (...)` (conjunto sin orden) en 2+ lugares de migraciones                     | 44 conjuntos repetidos   | 28 en archivos distintos | históricos (la misma tabla se redefine en migraciones sucesivas); `REVENTA\|VENDIBLE` 7 veces son el mismo CHECK en una tabla y sus triggers (`0025_catalogo.sql:163,178,183,374`)           |
| C5  | mismo patrón `~ '…'` de SQL en 2+ lugares                                                      | 24                       | n/a                      | `^[0-9a-f]{64}$` 34 veces: es el mismo dato (hash) en 34 columnas, una «primitiva SQL» que se repite por diseño porque cada tabla lleva su CHECK                                             |

Qué dice la medición:

- El criterio más útil por precisión es **C2o entre unidades** (23 casos, y los ejemplos de arriba muestran que ~12 son dominio real: alícuotas, medios de pago, tipos de documento, estados de comprobante, tipos de retención, tema de marca, estado de empresa, tipo de producto, clases de stock, tipos de comprobante, condiciones de IVA, tipos de comprobante+SQL).
- **C3** es útil pero necesita normalizar `\d` ↔ `[0-9]` y la bandera `i` antes de comparar; con eso sube de 12 a ~20 (UUID y fecha pasan a ser las dos mayores).
- **C4** es el criterio de SQL; 44 conjuntos repetidos. Para filtrar los falsos positivos de «redefinición histórica» conviene mirar solo el último estado de cada tabla/constraint (no hecho acá: el script lee archivo por archivo, no reconstruye el esquema vigente).
- **C1b** no sirve solo.
- Criterio no medido pero implícito: **un literal de una primitiva escrito en otro archivo** (lo que hace `fuente-unica-apoyo.ts` con `LARGO_MAXIMO_*`). Se podría generalizar a toda constante exportada de `src/primitivas/**`: buscar su valor en otros archivos (la medición de `"ARS"` y de la regex de UUID sale de ahí).

Falsos positivos a prever en cualquier detector:

1. Coincidencias numéricas (50, 100, 200, 254, 512) que no son el mismo dato.
2. Proyecciones (nombres de columnas, claves de formulario) que no son valores de dominio.
3. Subconjuntos legítimos declarados (`ALICUOTAS_DEL_PRODUCTO` de 6 sobre las 8; `emisor.ts` de 3 sobre las 11 condiciones de IVA).
4. Textos de interfaz (`"—"`).
5. SQL histórico (la misma restricción en el `ALTER` de una migración nueva y en el `CREATE` de la vieja).
6. Dos copias separadas **a propósito** por una regla de capa (compras no importa fiscal): ahí la copia ya está vigilada por una prueba, y el detector debería entender que está cubierta (ver propuesta e).

## (e) Propuesta: dónde registrar una invariante nueva para que la vigile el CI

Cómo funcionan los registros existentes (todos tienen el mismo patrón «lista cerrada + cuenta máxima que solo baja + vencimiento ≤ 90 días + violación inyectada»):

- `arquitectura/pantallas/funciones.json` y `alcanzabilidad.json`: lo nuevo sin declarar falla, lo declarado que ya no existe falla (`CLAUDE.md` «Registro de funciones», «Alcanzabilidad»).
- `arquitectura/deuda/validacion-de-datos.json`: presupuesto por archivo que coincide EXACTO con el código y solo baja (`fuente-unica.test.ts:~55-65`).
- `arquitectura/paridad/copias.json`: exige que TODA constante `TRANSICIONES_DE_*` esté registrada y apunte a una prueba que la nombra (`paridad-con-la-base.test.ts:27-60`).
- `src/capacidades/datos/registro.ts`: todo campo de pantalla apunta a una primitiva.
- `arquitectura/contratos/contratos.cjs`: el guardián con detector de uso y de definición; **hoy vacío**.

Propuesta (mínimo y reversible, no la ejecuto):

1. **Registrar cada valor transversal una vez**, ampliando el mecanismo que ya hay en vez de crear otro: `arquitectura/paridad/copias.json` con nuevas `forma` (`lista-cerrada`, `limite`, `regex`, `porcentaje-total`) además de `transiciones`, o un archivo hermano. Campos por entrada: `id`, `fuente` (constante o primitiva dueña), `copias` (lista de archivos TS permitidos y de CHECK de SQL) y `prueba` (que compara fuente y copias). Entradas iniciales sugeridas por la medición: `alicuotas-de-iva`, `medios-de-pago`, `tipos-de-tributo`, `tipos-de-retencion`, `tipos-de-documento`, `condiciones-de-iva`, `tipos-de-comprobante`, `cien-por-ciento-de-reparto` (con las escalas 2/4 decimales y los dos CHECK de 0129 y 0132), `uuid-canonico`, `fecha-civil`.
2. **Para «suma de porcentajes = 100»**: la invariante es la misma en TS (`reparto-del-gasto.ts`, `reparto-por-porcentaje.ts`, `pago-a-cuenta.ts:100`, `comprobante.ts:244`) y en SQL (`0129:208`, `0132:112`). Registrarla como `forma: "porcentaje-total"` con la primitiva dueña (`cantidad/porcentaje.ts`) y una sola `CIEN_POR_CIENTO` exportada de `publico`; la prueba compara las escalas. Hoy cada lugar tiene su propia escala (2 o 4 decimales).
3. **Para un tipo nuevo de tributo**: la lista tiene que salir de una sola constante (`TIPOS_DE_TRIBUTO`, `comprobante.ts:138`) con la copia SQL declarada en el registro, y una prueba de paridad en `test/integracion` que compare `pg_get_constraintdef` contra la constante (patrón de `test/integracion/paridad-apoyo.ts` y `compras-persistencia.test.ts`, que ya lo hace para medios y largos). Para tributos esa prueba de integración ya existe (`compras-persistencia.test.ts`), pero vive fuera del registro: nada obliga a que una lista nueva la tenga.
4. **Alarma de candidatas nuevas** (presupuesto que solo baja): un test en `test/arquitectura/` que corra C2o, C3 y C4 con las normalizaciones de (d) y compare contra `arquitectura/deuda/primitivas-candidatas.json` (cuenta por archivo, vencimiento ≤ 90 días, entrada en `registro.json`), copiando el diseño de `fuente-unica.test.ts` y `validacion-de-datos.json`. Una violación inyectada por criterio en `reglas.test.ts` (obligatorio por `CLAUDE.md`: «Una regla nueva de arquitectura trae su violación inyectada»). Incluir el marcador de exención `// fuente-unica: ajeno — <motivo>` ya existente.
5. **Registrar el criterio de extracción** donde los agentes lo lean: hoy está en una línea de CLAUDE.md citando un ADR ausente del repo. Convendría anotar en el propio registro de primitivas (o en el encabezado del test de la propuesta 4) la regla operativa: dos consumidores en unidades distintas + una regla de capa que impide importar la fuente = extracción; dos consumidores sin esa restricción = importar la fuente existente.
6. Alcance cerrado: si se quiere mantener la decisión de la regla de capa (compras no importa fiscal), la alternativa a extraer es **dejar las copias y registrar el par** (como ya hace `compras-fuente-unica.test.ts`); el registro de la propuesta 1 vuelve eso sistemático, no es nuevo.

Nota de procedimiento (`CLAUDE.md`, «Cuota de decisiones», «Qué se pregunta»): sumar un registro nuevo o una regla de CI es una decisión de ARQUITECTURA y de la regla «Justificar cada regla»; requiere que el orquestador la clasifique antes de construir. Esta es una propuesta, no una implementación.

## Qué no pude verificar

- **ADR-014 y `Pedernal-docs/01-vision/primitivas-de-negocio.md`**: no están en este repo ni en el disco (`find / -name 'primitivas-de-negocio*'` sin resultados; `grep -rln ADR-014` solo da citas en comentarios y en migraciones/CLAUDE.md). La definición oficial de «primitiva» y «dos módulos reales» la tomé de las citas del código, no del documento.
- `auditoria-de-reglas/primitivas-y-base-comprobacion.md` (citado en `paridad-con-la-base.test.ts:5` y `DEC-0452`): no está en el repo. No sé qué pasos P1 a P3b del plan quedan abiertos.
- No corrí ninguna prueba ni el CI; no verifiqué que los tests citados (`compras-fuente-unica.test.ts`, `paridad-con-la-base.test.ts`) pasen hoy ni qué contiene exactamente su cobertura más allá de lo que leí en sus encabezados y primeras 40 líneas.
- El script es regex, no un parser de TypeScript (`node_modules` no estaba instalado, no instalé nada). Subestima listas multilínea con comentarios o `as const` raros, y no ve constantes armadas por cálculo. Los conteos de C1 a C5 son orientativos; los conteos de UUID (35/31), fecha (9), `"ARS"` (35) y `LARGO_` (97 vs 31) son de `grep` directo, también aproximados.
- Los detalles de «SIN_DATO» (cuántas copias hay en compras) y la lista completa de los 23 casos de C2o entre unidades quedaron en `medicion.json` y no están todos transcriptos acá.
- No verifiqué si los 8 duplicados de `validacion-de-datos.json` son de `LARGO_` o de otro tipo, ni qué constantes `LARGO_` fuera de primitivas están en esa deuda.
- No medí duplicación de lógica (funciones), solo de datos (constantes, listas, regex, CHECK).
- El número de archivos de código de `src/primitivas` (102) es de `git ls-files` excluyendo `*.test.ts`; puede incluir `.ts` de datos.
- No comprobé si los subconjuntos listados como legítimos (`ALICUOTAS_DEL_PRODUCTO`, `emisor.ts`) están todos cubiertos por una prueba; solo leí `compras-fuente-unica.test.ts:1-40`.
