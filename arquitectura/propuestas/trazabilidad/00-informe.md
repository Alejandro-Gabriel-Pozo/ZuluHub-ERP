# Trazabilidad: ¿puedo saber quién hizo qué?

Inventario sobre `integracion/2026-12` en `253d7964d`, del 24/12/2026. Solo documentos: no se tocó código ni migraciones.

**Cómo se hizo:** lectura del código y de las migraciones en cuatro áreas (anexos 1 a 4). Los puntos marcados con ❌ de las tablas de abajo se volvieron a leer. **No se ejecutó nada ni se miró ninguna base**, y el recorrido fue por operación de negocio, no tabla por tabla.

## Respuesta corta

- **Para dinero, stock, reservas, precios, usuarios y configuración: casi siempre sí.** Queda quién, cuándo y qué cambió, en la misma operación. No se encontraron borrados físicos de datos de negocio: se anula con un estado o con un registro nuevo.
- **Hay huecos concretos** (abajo): algunos cambios pisan el dato viejo, las descargas no dejan constancia, no hay historial de ingresos y las cargas por script quedan a nombre del gerente.
- **No hay una pantalla para preguntar «quién hizo qué».** El registro se guarda, pero hoy solo se ve en algunos historiales puntuales; para el resto hay que consultar la base.

✅ queda quién, cuándo y qué cambió · ⚠️ parcial · ❌ no queda rastro suficiente. Rutas sin prefijo: `src/modulos/`.

## Por área

| Área                                                                        | Estado | Comentario                                                          |
| --------------------------------------------------------------------------- | ------ | ------------------------------------------------------------------- |
| Caja: apertura, cierre, movimientos, cobros, devoluciones, caja fuerte      | ✅     | Solo se agregan filas; anular es una fila espejo                    |
| Cuenta corriente, saldos, señas, compensaciones                             | ✅     |                                                                     |
| Compras: facturas, gastos, pagos, retenciones, reintegros, devoluciones     | ✅     | Excepto la orden de compra en borrador (❌)                         |
| Facturación: emitir, anular, notas de crédito, certificados, numeración     | ⚠️     | Lo que corre solo (ARCA) queda sin persona                          |
| Comprobantes de venta cargados                                              | ✅     |                                                                     |
| Stock, lotes, producción                                                    | ✅     | Los movimientos se registran en su propia tabla, no en la auditoría |
| Reservas y estadías                                                         | ⚠️     | Editar los datos del huésped pierde el valor anterior (❌)          |
| Tarifas, precios, catálogo, carta                                           | ✅     | Opciones y orden de la carta: sin el «antes» completo (⚠️)          |
| Presupuestos y plantilla                                                    | ⚠️     | Editar un borrador pisa el encabezado                               |
| Cuentas del salón: cargar y anular platos, cambiar de mesa, cobrar, liberar | ✅     | Nota de cocina y «sale ahora/después» sin rastro (❌)               |
| Usuarios, roles, permisos, sucursales, invitaciones                         | ✅     | Queda quién le dio qué a quién dentro de la empresa                 |
| Configuración: fiscal, medios de pago, sucursales, perillas, plan           | ✅     | Suspender la empresa queda solo del lado de la plataforma (⚠️)      |
| Adjuntos: subir y quitar                                                    | ✅     | Quitar agrega una fila; no borra el archivo                         |
| Descargas y exportaciones                                                   | ❌     | Solo tres exportaciones dejan constancia                            |
| Ingresos al sistema                                                         | ❌     | No hay historial                                                    |

## Lo que falta (❌)

| #   | Qué pasa hoy                                                                                                                                                                    | Prueba                                                                                                         |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| 1   | Editar el huésped de una estadía (titular, teléfono, correo, documento, nota): queda quién y cuándo, pero no el valor anterior ni que ese dato cambió                           | `reservas/casos-de-uso/estadias.ts:104-117` y `:367`                                                           |
| 2   | Editar una orden de compra en borrador: cantidades y precios se pisan; la auditoría solo guarda cuántos renglones había                                                         | `compras/casos-de-uso/ordenes.ts:253-300`                                                                      |
| 3   | Cambiar la nota de cocina o «sale ahora / después» de un plato sin enviar: no queda quién ni el valor anterior                                                                  | `comandas/casos-de-uso/notas.ts:33-71`, `anulaciones.ts:352-385`                                               |
| 4   | Descargar adjuntos, PDF de presupuesto, orden de compra, expediente, firma o factura; exportar libro IVA y gasto por rubro: no queda quién                                      | `compras/consultas/adjuntos.ts:90-108`, `gasto-por-rubro.ts:29-36`, `presupuestos/consultas/pdf.ts`            |
| 5   | Ingresos, salidas e intentos fallidos: la sesión se borra al vencer y no hay historial. En la consola solo se registra el bloqueo del segundo factor                            | `src/adaptadores/postgres/barrido-de-autenticacion.ts:51`, `src/adaptadores/autenticacion/opciones.ts:134-141` |
| 6   | Las cargas de carta y materias primas por flujo automático firman **como el gerente** (o un administrador): la auditoría le atribuye algo que hizo un script, sin ninguna marca | `src/adaptadores/postgres/identidad-de-carga.ts:58-64`, `scripts/ejecutar-cargar-carta-de-cliente.ts:250`      |
| 7   | «Quién miró qué»: `auditoria_acceso_grupo` solo cubre listar las empresas de un grupo, una consulta que hoy no usa ninguna aplicación; o sea, no registra nada                  | `migraciones/0001_base.sql:370`, `src/consultas-de-grupo/listar-empresas-del-grupo.ts:66`                      |

## Parcial (⚠️)

| Qué                                                                                                                        | Prueba                                                                                              |
| -------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Editar un presupuesto en borrador: título, subtítulo, destinatario, validez, fechas y modo de precio anteriores se pierden | `presupuestos/casos-de-uso/comun.ts:105-132`, `persistencia/repositorio-de-presupuestos.ts:175-185` |
| Cuenta de cobro: al cambiar el CBU o alias queda que cambió, no cuál era                                                   | `caja/casos-de-uso/editar-cuenta-de-cobro.ts:127-151`                                               |
| Editar grupos y opciones: «antes» es un número de versión                                                                  | `catalogo/casos-de-uso/editar-opciones.ts:238-264`                                                  |
| Editar un cliente: solo los nombres de los campos (a propósito, por datos personales). Vínculos de contacto: sin «antes»   | `clientes/casos-de-uso/partes.ts:203,243`, `roles-y-vinculos.ts:146-159`                            |
| Ordenar la carta a mano: no queda el orden anterior                                                                        | `carta/casos-de-uso/orden-de-carta.ts:137-150`                                                      |
| Unir mesas: se pisa la ocupación que tenía la mesa de destino                                                              | `salon/casos-de-uso/unir.ts:224-275`                                                                |
| Volver a facturar un ticket: la factura caída se marca «no vigente» sin nombrarla en la auditoría                          | `ventas/casos-de-uso/emitir-comprobante-de-ticket.ts:105-161`                                       |
| Oferta del proveedor (último precio): se actualiza sin «antes»; se puede reconstruir desde las recepciones                 | `compras/casos-de-uso/oferta-del-proveedor.ts:42,74`                                                |
| Envío de la invitación por correo: sin persona y anotado después de enviar                                                 | `identidad/casos-de-uso/enviar-invitacion.ts:171-186`                                               |
| Suspender o reactivar la empresa o una persona desde la plataforma: la empresa no ve qué administrador fue                 | `src/plataforma/casos-de-uso/ciclo-de-vida.ts:140-170`, `personas.ts:153-195`                       |

## (a) Cambios que no pasan por la aplicación

- **La auditoría es de solo agregar**, también para el dueño de la base (`migraciones/0001_base.sql:512-543`). Pero quien corre migraciones puede apagar ese control, y no hay nada que detecte una alteración. No se encontró ninguna migración que toque la auditoría.
- **Un solo control se saltea para el dueño de la base:** los datos de cobro de la plantilla (`migraciones/0241_datos_de_cobro_solo_gerente.sql:24`).
- **Migraciones que modificaron datos sin fila de auditoría:** 0016, 0086, 0146 y 0241 (esta borra una fila). De ellas queda la tabla de migraciones (cuál y cuándo, no quién).
- **0219** cargó conceptos a nombre de quien había creado la tarifa: se le atribuye algo que no hizo.
- **Cadena del dueño** (roles, contraseñas, claves, permisos temporales): queda solo el registro de GitHub.

## (b) Borrados físicos o cambios sin fila de auditoría

- No se encontraron borrados físicos de datos de negocio en el código. Se borran sesiones y datos del segundo factor.
- Cambios sin fila de auditoría: nota y salida de cocina (❌ 3); costo promedio (derivado, reconstruible).

## (c) «Quién» vacío o genérico

- Sin persona: validación y reconciliación con ARCA, envío y respuesta de pedidos de pago por correo, certificados, envío de invitaciones, y en la empresa las acciones hechas desde la consola de plataforma.
- A nombre de una persona que no lo hizo: las cargas por script (❌ 6), la factura a cuenta cargada por un barrido y la migración 0219.
- No hay ningún dato que distinga «lo hizo una persona», «una tarea» o «un script».

## (d) Tablas con «quién» pero sin auditoría general

Movimientos de stock y sus renglones, registros de conteo, conciliación de tanda, declaración de impresión, pedido de subida de un adjunto, pisos y plantillas de rol. Las de stock e impresión solo agregan filas, así que el rastro está; hay que ir a buscarlo a cada tabla.

## (e) Qué se puede consultar desde la pantalla

No existe una pantalla general de auditoría, ni en la empresa ni en la consola (la consulta de plataforma existe y no está conectada). Lo que hoy se ve:

| Pantalla                                              | Muestra                               |
| ----------------------------------------------------- | ------------------------------------- |
| Ficha de un rol                                       | Historial de cambios, con quién       |
| Ficha de una factura de compra                        | Quién y cuándo                        |
| Caja fuerte y cierre del día                          | Quién registró y cerró                |
| Gastos, compras, ventas cargadas, saldos de proveedor | Quién registró o anuló                |
| Excepciones de stock                                  | El movimiento, sin mostrar la persona |

La ficha de un usuario no muestra los cambios de rol o sucursales que tuvo, aunque se guardan.

## Sin verificar

- El estado real de las bases (permisos efectivos, roles que saltean la seguridad por fila).
- Un barrido de las tablas una por una: puede haber una escritura no listada.
- En muchas altas, el contenido completo de lo que se guarda como «antes» y «después».
- Que no haya escrituras desde entradas públicas sin sesión.
- Cuánto tiempo se guardan los registros de GitHub, Vercel y Neon. La auditoría no tiene plazo de borrado.

## Si se quisiera cerrar (no se construyó nada)

En orden de valor para el negocio: la marca de origen en las cargas por script (6); el «antes» en huésped, orden de compra y cocina (1 a 3); una pantalla de consulta para el gerente (e); el registro de descargas de datos personales (4); el historial de ingresos (5). Cada uno es una decisión aparte.
