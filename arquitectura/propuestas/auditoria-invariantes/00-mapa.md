# 00 · Mapa de invariantes por módulo y dónde se hace cumplir cada una

Auditoría AUDITORÍA-INV (solo lectura), rama `claude/auditoria-invariantes`, sobre `main` al 05/12/2026. Etapa 1 de 2.

## Resumen (10 líneas)

1. Alcance: los 20 módulos de `src/modulos`, `src/plataforma`, `src/contexto`, `apps/web`, `apps/plataforma` y las 113 migraciones numeradas (`migraciones/`).
2. Método: 8 lecturas paralelas (compras; caja/cierre/cuenta corriente/saldos; stock/catálogo/producción/listas/comandas/salón; ventas/fiscal/clientes/portal; identidad/empresas/planes/plataforma; base; pantallas contra servidor; primitivas). Cada fila lleva archivo:línea; lo no confirmado dice SOSPECHA.
3. La base es sólida: RLS forzada en 201 de 202 tablas, 168 tablas con `empresa_id` y FK compuesta (0 FK que crucen empresas), sin `float`, moneda `ARS` forzada por CHECK, `pedernal_app` sin DELETE/TRUNCATE y UPDATE solo por columna.
4. Verificado aplicando las migraciones en un Postgres 16 temporal (el repo usa 18): hay UNA sola restricción `NOT VALID` en toda la base (`movimiento_de_dinero_rubro_obligatorio_ck`, 0134:48-50), cero `VALIDATE CONSTRAINT`, y no figura en el registro de deuda. No hay «otras».
5. Celdas **NADIE** (ninguna capa lo impone) más relevantes: total del papel = total calculado en compras; cabecera de compra = suma de sus hijas (IVA por alícuota, tributos); período ≥ mes del comprobante; letra de la NC = letra de la factura; fecha de pago ≥ fecha del comprobante; anular ticket cobrado obliga a devolver el dinero; identidad del comprobante fiscal por ambiente; admin de plataforma sin membresías en un cliente (sentido invitación).
6. Celdas **SOLO PANTALLA**: la política «factura tardía entra en el mes de carga» (COM-06) es una precarga de pantalla; el servidor sin período usa el mes de la fecha. No hallé otra regla de dinero que viva solo en pantalla.
7. Patrón dominante (el de PERCEP-1): capacidad en dominio/base sin camino de entrada. 103 de 497 funciones están `SOLO_SERVIDOR`; el registro da falsa cobertura en al menos 10 (`CON_PANTALLA` sin ningún uso en `apps/`).
8. Las pantallas copian a mano las listas del dominio y la prueba solo exige que lo ofrecido exista, no que esté todo: así quedan subconjuntos silenciosos (alícuotas 5 de 8, tributos 1 de 7).
9. El aislamiento por sucursal es solo del servidor en todos los módulos (la RLS es por empresa); es decisión de diseño, pero depende de que cada caso de uso llame a `exigirAlcance` (verificado por muestreo, no exhaustivo).
10. Cómo leer: cada sección de abajo es el mapa de un agente por módulo (formato Invariante | Base | Servidor | Pantalla | Evidencia). Los hallazgos están en `01-hallazgos.md`.

## Celdas problemáticas, todas juntas

Búsqueda mecánica de las celdas marcadas **NADIE** / **SOLO PANTALLA** en los mapas (módulo: invariante):

- `compras`: **Total del papel = total calculado (±0,01)**
- `compras`: Cabecera (neto/IVA/tributos) = suma de hijas (líneas, importes por alícuota, tributos)
- `compras`: **Fecha del comprobante razonable**
- `compras`: **Período ≥ mes de la fecha del comprobante**
- `compras`: **Tipo ∈ comprobantes que emite el proveedor** (`comprobante_de_la_ficha`)
- `compras`: **Cargo del libro por centro de costo = imputación vigente**
- `compras`: Fecha de pago no futura
- `compras`: **Fecha de pago ≥ fecha del comprobante**
- `compras`: **Letra de la NC = letra de la factura; fecha NC ≥ fecha factura**
- `caja-cierre-cc-saldos`: Jornada CERRADA ⇒ existe cabecera `cierre_de_caja_de_jornada`
- `caja-cierre-cc-saldos`: Rol de la parte (CUSTOMER / PROVEEDOR) acorde al sentido
- `stock-catalogo-prod-listas-comandas-salon`: Existencia negativa en AJUSTE y en ANULACION de una ENTRADA
- `stock-catalogo-prod-listas-comandas-salon`: Cambio de calidad de lote (4 estados) con motivo
- `stock-catalogo-prod-listas-comandas-salon`: Impresión de documento tipo TICKET
- `stock-catalogo-prod-listas-comandas-salon`: Ancla `salon.mesa` apunta a una mesa existente, activa, de la misma sucursal
- `stock-catalogo-prod-listas-comandas-salon`: No desactivar mesa con cuenta abierta
- `ventas-fiscal-clientes-portal`: **Anular un ticket COBRADO obliga a devolver o explicar el dinero**
- `ventas-fiscal-clientes-portal`: **Nota de crédito ≤ lo facturado (acumulado)**
- `ventas-fiscal-clientes-portal`: Orden de tarjetas único / zonas sin solaparse
- `identidad-empresas-planes-plataforma`: Admin de plataforma sin membresías (F5), sentido "membresía nueva para email de admin"
- `identidad-empresas-planes-plataforma`: Rol propio archivado no deja personas apagadas con ese rol reactivables
- `identidad-empresas-planes-plataforma`: Edición de sucursal respeta el alcance del actor
- `pantallas-vs-servidor`: `total_segun_factura` = `total_calculado`

---

# Mapas por módulo (tal como los entregó cada lectura)

## M1. Compras
#### A. MAPA (Invariante | Base | Servidor | Pantalla | Evidencia)

#### A1. Factura / comprobante del proveedor (`comprobante_de_proveedor`, `linea_de_comprobante`, `importe_por_alicuota`, `tributo_de_comprobante`)

| Invariante | Base | Servidor | Pantalla | Evidencia |
|---|---|---|---|---|
| Aislamiento por empresa | `empresa_id NOT NULL`, FK compuestas, RLS ENABLE+FORCE, 1 política por comando | contexto operativo | n/a | 0037:726-737; 0129:262-272; 0133 |
| Nada se borra, se anula con espejo | DELETE/TRUNCATE bloqueados (`sin_borrado`/`solo_insercion`), UPDATE solo de estado+anulación (`compras_solo_cambia_estado`), GRANT por columna | `anularElComprobanteDeProveedor` | botones | 0037:508-523, 604-606, 640-660, 676-720; anular-comprobante.ts:30-63 |
| Total calculado = neto+no gravado+exento+IVA+tributos | `cp_total_ck` | `calcularComprobante` | no calcula (cotiza al servidor) | 0037:309; comprobante.ts:367-389 |
| **Total del papel = total calculado (±0,01)** | **NADIE** (solo `>=0`) | solo AVISO `TOTAL_NO_COINCIDE`, no frena | muestra "no coincide" | comprobante.ts:308; registrar-compra-apoyo.ts:167 → **NADIE** |
| Cabecera (neto/IVA/tributos) = suma de hijas (líneas, importes por alícuota, tributos) | **NADIE** (cada tabla solo se cuida a sí misma) | único camino `calcularComprobante` + `guardar*` | n/a | 0037:277-309 vs 337-362 → **NADIE** a nivel base |
| `credito_fiscal_computable` ∈ {0, IVA} | solo `>=0` (sin `<= iva`) | `FACTURA_A` y empresa RI ⇒ IVA, si no 0; **notas siempre 0** | n/a | comprobante.ts:385; notas-de-credito.ts:195; 0037:281 |
| Tipo/clase coherentes | `cp_clase_tipo_ck`, `cp_forma_ck`, `cp_tipo_ck` | `leerFactura` (solo FACTURA) | 3 tipos de factura | 0037:305-308; factura.ts:77-81; modelo-de-factura.ts:17 |
| Alícuota ∈ 8 valores | CHECK en 3 tablas (8 valores) | zod `z.enum(ALICUOTAS_DE_COMPRA)` + `esAlicuotaDeCompra` | **ofrece 5 de 8** (falta 0, 2.5, 5) | 0037:324,339; comprobante.ts:82-91; modelo-de-factura.ts:21 → ver COM-01 |
| Tributo.tipo ∈ 7 | `tributo_tipo_ck` (7) | `leerTributo` acepta los 7 | **un solo campo → `PERCEPCION_SIN_CLASIFICAR`** | 0037:350-352; comprobante.ts:138-146; factura.ts:164-168 → COM-05 (PERCEP-1) |
| Tributo `descripcion`/`base_imponible`/`alicuota` | columnas + CHECK | `leerTributo` las lee | **ningún camino de entrada** (siempre NULL) | 0037:353-355; comprobante.ts:271-296 → COM-05 |
| Moneda ARS | `cp_moneda_ck` | `MONEDA_NO_SOPORTADA` | n/a | 0037:284; factura.ts:93-94 |
| Duplicado (proveedor, tipo, pv, número) no anulado | `cp_duplicado_uk` parcial | `exigirFacturaNueva` | aviso | 0037:313-314 |
| Un documento = una parte (evita doble carga por doble proveedor) | `parte_documento_uk` (0034) | CUIT obligatorio 1ª factura | campo CUIT | 0034:154; registrar-compra-apoyo.ts:136-139 |
| Idempotencia | `cp_clave_uk (empresa, clave)` + huella | `decidirPorHuella` | UUID por apertura | 0037:300-301 |
| **Fecha del comprobante razonable** | **NADIE** (solo `date`) | `esFechaCivil` (0001 a 9999) | texto libre | factura.ts:73-76,90; 0037:274 → COM-06 |
| **Período (mes de IVA)**: primer día de mes | `cp_periodo_ck` (solo día 1) | ventana `mes(fecha) <= periodo <= mes actual` (PERIODO-1b) | precarga + aviso | 0129:82-83; periodo.ts:25-35; registrar-compra-apoyo.ts:106; registrar-gasto.ts:119 |
| **Período ≥ mes de la fecha del comprobante** | **NADIE** (falta un CHECK trivial) | sí, pero el default sin período es "mes de la fecha" | la política "entra en el mes de carga" vive **solo acá** | periodo.ts:25-35; modelo-de-periodo.ts:13-17 → COM-06 |
| Punto de venta ∈ ficha activa | NADIE en base | `PUNTO_DE_VENTA_NO_DECLARADO` | n/a | registrar-compra-apoyo.ts:107-113 |
| **Tipo ∈ comprobantes que emite el proveedor** (`comprobante_de_la_ficha`) | tabla existe, ninguna FK ni trigger | **NADIE** lo exige al cargar (solo aviso de letra) | n/a | 0037:98-109; ficha.ts:265 (solo para pedidos); registrar-compra-apoyo.ts:163-166 → COM-10 |
| Alcance de sucursales | n/a (RLS solo empresa) | `exigirAlcanceDelComprobante`; **`registrarFactura` y `anularFactura` N3/N4 no lo llaman** | n/a | comun.ts:50-77; anular-factura.ts:23-62; registrar-factura.ts:52-90 → COM-07 |

#### A2. Gastos, rubros e imputación por sucursal (`rubro_de_gasto`, `imputacion_de_comprobante`, `ajuste_de_imputacion`, `imputacion_de_ajuste`)

| Invariante | Base | Servidor | Pantalla | Evidencia |
|---|---|---|---|---|
| Un gasto = FACTURA con CUIT | `cp_gasto_completo_ck` | **no pre-valida**; si el proveedor tiene DNI/CUIL el INSERT falla con `NO_TRADUCIDA` | pide CUIT solo si no hay documento | 0129:91; errores-por-restriccion-de-gastos.ts:13; registrar-compra-apoyo.ts:137-160 → COM-08 |
| Gasto: ≥1 renglón con rubro, ≥1 imputación; mercadería sin rubro ni imputación | trigger diferido `compras_gasto_coherente` | `leerGasto` | form | 0129:227-232 |
| Imputación suma EXACTA 100,00, única por (comprobante, sucursal NULLS NOT DISTINCT), % > 0 | `imputacion_de_comprobante_porcentaje_ck`, `_sucursal_uk`, trigger diferido `_suma_cien` | `repartoDelGasto` | `repartoCierraEnCien` (espejo) | 0129:108-111,200-213; reparto-del-gasto.ts:44-60 |
| Rubro activo y de la empresa | FK compuesta + trigger `linea_de_comprobante_rubro_activo` (FOR SHARE) | `bloquearCompartido` + `RUBRO_DE_GASTO_INACTIVO` | lista solo activos | 0129:150-170; registrar-gasto.ts:134-142 |
| Sucursal de la imputación existe y activa | FK compuesta (existe); **activa: solo servidor** | `SUCURSAL_NO_ENCONTRADA`/`INACTIVA` | lista | 0129:112; registrar-gasto.ts:145-153 |
| Alcance del gasto = todas las sucursales con %; "sin sucursal" exige TODAS | n/a | `alcanzaAlGasto` en registrar, ver, pagar, anular, ajustar | n/a | alcance-del-gasto.ts:18-26; registrar-gasto.ts:77; ajustar-imputacion-de-gasto.ts:100 |
| Ajuste de imputación: solo gasto, no anulado, número sin saltos, suma 100, solo inserción | `ajuste_de_imputacion_valido`, `_suma_cien`, solo_insercion | `sobreAjuste` (`IMPUTACION_CAMBIO`) | form | 0132:57-83,120-160; ajustar-imputacion-de-gasto.ts:100-108 |
| **Cargo del libro por centro de costo = imputación vigente** | **NADIE**: el ajuste "no toca el libro" | el cargo guarda el reparto ORIGINAL | muestra la vigente | 0132 (encabezado); registrar-gasto.ts:208-216 → COM-09 |
| **Neto por rubro × sucursal** | no se persiste (solo % por comprobante y total por sucursal en el libro) | algoritmo `prorratearConSobranteAlPrimero` por concepto (alícuota), no por rubro | n/a | reparto-del-gasto.ts:11-14 → COM-09 |
| Rubro nombre único (clave) | `rubro_de_gasto_nombre_uk` | `RUBRO_DE_GASTO_YA_EXISTE` | alta | 0129:115; errores-por-restriccion-de-gastos.ts:25 |
| **Reactivar rubro / código contable** | `GRANT UPDATE (activo)` (permite true) y columna `codigo_contable` | `crear` acepta código; **no existe `reactivar`** | **zod strict rechaza `codigoContable`** | 0129:251; entradas-de-rubros-de-gasto.ts:18 → COM-13 |
| Estado del gasto "pagado" | `pago_de_comprobante` existe | `estadoDeGasto` solo A_PAGAR/ANULADO | muestra "A pagar" aunque esté pagado | lectura-de-gastos.ts:101-102; modelo-de-gastos.ts:17,78 → COM-15 |
| NC/ND de un gasto cuenta en "gasto por rubro" | `cp_nivel_gasto_ck` las deja con sello GASTO pero naturaleza MERCADERIA | `insertar` de notas no manda `naturaleza` | lista filtra `naturaleza='GASTO' AND clase='FACTURA'` | 0129:90; notas-de-credito.ts:168-196; repositorio-de-gastos.ts:183-184 → COM-09 |
| Salida de caja "Gasto menor/Otro" lleva rubro | `movimiento_de_dinero_rubro_obligatorio_ck` **NOT VALID** (0 `VALIDATE` en todo el repo) | n/a | form | 0134:48-50 (conocido) |

#### A3. Pagos de factura, pagos a cuenta, anticipos, retenciones

| Invariante | Base | Servidor | Pantalla | Evidencia |
|---|---|---|---|---|
| Un pago vigente por factura | `pago_vigente_uk` parcial | `COMPROBANTE_YA_PAGADO` | n/a | 0037:445; pagos.ts:96-98 |
| Σ medios = importe del pago; cabecera coherente con líneas; uno por medio | trigger diferido `pago_compuesto_verificar`; `medio_de_un_pago_uno_por_medio_uk` | `resolverLosMedios` contra el NETO bajo bloqueo | no suma | 0103:40-69; pagos.ts:114; pago.ts:126 |
| **Importe del pago = total − notas de crédito vigentes** | solo `importe >= 0` (acepta 0) | `netoAPagar` bajo bloqueo; el libro además impone tope por imputación | pantalla no calcula | 0037:426; pagos.ts:110-114 → **SERVIDOR** (+libro) |
| Fecha de pago no futura | `pago_a_proveedor_fecha_futura` (solo pago a cuenta); `pago_de_comprobante`: **NADIE** | `fechaCivilHastaHoy` | n/a | 0133:166; pago.ts:46-48 |
| **Fecha de pago ≥ fecha del comprobante** | **NADIE** | **NADIE** | **NADIE** | (no existe en ningún archivo leído) → COM-11 |
| Efectivo ⇒ egreso de caja (misma transacción) | `pago_a_proveedor_verificar_medios`: caja iff efectivo (solo pago a cuenta). **`pago_de_comprobante` sin columna ni FK de caja** | `hayEfectivo && salida===null ⇒ SALIDA_DE_CAJA_INVALIDA`; vínculo por clave `egreso_pago_a_proveedor_<id>` | pide caja y motivo | 0133:207-235; pagos.ts:63-67,139; egreso-por-origen.ts:30-32 → COM-11 (NADIE en base) |
| Anular pago devuelve efectivo y espeja libro | UNIQUE `anula_a` (pago a cuenta), `pago_anulacion_ck` | `egresoDeCaja.anular` + `anularElPagoDeLaFactura` | hoja de anular | 0133:59; pagos.ts:225-232 |
| Pago a cuenta: espejo con mismos datos, no se anula una anulación | `pago_a_proveedor_valido`, `retencion_de_pago_valida` | `espejoDe` | n/a | 0133:154-200 |
| Retención: tipo ∈ 5, OTRA exige descripción | `retencion_de_pago_tipo_ck`, `_otra_ck` | `TIPOS_DE_RETENCION` (iguales) | pantalla ofrece los 5 | 0133:96,120; retencion.ts:13; modelo-de-cuenta.ts |
| Retención `archivo_id` (certificado) | columna sin GRANT INSERT | n/a | n/a | 0133:105 vs 345-346 → COM-16 |
| Aplicar anticipo a factura / deshacer / completar datos de retención | libro (tope por imputación) | casos de uso existen | **sin pantalla** | funciones.json:730,747 → COM-14 |
| Idempotencia en todo acto monetario | UNIQUE (empresa, clave) en recepción, comprobante, pago, pago a cuenta, ajuste, orden, devolución, conciliación | huella | UUID por apertura | 0037; 0066; 0084; 0132; 0133 |
| Auditoría en la misma transacción | n/a (convención) | `auditoria.registrar` en los casos de uso de escritura leídos | n/a | grep `auditoria.registrar` (ver D) |

#### A4. Notas de crédito / débito, reemplazo, anulación de factura

| Invariante | Base | Servidor | Pantalla | Evidencia |
|---|---|---|---|---|
| NC ⇒ factura asociada, misma empresa, mismo proveedor, factura REGISTRADA | `cp_asociado_ck` + trigger `compras_nota_de_credito_valida` | `leerNota` + chequeos previos | form | 0085:16-18,21-55; 0111:14-27; notas-de-credito.ts:125-146 |
| Σ NC no anuladas ≤ total de la factura (bajo FOR UPDATE) | trigger | previo (mensaje) | n/a | 0111:30-54 |
| Factura con notas vigentes no se anula | trigger `compras_factura_con_notas` | n/a | n/a | 0085:56-83 |
| Factura con pago vigente / conciliada / con pago a cuenta no se anula | **solo servidor** (+ el libro bloquea anular un cargo con imputaciones) | `anularElComprobanteDeProveedor` | n/a | anular-comprobante.ts:30-47 |
| **Letra de la NC = letra de la factura; fecha NC ≥ fecha factura** | **NADIE** | **NADIE** | **NADIE** | notas-de-credito.ts:107-159 (sin comparación) → COM-10 |
| **NC/ND con tributos** | `tributo_de_comprobante` admite | `calcularComprobante` se llama sin `tributos` | form sin campo | notas-de-credito.ts:149-160 → COM-05 |
| Reemplazo: reemplazada anulada, mismo proveedor, una vigente por original | trigger diferido + `cp_reemplazo_vigente_uk` | `frenos-del-reemplazo` | pantalla | 0112:16,22,45 |

#### A5. Recepción, orden, devolución, conciliación, diferencias

| Invariante | Base | Servidor | Pantalla | Evidencia |
|---|---|---|---|---|
| Peso variable ⇒ peso real; precio/importe/costo juntos o nulos | `linea_de_recepcion_peso_real_ck`, `_sin_precio_ck` | `calcularLinea` | form | 0037:244-246 |
| Asignado ≤ recibido y ≤ facturado; saldos solo por trigger anidado | CHECK tope + `asignacion_aplicar` + `compras_saldo_solo_por_disparadores` | `repartirConciliacionDeAtajo` | n/a | 0037:259,545-600; factura.ts:183 |
| Stock de la línea = renglón de movimiento | FK `movimiento_id` + CHECK `_stock_ptr_ck`; **cantidad no se compara** | alta transaccional con stock | n/a | 0037:248 → SERVIDOR (ver C13) |
| N3/N4: entradas ≤ recibido; recepción pendiente/confirmada | `compras_entrada_de_linea_validar`, `recepcion_pendiente_ck`/`_confirmada_ck` | `confirmarRecepcion` | form | 0063:54-58,175 |
| Orden: transiciones, no recibir de más, proveedor igual | triggers `compras_orden_cambia`, `compras_vinculo_de_orden_valida` | casos de uso | form | 0066:98-340 |
| Devolución ≤ recibido, recepción confirmada y del mismo proveedor | `compras_linea_de_devolucion_valida` | `devolverAlProveedor` | form | 0084:150-190 |
| Diferencias: tolerancias no definidas ≠ 0 (todo queda ABIERTA) | CHECKs de estado/resolución | `SIN_TOLERANCIAS` | **ni listar ni resolver ni configurar tolerancias** | diferencias.ts:18-31,236-243; funciones.json:776,1057 → COM-14 |

#### A6. Exportación (Excel de compras)
| Invariante | Base | Servidor | Pantalla | Evidencia |
|---|---|---|---|---|
| Solo compras N1/N2 confirmadas, por fecha del comprobante (no por período de IVA) | n/a | consulta `recepcion … nivel in (COMPRA_SIMPLE, CON_COMPROBANTE)` | ruta de descarga | repositorio-de-exportacion-de-compras.ts:101,114; repositorio-de-recepciones.ts:17 → COM-04 |
| Alcance de sucursales y `costos.ver` | n/a | `sucursalesDelActor` + acciones declaradas | n/a | exportar-compras.ts:93-96 |

---------------------------------------------------------------------------------------------------

## M2. Caja, cierre, cuenta corriente, saldos de partes
### (A) MAPA: invariante | base | servidor | pantalla | evidencia

Convención: BASE = CHECK/UNIQUE/FK/trigger/RLS/GRANT por columna. "—" = no aplica. **SOLO PANTALLA** / **NADIE** = problema (no hay ninguno de los dos; las celdas con **SOLO SERVIDOR** son para marcar lo que no tiene red en la base).

#### A.1 caja

| Invariante | Base | Servidor | Pantalla | Evidencia |
|---|---|---|---|---|
| Movimiento solo de solo-inserción (no UPDATE/DELETE/TRUNCATE) | trigger `solo_insercion` + GRANT INSERT por columna | — | — | 0027:661-663, 1613 |
| Movimiento solo en sesión ABIERTA de jornada ABIERTA | trigger `movimiento_caja_validar_alta` (FOR SHARE / toque de la sesión según aislamiento) | `armarRegistrarSalidaDeDinero` etc. vuelven a pasar por `registrarEgresoEnTx` | la página no ofrece caja cerrada | 0027:539-600; registrar-salida-de-dinero.ts:~330 |
| Signo del importe por clase, tope 999999999.99, ARS | CHECK `movimiento_caja_signo_ck`, `_tope_ck`, `_moneda_ck` | `decidirSalidaDeDinero` | CampoImporte | 0027:509-518 |
| Anulación = espejo exacto, una sola vez, misma sesión | FK compuesta `anula_fkey`, UNIQUE `movimiento_caja_anula_uk`, trigger (clase, medio, cuenta, importe) | `decidirAnulacion` | hoja de anular | 0027:502-504, 590-612; 0091:~300-345 |
| Cobro con origen no se anula desde caja (salvo entrada de dinero) | trigger | `decidirAnulacion` | — | 0091 (cuerpo nuevo de `movimiento_caja_validar_alta`) |
| Idempotencia (clave+huella) | UNIQUE `(empresa_id, clave_idempotencia)`, CHECK forma clave/huella | `decidirPorHuella` | clave por intento | 0027:505, 529-535 |
| Un solo FONDO_INICIAL por sesión | UNIQUE parcial `movimiento_caja_fondo_uk` | `abrirSesion` | formulario de apertura | 0027:536 |
| **Que toda sesión TENGA fondo** | **SOLO SERVIDOR** (la base solo limita a uno, no exige que exista) | `abrirSesion` inserta sesión + fondo juntos | — | 0027:536; ver CAJ-6 |
| Una sesión vigente por caja | UNIQUE parcial `sesion_caja_vigente_uk` | `abrirSesion` | — | 0027:342 |
| Sello de sesión (zona, corte, fecha) = fórmula vigente | trigger `sesion_caja_validar_alta` (usa `fecha_de_negocio`) | `fechaDeNegocio` (misma fórmula, hay prueba de paridad) | — | 0027:345-398; abrir-sesion.ts:161 |
| Cierre de sesión: arqueo con una línea por (medio, cuenta) + efectivo, esperado = Σ real, efectivo = billetes + monedas | trigger diferido `sesion_caja_cierre_completo` → `sesion_caja_verificar_cierre` | `cerrarSesion` | formulario de cierre | 0027:933-992, 1013 |
| Denominaciones de billete | CHECK `arqueo_billete_denominacion_ck` | `DENOMINACIONES_DE_BILLETES` (misma lista) | viene de la página (misma lista) | 0027:858; arqueo.ts:25-26 |
| Foto de caja al cerrar la jornada cuadra con movimientos/correcciones/declaraciones | trigger diferido `cierre_de_caja_verificar` (reemplazado en 0115) | `aporte-de-caja` | pantalla de cierre | 0027:1428-1556, 1562; 0115 |
| Jornada CERRADA ⇒ sesiones cerradas | **SOLO SERVIDOR** (control BLOQUEA `caja.sesiones_sin_cerrar`; la base no mira sesiones al cerrar la jornada) | `impedimentosDeCaja` + `cerrarJornada` | — | controles-del-dia.ts (`sesionesSinCerrar`), 0026:91-138; ver CIE-1 |
| Jornada CERRADA ⇒ existe cabecera `cierre_de_caja_de_jornada` | **NADIE** (la base valida la cabecera si se inserta, no que exista) | solo si el módulo caja está activo (`aportesDeLaEmpresa`) | — | 0027:1562; cierre/comun.ts:66-77; ver CIE-1 |
| Medio ↔ cuenta de cobro (tipo, sucursal, activa) | función única `par_de_cobro_validar` | dominio `medios` | selectores | 0027:84-134 |
| Salida de dinero: forma por sentido, egreso del mismo importe, tope de devolución con bloqueo | CHECK `forma_ck`, trigger `movimiento_de_dinero_validar_alta`, advisory lock | `decidirSalidaDeDinero` | formulario | 0091:63-75, 142-215 |
| Egreso por medio ≠ efectivo exige su acto de salida | trigger diferido `movimiento_caja_egreso_con_acto` | `registrarSalidaDeDineroPorOtroMedio` | **sin pantalla** (ver CAJ-3) | 0091:~225-245, 255 |
| Rubro obligatorio en GASTO_MENOR/OTRO | CHECK `rubro_obligatorio_ck` **NOT VALID** (conocido) | `decidirImputacionDeLaSalida` | selector de rubro | 0134:46-50 |
| Rubro no admitido en otras categorías, solo con SALIDA | CHECK `rubro_admitido_ck`, `imputacion_ck` (valen sobre todo lo guardado) | idem | selector solo si categoría lo lleva | 0134:38-44 |
| Rubro inactivo no entra | trigger `movimiento_de_dinero_rubro_activo` (FOR SHARE) | `tx.rubros.tomarCompartido` | — | 0134:53-72; registrar-salida-de-dinero.ts:~244 |
| Sucursal imputada: de la empresa | FK compuesta `sucursal_imputada_fkey` | `exigirAlcance` + `destino.activa` | selector | 0134:32-34; registrar-salida-de-dinero.ts:~252-262 |
| **Sucursal imputada: dentro del alcance de quien carga, activa** | **SOLO SERVIDOR** (la base solo exige FK) | sí | selector filtrado | ver CAJ-5 |
| Tercero: nombre XOR empleado miembro activo | CHECK `tercero_ck`; FK persona | `esMiembroActivo` | **solo nombre** (no hay camino para empleado) | 0091:~75; entradas-de-sesion-de-caja.ts:260; ver CAJ-2 |
| Sentido ENTRADA (ingreso de dinero con cobros que cuadran) | CHECK + trigger de cuadre diferido | **ningún caso de uso la escribe** | **sin pantalla** | 0091:251-253; ver CAJ-1 |
| Aislamiento por empresa | RLS FORZADA, política por `app_empresa_id()` | — | — | 0027:1678-1692 |
| Aislamiento por SUCURSAL | **SOLO SERVIDOR** (RLS es solo por empresa; el alcance lo aplica `exigirAlcance`) | sí | sucursal elegida | 0027:1678-1692; comun.ts |

#### A.2 cierre

| Invariante | Base | Servidor | Pantalla | Evidencia |
|---|---|---|---|---|
| Una jornada por (empresa, sucursal, fecha) | PK | `asegurarAbiertaEnTx` | — | 0026:62 |
| Máquina de estados ABIERTA→EN_AUDITORIA⇄ABIERTA, →CERRADA, CERRADA congelada | trigger `jornada_validar_cambio` (también al dueño de la base) | casos de uso | botones | 0026:91-138 |
| Estado manda sobre marcas (quién/cuándo/huella) | CHECK `jornada_estado_marcas_ck`, personas = `app_persona_id()` | — | — | 0026:71-78, 111, 128 |
| No se borra jornada | triggers `jornada_sin_borrar`, `_sin_truncate` | — | — | 0026:155-158 |
| Foto de controles solo con la jornada pasando a CERRADA en esa tx, solo inserción | trigger `control_de_jornada_validar_alta` (xmin) + `solo_insercion` | `guardarControles` | — | 0026:204-226 |
| Reconocer solo un control RECONOCIBLE con hallazgos, con quién y cuándo | CHECK `control_reconocido_ck` | `reconocimientosValidos` | casilla por control | 0026:189-193 |
| No cerrar con controles BLOQUEA ni con RECONOCIBLE sin reconocer; huella vista = huella actual | **SOLO SERVIDOR** (J6: la base no sabe de módulos) | `decidirCierre` | muestra controles | 0026:31-33 (J6); cerrar-jornada.ts:~178-190 |
| Un aporte que falla impide cerrar | — | `APORTE_NO_DISPONIBLE` | — | cierre/comun.ts:92-100 |
| Aportes de módulos APAGADOS/en desarrollo no cuentan | — | `aportesDeLaEmpresa` | — | cierre/comun.ts:66-77 |
| Controles INFORMA de ventas a cuenta corriente visibles | — | el servidor los calcula | **no se muestran** (sin texto aprobado) | modelo-del-cierre.ts:56-61, 190; ver CIE-2 |

#### A.3 cuenta_corriente

| Invariante | Base | Servidor | Pantalla | Evidencia |
|---|---|---|---|---|
| Una ficha por cliente y empresa | UNIQUE `cuenta_cliente_parte_uk` | `habilitar` | — | 0106:51 |
| Solo parte ACTIVA, rol CUSTOMER activo, con CUIT y nombre (alta y reactivación) | trigger `cuenta_del_cliente_validar` | `habilitar` | selector (aviso sin CUIT) | 0106:63-107 |
| Plazo 1..365, límite 0..999999999.99 | CHECK `plazo_ck`, `limite_ck` | `plazoValido`, `limiteValido` | campo libre con dígitos máx | 0106:41-42; condiciones.ts:30-31 |
| Suspendida ⇔ motivo | CHECK `suspension_ck` | `decidirCambioDeEstado` | formulario de suspender | 0106:55 |
| Ficha no se borra, identidad inmutable, UPDATE por columna | triggers + GRANT | — | — | 0106:112-127 |
| **Límite de crédito (saldo + venta ≤ límite, o aprobación con permiso y motivo)** | **SOLO SERVIDOR** (0106 dice "el límite acá solo se GUARDA") | `excesoDelLimite`, `aprobarExcesoEnTx` | diálogo de aprobar | 0106:5; cargar-venta.ts:114-120 |
| **Cargar a cuenta solo con ficha HABILITADA** | **SOLO SERVIDOR** (ningún FK/trigger liga el asiento a la ficha) | `cargarVentaEnTx` | selector de clientes | cargar-venta.ts:105-110; 0092:268-330 |
| Cargo = 1 asiento por ticket (idempotente) | UNIQUE `asiento_de_saldo_origen_uk` + clave determinista | `claveDelCargoDeVenta` | — | 0092:117; cargo-de-venta.ts |
| Cobranza cobra el cargo ENTERO | — (la base admite imputación parcial) | `cobrarVentaEnTx` compara importes | importe se muestra, no viaja | cargar-venta.ts:201; modelo-de-cobrar-a-cuenta.ts:21 |
| Vencimiento = fecha del TICKET + plazo | — | `sumarDiasCiviles` | — | cargar-venta.ts:122 |
| "Hoy" para vencida y antigüedad | — | `hoyEnArgentina` (UTC-3 fijo) | — | fecha-civil-hasta-hoy.ts:29; ver-estado-de-cuenta.ts:150 |

#### A.4 saldos_de_partes (el libro)

| Invariante | Base | Servidor | Pantalla | Evidencia |
|---|---|---|---|---|
| Solo inserción en asiento, distribución, imputación; derivados solo por disparador (profundidad ≥ 2) | `solo_insercion`, `libro_saldo_guardia`, GRANT por columna | — | — | 0092:255, 541-566, 575-582 |
| Clase existe para el sentido y el signo del importe es el de la clase | FK `clase_fkey` + trigger (solo ORIGINAL) | `armarAsiento` | — | 0092:300-309; asiento.ts:~120 |
| Importe ≠ 0, tope, ARS | CHECK | `importeValido` | — | 0092:94-96; asiento.ts:~85 |
| Espejo = original con importe invertido, mismo origen, misma parte/sentido, una vez | FK compuesta `anula_fkey`, UNIQUE `anula_uk`, CHECK `espejo_ck`, trigger | `anularAsientoEnTx` | — | 0092:78-80, 335-350 |
| No se anula un asiento con algo imputado / no se imputa uno anulado | CHECK `saldo_de_asiento_anulado_ck` + `NOT anulado` en UPDATE | — | — | 0092:201, 400-418 |
| Imputación: mismo parte y sentido, saldante<0 saldado>0, no sobre espejos, tope por asiento, piso por par | FKs compuestas, trigger, CHECKs `tope_ck`/`no_negativo_ck` | `imputarEnTx` | — | 0092:137-141, 379-418, 197-201 |
| Distribución por centro de costo suma EXACTO el importe, del mismo signo; el espejo la niega | trigger diferido | `distribucionValida` | — | 0092:445-500, 509-516 |
| Saldo de parte = Σ asientos | derivado por trigger `asiento_de_saldo_aplicar` (UPSERT con bloqueo) | — | — | 0092:343-356 |
| Parte anonimizada no admite asientos (incluye espejos); inactiva no se endeuda más | trigger | — | — | 0092:283-326 |
| fecha_negocio la fija la base (zona de la EMPRESA, corte 00:00) | trigger | no se manda | — | 0092:277 |
| Origen único por (tipo, id, orden) | UNIQUE parcial | `porOrigen` devuelve el existente | — | 0092:117; registrar-asiento.ts:40-46 |
| Rol de la parte (CUSTOMER / PROVEEDOR) acorde al sentido | **NADIE** en el asiento (solo la ficha de cuenta corriente mira CUSTOMER, y solo al habilitar; el pago a proveedor mira PROVEEDOR en 0133) | cada llamador | — | 0092:268-330 (solo mira `parte.estado`) |
| Permiso para escribir asientos | — (las funciones `*EnTx` solo exigen actor) | **cada llamador** | — | comun.ts:9; registrar-asiento.ts:26 |

---------------------------------------------------------------------------------------------------

## M3. Stock, catálogo, producción, listas, comandas, salón
### (A) MAPA: dónde se hace cumplir cada invariante

### stock

| Invariante | Base | Servidor | Pantalla | Evidencia |
|---|---|---|---|---|
| Saldo = suma de renglones; saldo solo lo escribe el libro | trigger `renglon_de_movimiento_aplicar` + `saldo_de_stock_solo_por_movimientos` (pg_trigger_depth) | sí | n/a | 0030_stock.sql:685-731 |
| Movimiento inmutable, sin borrado | `solo_insercion`, `sin_truncate`, sin DELETE/UPDATE | sí | n/a | 0030_stock.sql:891-905, 922-948 |
| Idempotencia | UNIQUE (empresa_id, clave_idempotencia), huella | sí (repetición por clave+huella) | clave en formulario | 0030_stock.sql:228; movimiento-en-tx.ts:100-127 |
| Anulación sin borrar, una sola vez, espejo exacto | UNIQUE (empresa_id, anula_a), CHECK clase=ANULACION⇔anula_a, trigger diferido espejo | sí (`MOVIMIENTO_YA_ANULADO`, `esAnulable`) | pantalla anular | 0030_stock.sql:230,242,780-800; anulaciones.ts:36-115 |
| Transferencia suma cero, 2 depósitos | trigger diferido `movimiento_de_stock_coherente` | sí | sí | 0030_stock.sql:734-800 |
| Signo por clase (entrada solo suma, salida solo resta) | trigger diferido | sí | sí | 0030_stock.sql:760-770 |
| Existencia negativa (PERMITIR/AVISAR/BLOQUEAR) | trigger, SOLO si clase SALIDA/TRANSFERENCIA | idem (`seControla`) | confirmación | 0030_stock.sql:701; control.ts:49 |
| Existencia negativa en AJUSTE y en ANULACION de una ENTRADA | **NADIE** (excluidos por diseño en ambas capas) | `armarAjustar` "nunca se bloquea" | no | movimientos.ts:312-316; anulaciones.ts:30; ver hallazgo STK-NEG-1 |
| Depósito: uno de venta por sucursal, activo y NORMAL; CUARENTENA/RECHAZO no venden | UNIQUE parcial + CHECK + trigger | sí | alta ofrece 3 usos | 0030_stock.sql:111,114,830-834; depositos.ts:71-72 |
| Artículo = producto controlable, unidad = unidad base, inmutable | FK compuesta a producto + trigger | sí | n/a | 0030_stock.sql:131-140, 395-427 |
| Control de lote: modo LOTE / LOTE_Y_VENCIMIENTO, con_calidad | CHECK modo | sí (lotes.ts:61-96) | **SOLO UN CAMINO** (fijo en LOTE_Y_VENCIMIENTO, sin calidad) | lotes-escritura-web.ts:66-70; ver STK-CAL-1 |
| Cambio de calidad de lote (4 estados) con motivo | CHECK + trigger `calidad_de_lote_*` | sí (`decidirCambioDeCalidad`) | **NADIE** (sin pantalla) | funciones.json:1880-1885; calidad.ts:8 |
| Suma de lotes = saldo del artículo | trigger diferido `saldo_de_lote_cierra_con_el_nucleo`, `renglon_cubierto_por_lotes` | sí | n/a | 0032_lotes_y_recetas.sql:533,583-632 |
| Receta sin ciclos y ≤5 niveles | trigger diferido, SOLO hacia abajo desde el producto guardado | sí, hacia abajo y hacia arriba | n/a | 0032:191-232; arbol-de-recetas.ts:3-10; ver STK-ARB-1 |
| Costo promedio por (depósito, artículo) | FK al saldo, CHECK costo > 0, cantidad_valorizada ≥ 0 | **SOLO SERVIDOR** (`costearMovimiento`) | n/a | 0031:55-66; costos.ts:120-215; ver STK-COSTO-1 |
| Cada renglón tiene su costo congelado | solo inserción, solo en la misma tx; **no obliga a que exista** | sí | n/a | 0031:87-100; costos.ts:208-222 |
| Costo nunca cero | CHECK > 0 en costo_de_articulo y costo_de_renglon | sí | n/a | 0053:27-33 |
| Fecha de negocio la fija la base | trigger `movimiento_de_stock_preparar` | sí | n/a | 0030_stock.sql:586-607 |
| Producto oculto no recibe existencia | trigger (0049) | sí | sí | 0049_producto_oculto_en_stock.sql:1-12 |
| Aislamiento por empresa | RLS FORCE + FK compuestas | sí | n/a | 0030_stock.sql:954-1051 |
| Aislamiento por sucursal | **SOLO SERVIDOR** (RLS es por empresa) | `exigirAlcanceDeSucursal` en comandos, `alcance` en consultas | menú | anulaciones.ts:56-60; consultas/*.ts (12 archivos con `alcance`) |
| Permisos | no (server) | `autorizar(...)` por acción | oculta botones | movimientos.ts:225-230 |

### catalogo

| Invariante | Base | Servidor | Pantalla | Evidencia |
|---|---|---|---|---|
| Precio = fila nueva (solo inserción), vigencia estrictamente creciente | trigger `precio_de_venta_validar` + UNIQUE vigencia | sí (µs+1) | n/a | 0025_catalogo.sql:281-301, 479-550; cambiar-precio.ts:67 |
| Precio en ARS con IVA incluido, numeric exacto con cota | CHECK moneda, iva_incluido, precio < 1e12 | sí (texto decimal) | n/a | 0025:287-291 |
| Precio de la empresa exige alcance TODAS | no | `exigirAlcanceTotal` | n/a | cambiar-precio.ts:91-96 |
| Alícuota del producto ∈ 6 valores con IVA | CHECK (0075) | `esAlicuotaDelProducto` | form | 0075:32-33; producto.ts:119 |
| `se_vende` = clase vende ∧ alícuota ∧ ¬falta_completar | columna GENERATED | lee la columna | n/a | 0025:162-164 |
| Clase de uso inmutable, no vendibles sin alícuota/sección | CHECK `producto_clase_sin_venta_ck`, sin GRANT UPDATE sobre clase_de_uso | sí | alta rápida solo ofrece 3 clases (la ficha completa las 5) | 0025:177-179, 664-666; modelo-de-alta-rapida.ts:17-19 |
| Nombre/código/código de barras únicos por empresa | UNIQUE índices | sí | n/a | 0025:187-189 |
| Una variante por producto, obligatoria, una sola elección | CHECK + índice único parcial | sí | n/a | 0025:219-224 |
| Lectura pública solo de lo vendible, activo, con sección, no oculto | RLS cubre activo/sección/clase; **no cubre `oculto` (disponibilidad_de_producto) ni `falta_completar`** | lector filtra `oculto` | n/a | 0044:81-85; lector-publico-de-carta.ts:205-224; ver CAT-PUB-1 |
| Aislamiento por empresa en carta pública | RLS por `carta_publica.codigo`, solo EN_LINEA | sí | n/a | 0044:55-110; 0096:42 |

### produccion

| Invariante | Base | Servidor | Pantalla | Evidencia |
|---|---|---|---|---|
| Máquina de estados ABIERTA→CERRADA/CANCELADA/ANULADA, cierre con consumo y producto | trigger `orden_validar` + CHECK `orden_estado_coherente_ck` | sí | sí | 0033:119,183-303; cerrar-orden.ts |
| Obtenida = la del libro; lo real se carga solo al cerrar, una vez | triggers | sí | form cerrar | 0033:268,339,351 |
| Costo de la orden congelado = Σ consumo × costo ÷ obtenido | solo CHECK de coherencia estado/costo | **SOLO SERVIDOR** el cálculo | n/a | 0033:117; costo-de-orden.ts:34-48 |
| Costo de la orden > 0 (como el stock) | `orden_costo_ck` permite 0 (>= 0) | servidor ya no declara cero (cierra SIN_COSTO) | n/a | 0033:83; cerrar-orden.ts:264-268; ver PRO-COSTO-1 |
| Número de orden sin huecos por empresa | contador solo por órdenes + UNIQUE (empresa, numero) | sí | n/a | 0033:60-62,105,169 |
| Depósitos de la orden NORMALES, receta del producto | trigger | sí | n/a | 0033:203-217 |

### listas

| Invariante | Base | Servidor | Pantalla | Evidencia |
|---|---|---|---|---|
| Lista ∈ {MARCAS_DE_TARJETA, MOTIVOS_DE_RECHAZO} | CHECK | `listaDesdeTexto` | plataforma:/listas | 0027_caja.sql:681; valor-de-lista.ts:30-38 |
| Nombre único por lista sin mayúsculas ni acentos | índice con collation ICU | solo delega | n/a | 0027:670,689 |
| Una «Otra» fija por lista, no se renombra ni desactiva | índice único parcial + trigger | `VALOR_FIJO` | n/a | 0027:686,691,707-719 |
| Solo plataforma (ADMIN) escribe; las empresas solo leen | GRANT solo a `pedernal_plataforma` + RLS RESTRICTIVE | sí | consola de plataforma | 0027:1639-1641,1747-1756 |
| Largo 40 = el del CHECK | CHECK `valor_de_lista_nombre_ck` | constante `LARGO_MAXIMO_DEL_NOMBRE_DE_VALOR` | n/a | valor-de-lista.ts:24 |

### comandas

| Invariante | Base | Servidor | Pantalla | Evidencia |
|---|---|---|---|---|
| Número de envío sin huecos por cuenta | trigger `contador_sin_huecos` + UNIQUE | sí | n/a | 0038_salon.sql:546-573,736 |
| Impresión inmutable (papel = foto), solo inserción | solo inserción en envío/renglón/aviso | sí | n/a | 0038:557-600,621-645 |
| Una anulación por línea | UNIQUE `aviso_linea_uk` | sí | n/a | 0038:639 |
| Nota libre ≤120 y misma que la foto del envío | CHECK + triggers | sí | form | 0104:32-34 |
| Cantidad de renglón de papel ≤ 9999 = tope de la línea de venta | CHECK en las 3 tablas | `CANTIDAD_MAXIMA_POR_LINEA` | n/a | 0038:594,627; 0028:154; cantidad-de-linea.ts:8 |
| Impresora: uso COMANDA/TICKET, papel 58/80, nombre único por sucursal | CHECK + UNIQUE | `esUso...` | form ofrece los 2 y los 2 | 0038:653-662; modelo-de-impresoras.ts:24-25 |
| Impresión de documento tipo TICKET | CHECK ofrece TICKET | `tipoDeDocumento` acepta | **NADIE** lo dispara (la pantalla solo tipa COMANDA|ANULACION) | impresion.ts:19; ImpresionDelDocumento.cliente.tsx:23; ver COM-TKT-1 |

### salon

| Invariante | Base | Servidor | Pantalla | Evidencia |
|---|---|---|---|---|
| Mesa: número 1-99 único por sucursal (también desactivadas), grilla 14×9, casillas únicas | CHECK + UNIQUE + índice parcial + trigger `mesa_celdas_cuadran` | sí (constantes iguales) | form | 0038:356-389,425-446; mesa.ts:15-17 |
| Sillas 1-40, comensales 1-99, suma de unión ≤99, excede derivado | CHECK + columna GENERATED | `capacidad.ts` mismas constantes | form | 0128:17,29-30,101-105; capacidad.ts:13-18 |
| Ocupación: cuenta y mesa de la misma sucursal | trigger `ocupacion_validar` | sí | n/a | 0128:48-63 |
| Cuenta de mesa: a lo sumo una abierta por mesa | índice único parcial por ancla (opaca) | sí | n/a | 0028:134 |
| Ancla `salon.mesa` apunta a una mesa existente, activa, de la misma sucursal | **NADIE** (ancla_tipo/ancla_id opacos, sin FK ni trigger) | **SOLO SERVIDOR** (`mesaDelAlcance`) | n/a | 0028:104-105; mesas.ts:234-250; cuenta-de-mesa.ts:8; ver SAL-ANCLA-1 |
| No desactivar mesa con cuenta abierta | **NADIE** | **SOLO SERVIDOR** (`cuentaAbiertaPorAncla` → `MESA_CON_CUENTA`) | n/a | mesas.ts:234-250 |
| División: n partes declaradas = n cuentas hijas (2-12) | trigger diferido `division_partes_cuadran` + CHECK | tope por ítems 10 (servidor) y 12 por porcentaje | form | 0038:518-545; 0052:26-30 |
| Copias de línea cuadran (cantidad o importe) y no se recotizan | trigger diferido `copias_cuadran` | sí | n/a | 0038:232-320 |
| Unión: una cuenta origen una sola vez, mesas distintas | UNIQUE + CHECK | sí | n/a | 0038:464-466 |

---


## M4. Ventas, fiscal, clientes, portal
### (A) MAPA: invariante | base | servidor | pantalla | evidencia

Leyenda: B = base (CHECK/UNIQUE/FK/trigger/RLS/GRANT), S = servidor (caso de uso/dominio), P = pantalla. **SOLO PANTALLA** y **NADIE** = problema.

#### A.1 ventas

| Invariante | Base | Servidor | Pantalla | Evidencia |
|---|---|---|---|---|
| Total de la cuenta = Σ líneas vigentes (mitad hacia arriba, una vez) | B (trigger diferido) | S | — | 0028:415-439; 0038:80-100 (`coalesce(importe_fijo, precio×cantidad)`) |
| Precio de la línea = base + Σ recargos (salvo precio ABIERTO) | B (trigger diferido `linea_precio_cuadra`) | S | — | 0028:940, 0028:178 (`linea_precio_abierto_ck`) |
| Línea inmutable, solo se anula con cuenta ABIERTA y motivo | B | S | — | 0028:181 (`linea_anulada_ck`), 0028:937-939 |
| Ticket sale de cuenta CERRADA, misma sucursal y mismo total | B | S | — | 0028:603-607 (`ticket_cuenta_invalida`) |
| Número de ticket sin huecos por sucursal | B (trigger diferido) | S | — | 0028:569-582, 0028:947 |
| Ticket inmutable salvo estado/ejemplar; transiciones EMITIDO→COBRADO/ANULADO, COBRADO→ANULADO, CORTESIA→ANULADO | B | S | — | 0028:636-680 |
| Σ renglones = grupo = total del ejemplar (ejemplar solo-inserción) | B (diferido) | S | — | 0028:961-966 |
| Total 0 ⇒ solo CORTESIA/ANULADO | B | S | P (diálogo venta a cero) | 0028:245 |
| Una cobranza por ticket; clave e huella únicas; Σ aplicaciones = total del ejemplar cobrado | B | S | — | 0028:312-314, 0028:970-973 |
| **El cobro de caja existe, es de esa cobranza, de esa sucursal y su importe = la aplicación** | **NADIE en base** (columnas opacas) | S (puerto de caja en la misma tx) | — | 0028:297, 0028:319-330; cobrar.ts:145 → **VFCP-3** |
| Anulación nunca borra (ejemplar ANULACION + `ticket_correccion`, solo-inserción) | B (sin_borrado, solo_insercion) | S | P | 0028:978-1000 |
| **Un ticket con comprobante fiscal vigente no se anula** | **NADIE en base** | S (`consultarComprobanteDelTicket`) | — | 0028:650-653 (transición libre); anular-ticket.ts:127-134 → **VFCP-2** |
| **Anular un ticket COBRADO obliga a devolver o explicar el dinero** | **NADIE** (solo control informativo del cierre) | S (no toca caja, por diseño) | P (hoja de devolver aparte) | anular-ticket.ts:54 → **VFCP-9** |
| Puntero `documento_de_ticket`: solo ticket EMITIDO/COBRADO, ejemplar vigente, un vigente por ticket | B | S | — | 0108 (`documento_validar_alta`), 0029:89 |
| **El comprobante del puntero es de ese ticket (total, sucursal, receptor, origen)** | **NADIE en base** | S (`TOTAL_NO_COINCIDE`, `PUNTO_DE_VENTA_DE_OTRA_SUCURSAL`) | — | emitir-comprobante.ts:148-149,248-249; 0029:68-86 → **VFCP-2** |
| Idempotencia de cobrar/anular/facturar (clave + huella) | B (UNIQUE `empresa_id, clave`) | S (`CLAVE_REUTILIZADA`) | P (clave por intento) | 0028:313,353; 0029:84 |
| Aislamiento por empresa | B (RLS forzada, FK compuestas) | S | — | 0028:1050-1128 |
| **Aislamiento por SUCURSAL** (alcance de la persona) | **NADIE en base** (RLS solo mira empresa) | S (`exigirAlcance`) | — | 0028:1099 (`ticket_app_leer` solo por empresa); comun.ts:73 → **VFCP-10** |
| Jornada cerrada no admite ventas nuevas | **NADIE en base** (J6 de 0026: la base no mira otros módulos) | S (`exigirJornadaAbierta`) | — | 0026:31; comun.ts:103; anular-linea.ts:30-31 y anular-cuenta.ts:19 deliberadamente NO la miran → **VFCP-11** |
| Dinero con `numeric` exacto, moneda ARS explícita, cota superior | B | S | — | 0028:108-109,151-154 |
| Venta a cuenta corriente ⇒ cargo en el libro en la misma transacción | **NADIE en base** (módulo ajeno) | S | — | vender-a-cuenta.ts:121-135; cobrar.ts:141,248; anular-ticket.ts:171 → **VFCP-19** |
| Salida de stock por ejemplar original, una sola vez | B en stock (UNIQUE origen) | S | — | 0030:246-247; anular-ticket.ts:186-196 → **VFCP-19** |
| Enumerado `ejemplar.tipo='CORRECCION'` y `ticket_correccion.tipo='CORRECCION'` | B lo permite | **NADIE lo escribe** | — | 0028:258,341; casos-de-uso sin `corregir*` → **VFCP-12** |

#### A.2 fiscal (facturación)

| Invariante | Base | Servidor | Pantalla | Evidencia |
|---|---|---|---|---|
| Importes: total = neto+IVA+exento+no gravado, cotas, positivos | B | S | — | 0009:180-186 |
| Letra C sin IVA y precio final | B | S | — | 0009:172,186 |
| Renglones y desglose suman el total; desglose por alícuota = Σ de sus renglones; letra C sin alícuotas | B (diferido `comprobante_cuadra`) | S | — | 0009:741-806 |
| **IVA de cada alícuota = neto × tasa** | **NADIE en base** (solo se verifican sumas) | S (`calculo-de-renglones.ts`) | — | 0009:318-330,741-806 → **VFCP-7** |
| **Letra ↔ condición IVA del emisor y del receptor** | **NADIE en base** | S (`letraParaFactura`) | P (no se muestra) | letra-de-comprobante.ts:20-29; 0009:157,172 → **VFCP-6** |
| Un solo comprobante vigente por origen/emisor/clase; RECHAZADO/DESCARTADO liberan | B | S | — | 0009:280-281 |
| **…pero SIN `ambiente`: homologación y producción comparten identidad y vigencia** | B (mal acotada) | S (lectura sin `ambiente`) | — | 0009:280; lecturas-de-vigencia.ts:38-46,72-80 → **VFCP-1** |
| Número único por serie/ambiente; un comprobante en vuelo por serie | B | S | — | 0009:285-289 |
| Ciclo de estados (tabla de 49 pares) idéntico en dominio y base | B (trigger) | S | — | 0009:621-690; estados-de-comprobante.ts:36-45 |
| Comprobante inmutable (contenido congelado, foto del emisor) | B | S | — | 0009:621-630 |
| Foto del emisor coincide con datos fiscales CONFIRMADA; CUIT del emisor; PV activo y del ambiente | B | S | — | 0009:568-600 |
| **Que los datos fiscales referenciados sean los VIGENTES** (no una versión confirmada vieja) | B solo exige CONFIRMADA | S (SOSPECHA) | — | 0009:582 → **VFCP-15** |
| Nota asociada: AUTORIZADO, mismo emisor/ambiente/letra/receptor, no es NC | B | S | P | 0009:603-612; nota-asociada.ts:27-45 |
| **Nota de crédito ≤ lo facturado (acumulado)** | **NADIE** (decisión D-11: sin tope; la pantalla solo avisa) | S: sin tope | P: aviso sin bloqueo (D-72) | acreditacion.ts:11; nota-asociada.ts:36-37; eleccion-de-anulacion.ts:17,148 → **VFCP-8** |
| Receptor: tipo/número válidos, SIN_IDENTIFICAR ⇔ sin número | B | S | P | 0009:216-224 |
| **Límite del documento del receptor** (base 1-11 dígitos vs primitiva DNI 6-9 sin ceros) | B más laxa | S más estricta | — | 0009:221; 0024:44-47; documento.ts:49-52 → **VFCP-14** |
| Idempotencia de emisión manual: la clave NUNCA da dos comprobantes (ni tras rechazo) | B | S (huella) | P | 0009:283 (`comprobante_manual_uk`); entradas-de-emision.ts:93-107 |
| Numeración: nunca baja, EN_CURSO ⇔ reserva = último+1 | B | S | — | 0006:325-335; 0009:437+ |
| Sucursal del comprobante fijada por la base, inmutable; nota hereda la del asociado | B | S | — | 0016:29-47 |
| Emisión con alcance de sucursal / permisos | RLS solo empresa | S | — | `ErrorDeAlcance` en entradas-de-emision.ts:70 → **VFCP-10** |
| **Tributos / percepciones en la factura emitida** | no hay columna | no hay (`ImpTrib` siempre 0) | — | importes-para-arca.ts:16,45,60 → **VFCP-17** |
| **Nota de débito** (`clase` permitida en base y dominio) | B | S (`emitirNotaDeDebito`) | **NADIE la invoca** | acciones-de-facturacion.ts:29; funciones.json:1284 → **VFCP-4** |
| **Concepto SERVICIOS / PRODUCTOS_Y_SERVICIOS, IVA discriminado, descuento** | B | S (zod los acepta) | **sin entrada** (fijo PRODUCTOS / IVA_INCLUIDO / sin descuento) | entradas-de-facturacion.ts:72,94,96; pedido-de-emision.ts:31-33,72-80 → **VFCP-5** |

#### A.3 clientes

| Invariante | Base | Servidor | Pantalla | Evidencia |
|---|---|---|---|---|
| Un documento, una parte por empresa (normalizado) | B (UNIQUE sobre columna generada) | S | P (aviso de duplicados) | 0034:154 |
| Forma del documento por tipo (CUIT/CUIL/CDI, DNI, PASAPORTE, ID_EXTRANJERO) | B | S | P | 0034:127-133 |
| Empresa solo CUIT o ID_EXTRANJERO; apellido solo persona | B | S | P ofrece solo CUIT a empresa | 0034:134-135; modelo-de-formulario-de-parte.ts:34 |
| Estados ACTIVA/INACTIVA/ANONIMIZADA y transiciones | B (trigger) | S | P | 0034:208-224 |
| Anonimizada: sin datos personales, sin roles ni vínculos activos ni cargo | B (diferido) | S | — | 0034:148-152,248-253; 0105:18-31 |
| **No se anonimiza con saldo ≠ 0 ni con deuda viva** | **NADIE en base** | S (puerto `impedimentos`, hoy solo libro de saldos) | **sin pantalla** | puertos-de-anonimizacion.ts:16; funciones.json:503 → **VFCP-13** |
| Rol de parte (lista cerrada CUSTOMER/PROVEEDOR) | B (FK a catálogo) | S | P | 0034:57-59; roles.ts |
| Vínculo CONTACTO/AGENTE_DE: persona ↔ empresa | B (trigger) | S | P solo CONTACTO | 0034:68-70; directorio-web.ts:326 → **VFCP-12** |
| Aislamiento por empresa | B (RLS + FK compuestas) | S | — | 0034:385-410 |
| `ticket.cargado_a_parte_id` es de la empresa e inmutable | B (FK compuesta + trigger) | S | — | 0107 |
| …y la parte es CUSTOMER activa con cuenta habilitada | **NADIE en base** | S | — | 0107 (solo FK) → **VFCP-19** |

#### A.4 portal

| Invariante | Base | Servidor | Pantalla | Evidencia |
|---|---|---|---|---|
| Un portal por empresa; código público único | B | S | — | 0078:56-57 |
| Variante A/B, colores `#rrggbb`, textos acotados, imagen por partes | B | S (dominio) | P | 0078:34-54; 0077:26-28 |
| Zona dentro de la imagen; una zona/tarjeta por sucursal | B | S | P (arrastre) | 0078:92-102 |
| Tarjeta/zona solo de sucursales de la empresa | B (FK compuesta) | S | — | 0078:82-83,103-104 |
| Lectura pública solo por código, solo columnas concedidas, solo cartas EN_LINEA y sucursales activas | B (RLS `pedernal_publico`, GRANT por columna) | S | — | 0078:250-288 |
| Orden de tarjetas único / zonas sin solaparse | **NADIE** (cosmético) | S solo `orden >= 0` | P (arrastre) | 0078:65; portal.ts:176 → **VFCP-16** |
| Nada se borra (tarjeta/zona se ocultan) | B | S | P | 0078:166-177 |

---------------------------------------------------------------------------------------------------


## M5. Identidad, empresas, planes, tenants, marcas, plataforma
### (A) MAPA de invariantes por módulo

Leyenda: BASE = CHECK/UNIQUE/FK/trigger/RLS/GRANT por columna; SERV = caso de uso/dominio; PANT = pantalla/esquema de entrada. **SOLO SERVIDOR** no es hallazgo por sí mismo en este repo (ADR-008: el servidor es la autoridad); lo marco cuando además debería haber red de seguridad. **NADIE** y **SOLO PANTALLA** sí son hallazgos.

### identidad (membresia, asignacion_sucursal, invitacion*, rol_de_empresa, version_de_rol, traspaso_gerencia, persona)

| Invariante | Base | Servidor | Pantalla | Evidencia |
|---|---|---|---|---|
| Un solo gerente activo por empresa | UNIQUE parcial | si | - | migraciones/0002_identidad.sql:189 (`membresia_gerente_uk`) |
| El gerente no se apaga (se traspasa) | trigger | si (`ES_EL_GERENTE`) | oculta botón | migraciones/0097_roles_propios_de_la_empresa.sql:63 (`membresia_validar_cambio`); src/modulos/identidad/dominio/membresia.ts:54 |
| Nadie cambia de rol salvo traspaso o gerente asigna | trigger + RLS + GRANT UPDATE(rol_propio_id) | si | si | 0097:63-146 (trigger y política `membresia_app_asignar_rol`) |
| Reactivar persona solo con invitación aceptada | trigger | si | - | 0097:63 (rama `NOT OLD.activo AND NEW.activo`) |
| Rol de invitación en {GERENTE, ADMINISTRADOR, OPERADOR}; GERENTE solo en alta | CHECK | si | selector | 0002:144-146 |
| Invitación pendiente única por (empresa, email); gerente pendiente único | UNIQUE parcial | si (idempotente) | - | 0002 (`invitacion_empresa_pendiente_uk`, `invitacion_empresa_gerente_uk`) |
| Invitación inmutable salvo transición PENDIENTE->ACEPTADA/REVOCADA | trigger | si | - | 0002 `invitacion_validar_cambio` |
| Aceptar con el email autenticado igual al de la invitación | RLS (token) pero NO compara con el usuario auth | si (`emailAutenticado`) | - | src/modulos/identidad/casos-de-uso/aceptar-invitacion.ts:69-102; 0010 `persona_invitado_vincular` solo compara email de la persona con el de la invitación. SOLO SERVIDOR (por diseño: la base no ve `autenticacion.user` desde ese rol) |
| Vínculo persona-usuario inmutable, único | trigger + UNIQUE | si | - | 0010 `persona_usuario_auth_id_uk`, `persona_vinculo_inmutable` |
| Admin de plataforma sin membresías (F5), sentido "membresía nueva para email de admin" | **NADIE** (solo el sentido inverso, al alta del admin) | **NADIE** para invitaciones USUARIO (solo ALTA_GERENTE) | - | migraciones/0004_plataforma.sql:189-210; src/plataforma/casos-de-uso/alta-nucleo.ts:165 y invitacion-del-alta.ts:142; src/modulos/identidad/casos-de-uso/invitar-usuario.ts (no consulta admins). Ver H1 |
| Asignación de sucursal: sucursal de la misma empresa | FK compuesta (sucursal_id, empresa_id) | si | si | 0002:194-210 |
| Asignación a sucursal ACTIVA al asignar | RLS (alta/reactivar de 0005) | si (`SUCURSAL_INACTIVA`) | - | migraciones/0005_administracion.sql:550-576; src/modulos/identidad/dominio/asignacion.ts:46 |
| Alcance de sucursal del operador | **NADIE en base** (ninguna RLS de ninguna tabla usa `asignacion_sucursal`; el contexto firmado no lleva sucursal) | si, en módulos operativos (`exigirSucursal`) | - | src/capacidades/permisos/alcance.ts:1-30; src/adaptadores/postgres/autorizacion.ts:296; `grep asignacion_sucursal migraciones/` solo 0002 y 0005. **NADIE en identidad/empresas**, ver H2 |
| Rol propio: acciones con forma válida, únicas | CHECK (regex) | si (filtra por catálogo al leer) | si | 0094:134; src/adaptadores/postgres/autorizacion.ts:72 (`ACCIONES_DEL_CATALOGO`) |
| Pisos de plataforma (SOLO_GERENTE / TODOS_LOS_ROLES) | trigger `version_de_rol_validar` y `version_de_plantilla_validar`; falla cerrado si no hay pisos | si | si | 0094 (`incumplimiento_de_pisos`:146) |
| Piso SOLO_GERENTE existe para cada acción solo-gerente del código | 25 acciones del código = 25 pisos en 0094/0097 (comparado con grep, diferencia vacía) | sincronizador avisa las faltantes | - | src/capacidades/roles/sincronizar-plantillas.ts:15-18 |
| Rol propio archivado sin personas ACTIVAS | trigger | si | - | 0097:148-165 |
| Rol propio archivado no deja personas apagadas con ese rol reactivables | **NADIE** (ver H4) | - | - | 0097:63-146 + src/composicion/usuarios-desactivar-y-reactivar-web.ts:57 |
| Un traspaso PROPUESTO por empresa; aceptado exige saliente/entrante coherentes | UNIQUE parcial + CHECK + trigger | si | **NADIE entra** (sin pantalla ni caso en plataforma) | 0005:230 y CHECKs de `traspaso_gerencia`; arquitectura/pantallas/funciones.json:1394,1456. Ver H3 |
| Aislamiento por empresa en todas las tablas | RLS FORCE + `empresa_id = app_empresa_id()` | repite el filtro | - | 0001:645-700; 0002; 0094; 0097 |
| Empresa operable para escribir | `empresa_operable` en las políticas INSERT/UPDATE/ALL del rol app: de 218 revisadas, la única sin él (y sin referirse al token de invitación) es `referencia_de_error_app_alta`, intencional | `comprobarQueOpera` | - | análisis de las 218 políticas, `CREATE POLICY ... FOR INSERT|UPDATE|ALL TO pedernal_app` en migraciones/ |

### empresas (empresa, sucursal; tenant en tenants)

| Invariante | Base | Servidor | Pantalla | Evidencia |
|---|---|---|---|---|
| CUIT válido y único entre empresas no canceladas | CHECK `cuit_valido` + UNIQUE parcial | si | si | migraciones/0001_base.sql (`empresa_cuit_ck`, `empresa_cuit_uk`) |
| Máquina de estados de la empresa | trigger `empresa_validar_cambio` (PROV->ACTIVE/CANCELLED, ACTIVE<->SUSPENDED, ->DELETING) | `src/modulos/empresas/dominio/empresa.ts:38-39` | **solo un camino de entrada: PROVISIONING->ACTIVE al aceptar el alta**. SUSPENDED/DELETING sin entrada. Ver H5 | funciones.json:1706 |
| Tenant inmutable en la empresa; tenant activo para alta de empresa | triggers | si | - | 0001 `empresa_validar_cambio`, `empresa_validar_alta` |
| Tope `empresas_por_tenant` | **NADIE en base** (por diseño) | si, contado dentro de la transacción serializable | si | src/plataforma/casos-de-uso/alta-nucleo.ts:211-221 |
| Nombre de sucursal único (insensible a mayúsculas), largo<=100, sin controles | UNIQUE + CHECK | si (NFC, 100) | - | migraciones/0005_administracion.sql:131-135; src/modulos/empresas/dominio/sucursal.ts (`LARGO_MAXIMO_DEL_NOMBRE_DE_SUCURSAL`) |
| Siempre queda una sucursal activa | trigger con bloqueo consultivo | si | - | 0005:147-174 |
| Sucursal sin borrado; desactivar conserva asignaciones | sin DELETE (GRANT) | si | **desactivar/reactivar sin pantalla** (legada) | funciones.json:1167,1197 |
| Hora de corte sellada en cada sesión de caja | trigger recalcula con la misma fórmula | si | si | migraciones/0027_caja.sql:369-381 (cambiar la hora de corte no reescribe lo ya sellado) |
| Edición de sucursal respeta el alcance del actor | **NADIE** | **NADIE** (solo `sucursales.editar`) | - | src/modulos/empresas/casos-de-uso/editar-sucursal.ts:110; permisos-de-administracion.ts:17-19. Ver H2 |
| Cualquier persona con `sucursales.ver` ve todas las sucursales de la empresa | RLS por empresa | `listarSucursales` sin alcance | - | src/modulos/empresas/consultas/declaraciones.ts:9-10 |

### planes / tenants / marcas

| Invariante | Base | Servidor | Pantalla | Evidencia |
|---|---|---|---|---|
| Versión de plan PUBLICADA inmutable; número correlativo; borrador único | trigger + UNIQUE parcial | si | si | 0007 `version_de_plan_validar_cambio`, `version_de_plan_borrador_uk` |
| Un tenant solo se asigna a versión PUBLICADA; número correlativo | trigger `plan_de_tenant_validar_alta` (0007:895) | si | si | migraciones/0007_marcas_y_planes.sql:895 |
| Ajuste de perilla: empresa del mismo tenant; "la última decisión manda"; solo inserción | trigger `ajuste_de_perilla_validar_alta` (0007:903) | si | **sin pantalla: solo workflow/script** | 0007:903; funciones.json:1509 (dice CON_PANTALLA `plataforma:/`, pero `apps/` no la llama; solo `scripts/ajustar-perillas-de-cliente.ts`). Ver H6 |
| Perilla existe en el catálogo y su valor es del tipo correcto (INTERRUPTOR vs LIMITE) | **solo forma** (regex de clave y de valor; `perillas_validas` no mira el catálogo) | si: `decidirAjuste`, `esValorDeLaPerilla` | - | 0007:292-325 y 540; src/modulos/planes/dominio/ajuste.ts:78-97. SOLO SERVIDOR (la plataforma es el único escritor, ADMIN) |
| Módulo de un plan / activado existe en el catálogo | **solo forma** (`^[a-z][a-z0-9_]{1,39}$`) | `decidirActivacion` y lectura que **lanza `RangeError`** si desconoce | - | 0007:327-340 y 555; src/adaptadores/postgres/lecturas-de-permisos.ts:21-31. Ver H7 |
| Módulo activado dentro del techo del plan (solo al activar) | **NADIE en base** (por diseño: baja de plan = solo lectura) | `decidirActivacion` | si | src/modulos/planes/dominio/activacion.ts:41-52 |
| Módulo activo/solo lectura se exige al operar | **NADIE en base** (las tablas de cada módulo no miran `modulo_de_empresa`) | `evaluarGuard` | oculta | src/capacidades/permisos/guard.ts (orden de rechazos) |
| Perilla de empresa (`roles_propios_por_empresa`, `cajas_por_sucursal`...) | **NADIE en base** | `exigirPerilla` | - | src/modulos/identidad/casos-de-uso/crear-rol.ts:112 |
| Marca: código, principal única, padre ACTIVA, nivel<=2, inmutables | CHECK/UNIQUE/trigger | si | si | 0007 `marca_validar_alta`, `marca_validar_cambio` |
| Dominio: host único mientras no RETIRADO, canónico único, dueño marca xor empresa, host válido | CHECK/UNIQUE parcial/trigger | si | si | 0007:290 en adelante (`dominio_host_uk`, `dominio_canonico_uk`, `dominio_validar_*`) |
| La persona entra por la puerta de la marca de su tenant | **NADIE en base** (la marca no viaja en el token, por diseño §B.10) | filtra `t.marca_id = marcaDeEntrada` en la misma consulta de la membresía | - | src/adaptadores/postgres/autorizacion.ts:169 |

### plataforma / contexto / apps/plataforma

| Invariante | Base | Servidor | Pantalla | Evidencia |
|---|---|---|---|---|
| Contexto firmado (HMAC, rol de sesión, vencimiento) y falla cerrado | `contexto_firmado()` SECURITY DEFINER | firma y TTL | - | migraciones/0001_base.sql (`contexto_firmado`, `app_*`); src/contexto/contexto.ts (sin sucursal a propósito) |
| Solo admin de plataforma vigente escribe plantillas/pisos/planes/perillas | RLS RESTRICTIVE con `admin_plataforma_con_rol(ARRAY['ADMIN'])` | si | - | 0094 (políticas `*_admin_alta`) |
| Plantillas y pisos modificables por la plataforma | GRANT/RLS lo permiten | **sin caso de uso ni pantalla** (solo `scripts/semilla-de-plantillas.ts` y el sincronizador) | - | `grep version_de_plantilla\|piso_de_plataforma` en src/apps/scripts: solo repositorios, sincronizador y semilla. SOLO CÓDIGO/MIGRACIÓN (aceptable: el código es la fuente) |
| Persona suspendida globalmente pierde todo permiso | `activo_global` en políticas de sesión | `p.activo_global` en la carga del actor | **sin pantalla para suspender ni reactivar** | autorizacion.ts:157; funciones.json:1713 (suspenderPersona dice CON_PANTALLA), :1672 (reactivarPersona SOLO_SERVIDOR). Ver H5 y H6 |
| Auditoría de plataforma y de empresa de solo inserción | trigger `solo_insercion` + sin TRUNCATE | si | - | 0001 |
| Idempotencia de la plataforma | PK (admin_id, clave) + huella | si | - | 0004 `idempotencia_plataforma` |

---


## M6. Base (transversal)
### (A) Mapa: invariante x capa (solo lo transversal; cada módulo lo detalla su agente)

Leyenda: B = base (CHECK/UNIQUE/FK/trigger/RLS/GRANT), S = servidor, P = pantalla.

| Invariante | Base | Servidor | Pantalla | Evidencia |
|---|---|---|---|---|
| Aislamiento por empresa (lectura/escritura) | RLS ENABLE+FORCE en 201/202 tablas; FK compuestas con empresa_id; 0 FK cruzadas | `contexto_firmado` | n/a | consulta pg_class/pg_policy (sección 2) |
| Importe de dinero no negativo/positivo | CHECK en toda tabla de dinero salvo 16 numéricos firmados | dominio | pantalla | sección 2 |
| Moneda única ARS | `CHECK (moneda = 'ARS')` en 25 tablas | dominio | n/a | sección 2 |
| Total del comprobante = neto+no gravado+exento+IVA+tributos | `cp_total_ck` | `comprobante.ts:366` | n/a | migraciones/0037_compras.sql:309 |
| Cabecera = suma del detalle (tributos_total = sum(tributo.importe); neto/iva = sum(importe_por_alicuota)) | **NADIE EN LA BASE** (ningún trigger ni función referencia `tributo_de_comprobante` ni `importe_por_alicuota`: `select proname from pg_proc where prosrc ~* 'tributo_de_comprobante|importe_por_alicuota'` = vacío) | `comprobante.ts:355-382` (único cálculo) | n/a | 0037:617 y :638 (solo `cabecera` y `solo_insercion`) |
| Imputación de gasto suma 100 | `imputacion_de_comprobante_cuadre` (CONSTRAINT TRIGGER diferido) | casos de uso | pantalla | migraciones/0129_rubros_de_gasto_e_imputacion.sql:233 |
| Hecho de dinero inmutable | `*_solo_insercion` + sin UPDATE/DELETE al rol app | n/a | n/a | triggers en `movimiento_de_dinero`, `movimiento_caja`, `asiento_de_saldo`, `movimiento_de_stock`, `tributo_de_comprobante`, etc. |
| Saldos derivados solo por disparadores | `saldo_de_parte_guardia`, `saldo_de_stock_solo_por_movimientos`, `saldo_de_lote_solo_por_movimientos`, `saldo_de_asiento_guardia`, `saldo_de_imputacion_guardia`, `saldo_de_linea_*` | n/a | n/a | 0092:524, 0030:868 |
| Estado de costo promedio (`costo_de_articulo`) | **solo CHECK de rango** y `sin_borrado`; sin guardia "solo por disparadores" | `stock/persistencia/costos.ts:187` (UPDATE directo) | n/a | 0031_stock_costos.sql:127-128, :143-145 |
| Stock no negativo | control configurable (`nivel_de_control`), no invariante; `saldo_de_lote_no_negativo` sí es duro | caso de uso | n/a | migraciones/0030_stock.sql:320, :704-709 |
| Anulación sin borrar | UNIQUE `anula_a` en 6 tablas; en 5 de compras, cambio de estado acotado | casos de uso | n/a | sección 2.1 y 2.2 |
| Idempotencia | UNIQUE `(empresa_id, clave)` en 10 tablas de hecho, identidad natural en el resto | caso de uso | n/a | sección 2.1 |
| Duplicado fiscal de compra | `cp_duplicado_uk (empresa_id, proveedor_id, tipo, punto_de_venta, numero) WHERE no ANULADO` | caso de uso | n/a | índice en base aplicada |
| Rubro obligatorio en GASTO_MENOR/OTRO | CHECK **NOT VALID** (solo filas nuevas) | caso de uso | pantalla | migraciones/0134...sql:48-50 |
| Enumerados espejo base↔dominio | 189 CHECKs | `as const` en solo una parte | P ofrece subconjunto | sección 3 |

---


## M7. Pantallas contra servidor y base (transversal)
### (A) MAPA pantalla / servidor / base

### Compras: factura, nota, gasto, pago

| Invariante | Base | Servidor | Pantalla | Evidencia |
|---|---|---|---|---|
| Tipo de comprobante (9) | `cp_tipo_ck` 9 valores | `z.enum(TIPOS_DE_COMPROBANTE_DE_PROVEEDOR)` 9 | Factura: **3 de 9** (A/B/C); Notas: 6 de 9 en pantalla aparte | migraciones/0037_compras.sql:272-273; src/composicion/entradas-de-comprar.ts:122; apps/web/ui/plantillas/compras/nueva/modelo-de-factura.ts:17; compras/notas/modelo-de-notas.ts:142 |
| Alícuota de IVA (8) | `importe_por_alicuota_alicuota_ck` 8 | `z.enum(ALICUOTAS_DE_COMPRA)` 8 | **5 de 8**: faltan `0`, `2.5`, `5` | 0037:339; entradas-de-comprar.ts:118; comprobante.ts:82-91; modelo-de-factura.ts:21 |
| Tipo de tributo (7) | `tributo_tipo_ck` 7 | `TIPOS_DE_TRIBUTO` 7 | **1 campo "Percepciones"** → solo `PERCEPCION_SIN_CLASIFICAR` (PERCEP-1, ya conocido) | 0037:351; comprobante.ts:138-146; factura.ts:164-169 |
| Columnas `tributo_de_comprobante.descripcion/base_imponible/alicuota` | existen, con CHECK | `EntradaDeTributo` las admite | **NADIE las puede cargar** (el borde solo trae `percepciones: decimal`) | 0037:353-355; comprobante.ts:149-156; entradas-de-comprar.ts:132 |
| Condición IVA del proveedor | `parte_condicion_iva_ck` (11) | `condicionIva: texto.nullish()` en factura y gasto | Directorio la ofrece (11); **la factura/gasto nunca la manda** | entradas-de-comprar.ts:135; entradas-de-gastos.ts:40; modelo-de-factura.ts:195-202; clientes/modelo-de-formulario-de-parte.ts:159-163 |
| Condición IVA de la empresa (3) | `datos_fiscales_condicion_iva_ck` 3 | copia en compras, prueba `compras-fuente-unica` | pantalla de datos fiscales | 0006:216; comprobante.ts:75-79; fiscal/dominio/emisor.ts:21-25 |
| Medio de pago (6 + COMPUESTO solo sistema) | `medio_de_un_pago_medio_ck`, `pago_medio_ck` | `z.enum(MEDIOS_DE_PAGO)`; `leerPago` | 6 de 6 | pago.ts:15-26; entradas-de-pago-de-factura.ts:29-31; pago/modelo-de-pago.ts:10-17 |
| Tipo de retención (5) | CHECK 0133 | `z.enum(TIPOS_DE_RETENCION)` | 5 de 5 | retencion.ts:13; entradas-de-cuenta-del-proveedor.ts:15; cuenta/modelo-de-cuenta.ts:18-24 |
| Fecha de pago / retención / inicio de actividades no futura | solo `>= 0001-01-01` (inicio act.) | `fechaCivilHastaHoyDesdeTexto` | `maximo={hoy}` | pago.ts:36-45; datos-fiscales.ts:254-255; FormularioDeDatosFiscales.cliente.tsx:351; 0006:195 |
| Punto de venta 1..99998, número 1..99999999 | `cp_pv_ck`, `cp_numero_ck` | `esPuntoDeVentaValido` | largo de campo derivado | 0037:105, 275-276; comprobante.ts:98-107 |
| Total = neto+no grav+exento+IVA+tributos | `cp_total_ck` (sobre `total_calculado`) | `calcularComprobante` | no calcula | 0037:309; comprobante.ts:389 |
| `total_segun_factura` = `total_calculado` | **NADIE** (sin CHECK); solo tolerancia 1 centavo para AVISAR | `TOTAL_NO_COINCIDE` avisa y carga igual (D-64); el **pago usa `totalSegunFactura`** | muestra aviso | comprobante.ts:233-239; registrar-compra-apoyo.ts:167; pagos.ts:112,166 |
| Reparto de gasto por sucursal suma 100,00 | trigger diferido `imputacion_de_comprobante_suma_cien` | `repartoDelGasto` | no suma | 0129:199-211, 233-234 |
| Período de IVA (mes) | `cp_periodo_ck` = primer día de mes (sin ventana) | `validarElPeriodoDelComprobante` (PERIODO-1b) | precarga | 0129:83; periodo.ts (ya conocido) |
| Orden de compra CERRADA | trigger de transiciones; `orden_cierre_ck` | `cerrarOrden` | **sin pantalla** (única forma de llegar a CERRADA) | 0066:18,83,156; funciones.json:740 |
| Cantidad de línea ≤ 9999 | `linea_cantidad_ck` | `CANTIDAD_MAXIMA_POR_LINEA` | `MAXIMO_DE_DIEZMILESIMOS` (3.ª copia del 9999) | 0028:154; ventas/dominio/cantidad-de-linea.ts:8; venta/modelo-de-venta-rapida.ts:21 |

### Fiscal (emisión)

| Invariante | Base | Servidor | Pantalla | Evidencia |
|---|---|---|---|---|
| Concepto (3) | CHECK en comprobante | `z.enum(CONCEPTOS)`, `servicio` desde/hasta/vto | **fijo `PRODUCTOS`, `servicio: null`** (manual y desde ticket) | comprobante-nuevo.ts:39; entradas-de-facturacion.ts:75,94; pedido-de-emision.ts:72-74; emitir-factura-de-origen.ts:107 |
| Modo de precio (2) | CHECK | `z.enum(MODOS_DE_PRECIO)` | **fijo `IVA_INCLUIDO`** | calculo-de-renglones.ts:37; pedido-de-emision.ts:74 |
| Descuento por renglón | columna | `descuento: decimal.nullable()` | **fijo `null`** | entradas-de-facturacion.ts:78; pedido-de-emision.ts:80 |
| Alícuota (8) | CHECK | `z.enum(CODIGOS_DE_ALICUOTA)` 8 | emisión ofrece las 8 | alicuota.ts:7-16; emision/modelo-de-emision.ts:38 |
| Condición IVA receptor (11) / Documento (5) | CHECK | enum | 5 documentos + SIN_IDENTIFICAR | condicion-iva.ts:13-25; eleccion-de-emision.ts:33-39 |
| Moneda | `*_moneda_ck = 'ARS'` en compras, ventas, caja, fiscal | `moneda()` solo ARS | solo ARS | moneda.ts:4; 0037:284; 0028:108; 0027:509; 0009:169 (consistente en las 3 capas) |
| Campos del renglón de emisión (descripción, alícuota, punto de venta) en el registro de datos | n/a | n/a | `dato="pendiente"` (fuera del registro) | PasosDeEmision.tsx:130,158,235 |

### Otros

| Invariante | Base | Servidor | Pantalla | Evidencia |
|---|---|---|---|---|
| Categoría de salida de caja (6; elegibles 5) | `movimiento_de_dinero_categoria_ck` | `CATEGORIAS_ELEGIBLES_DE_SALIDA` | llega por props del servidor (no copia) | movimiento-de-dinero.ts:24-36 |
| Calidad de lote (4) | CHECK | `cambiarCalidadDeLote` | **sin pantalla**; "Controlar" fija "sin calidad" | calidad.ts:8; lotes-escritura-web.ts:18,49; funciones.json:1880 |
| Uso de depósito (3) | CHECK | `z.enum(USOS_DE_DEPOSITO)` | `CLAVE_DE_TEXTO_DEL_USO` (compara con el servidor) | entradas-de-depositos.ts:15; depositos/modelo-de-depositos.ts:16-17 |

---


## Qué no pude verificar

- No hay datos reales: toda verificación de la base es estructural (esquema aplicado en un Postgres 16 vacío). Las consultas-invariante (ver `01-hallazgos.md`, anexo C) no se corrieron contra datos de las suites de integración: no hay `node_modules` en este entorno y las suites necesitan el arnés de Node + Postgres; quedan listas y verificadas contra el esquema (la base las aceptó sin error de columna), pero sin resultado.
- Producción usa Postgres 18; apliqué las migraciones en 16 sin errores, pero no contrasté diferencias de versión.
- La lectura por módulo fue por muestreo en los casos de uso grandes; cada informe de módulo lista en su sección D lo que no leyó (p. ej. cuerpos de triggers de 0063/0066/0067/0084, `conciliar-factura.ts`, cambio de mesa/unir/dividir en salón).
- Las matrices de permisos por rol solo se leyeron donde un hallazgo dependía de ellas.
