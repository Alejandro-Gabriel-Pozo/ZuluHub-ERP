# 04 · Cobertura de los hallazgos de la auditoría de invariantes

Documento de seguimiento. Cruza cada hallazgo de `01-hallazgos.md` (tabla consolidada, 84 filas) con el PR o el brief que lo cubre. Estado al 05/12/2026, `main` en `086deb96`. Es solo documentación: no cambia código ni datos.

## Resumen

| Estado              | Hallazgos |
| ------------------- | --------- |
| En main             | 5         |
| Parcial             | 6         |
| En un PR abierto    | 3         |
| Solo brief (sin PR) | 7         |
| Sin PR ni brief     | 63        |
| **Total**           | **84**    |

- **En main**: mergeado; ojo, las migraciones de VFCP-1 (0139) y H1 (0138) están en `main` pero **no aplicadas** a ninguna base.
- **Parcial**: una parte mergeada y otra sin cubrir (la nota dice cuál).
- **Solo brief**: Diseño escribió el brief; nadie lo construyó todavía.
- **Sin PR ni brief**: no hay trabajo asignado. Es la lista que el dueño pidió ver.

## Tabla completa (ordenada por severidad)

| ID                  | Severidad         | Módulo             | Estado              | PR o brief                                        | Nota                                                                                                                                      |
| ------------------- | ----------------- | ------------------ | ------------------- | ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| CAJ-4               | alta              | caja/informes      | En main             | #760 (GS-4)                                       | El gasto por rubro y sucursal ya lee ambos datos.                                                                                         |
| COM-02 (=PAN-05)    | alta              | compras            | En un PR abierto    | #772 (borrador, apilado sobre #767)               | Tope de la diferencia con motivo.                                                                                                         |
| COM-03              | alta              | compras/fiscal     | En un PR abierto    | #767 (borrador)                                   | Crédito fiscal de las notas. Las notas viejas quedan en cero y se listan.                                                                 |
| COM-04 (=PAN-04)    | alta              | compras            | Parcial             | #756 (en main) + COM-04b (brief)                  | Libro IVA Compras mergeado. Falta la marca «notas sin crédito», el CUIT y los ceros (COM-04b).                                            |
| COM-05 (=PAN-02)    | alta              | compras            | Parcial             | #755 (en main)                                    | Percepciones por tipo en factura y gasto. No verifiqué que cubra los tributos de las notas ni las columnas descripción/base/alícuota.     |
| H1                  | alta              | identidad          | En main             | #764                                              | Mergeado. La migración 0138 está en main y NO aplicada.                                                                                   |
| H2                  | alta              | identidad/empresas | En main             | #769                                              | Mergeado. Sin migración. Quedan hallazgos aparte (reenviar/revocar invitaciones ajenas, listar miembros sin filtro).                      |
| H3                  | alta              | plataforma         | Solo brief (sin PR) | brief PR-H3 (workflow del dueño)                  | Esperan 2 respuestas del dueño y su «mergeá» (workflow nuevo).                                                                            |
| VFCP-2              | alta              | ventas/fiscal      | Solo brief (sin PR) | brief PR-VFCP-2-y-3                               | Cruces en la base ticket↔comprobante. Falta lanzar (migración 0140).                                                                      |
| VFCP-3              | alta              | ventas/caja        | Solo brief (sin PR) | brief PR-VFCP-2-y-3                               | Vínculo cobro↔cobranza en la base (migración 0141).                                                                                       |
| VFCP-5 (=PAN-03)    | alta              | fiscal             | Sin PR ni brief     | —                                                 | Emisión manual fija en PRODUCTOS / IVA incluido.                                                                                          |
| VFCP-9              | alta (media-alta) | ventas/caja        | En un PR abierto    | #775 (borrador)                                   | Anular un ticket cobrado devuelve el dinero en la misma operación. #777 es otra cosa (ver nota).                                          |
| CAJ-1               | media             | caja               | Solo brief (sin PR) | brief PR-CAJ-5 (parcial) y PR-E1 (pausado)        | Ingreso de dinero sin ticket. CAJ-5 cubre solo el ingreso por origen (reintegro). Ojo: «PR-CAJ-1» (#778, caja sin negativo) es OTRA cosa. |
| CAJ-2               | media             | caja               | Sin PR ni brief     | —                                                 | Salida a empleado. Hay un brief viejo PR-S2; no verifiqué si lo cubre.                                                                    |
| CAJ-3               | media             | caja               | Sin PR ni brief     | —                                                 | Salida por otro medio / cuenta de cobro nula.                                                                                             |
| CC-1                | media             | cuenta corriente   | Sin PR ni brief     | —                                                 | Límite de crédito y ficha suspendida solo en el servidor.                                                                                 |
| CC-2                | media             | cuenta corriente   | Sin PR ni brief     | —                                                 | Cobros parciales, ajustes y saldo a favor del cliente (puede ser decisión del dueño).                                                     |
| CIE-2               | media             | cierre             | Sin PR ni brief     | —                                                 | La venta a crédito del día no aparece en el cierre.                                                                                       |
| COM-01 (=PAN-01)    | media             | compras            | Solo brief (sin PR) | brief PR-CI-P1 + DEC-CI-002 (pendiente del dueño) | Alícuotas 0 / 2,5 / 5 sin pantalla. Decisión del dueño sin responder.                                                                     |
| COM-06              | media             | compras            | Parcial             | #753 (en main)                                    | El servidor del gasto ya exige la ventana del período. Falta la restricción en la base (período ≥ mes de la fecha).                       |
| COM-07              | media             | compras            | Sin PR ni brief     | —                                                 | #773 y #780 cierran las lecturas, no los actos anularFactura y registrarFactura.                                                          |
| COM-08              | media             | compras            | Sin PR ni brief     | —                                                 | Gasto exige CUIT: error de base sin traducir (sospecha).                                                                                  |
| COM-09              | media             | compras            | Parcial             | #760 (en main)                                    | El informe por rubro × sucursal × mes ya existe. El punto «el ajuste no toca el libro» no está verificado.                                |
| COM-13              | media             | compras            | Sin PR ni brief     | —                                                 | Rubro reactivable / código contable.                                                                                                      |
| COM-14              | media             | compras            | Parcial             | #754 (en main)                                    | Cubierto: anticipos y retenciones. Falta: tolerancias y diferencias de conciliación.                                                      |
| COM-TKT-1           | media-baja        | comandas/ventas    | Sin PR ni brief     | —                                                 | Impresora TICKET 58/80.                                                                                                                   |
| H-BASE-02 (=COM-19) | media             | compras/base       | Sin PR ni brief     | —                                                 | Cabecera = suma de líneas solo en el servidor.                                                                                            |
| H-BASE-03           | media             | stock/base         | Sin PR ni brief     | —                                                 | costo_de_articulo sin guardia en la base.                                                                                                 |
| H-BASE-04           | media             | compras            | Sin PR ni brief     | —                                                 | Dos modelos de anulación en Compras (conocido).                                                                                           |
| H-BASE-07           | media             | base/dominio       | Solo brief (sin PR) | brief PR-CI-P1 (parcial)                          | P1 cubre la flecha dominio→pantalla; la fuente única de los 52 CHECK sin array no tiene brief.                                            |
| H4                  | media             | identidad          | Sin PR ni brief     | —                                                 | Persona apagada con rol propio archivado.                                                                                                 |
| H5 (=PAN-12)        | media             | plataforma         | Parcial             | brief PR-H3 (suspender / reactivar)               | El brief H3 cubre suspender y reactivar empresa. Falta dar de baja y tenant/persona.                                                      |
| H6                  | media             | registro           | Sin PR ni brief     | —                                                 | Funciones CON_PANTALLA sin uso real.                                                                                                      |
| H7                  | media             | planes             | Sin PR ni brief     | —                                                 | Módulo desconocido en un plan tumba los permisos (sospecha).                                                                              |
| PAN-07              | media             | compras            | Sin PR ni brief     | —                                                 | cerrarOrden de compra sin pantalla.                                                                                                       |
| PAN-08              | media             | compras            | Sin PR ni brief     | —                                                 | Diferencias de conciliación sin pantalla.                                                                                                 |
| PAN-09              | media             | compras            | En main             | #754                                              | Aplicar y deshacer anticipos, completar retenciones.                                                                                      |
| PAN-10              | media             | compras            | Sin PR ni brief     | —                                                 | anularFactura (N3/N4) sin pantalla.                                                                                                       |
| PAN-15              | media             | pantallas          | Sin PR ni brief     | —                                                 | Campos con dato pendiente: está como deuda con vencimiento, sin PR.                                                                       |
| SAL-ANCLA-1         | media             | salón/ventas       | Sin PR ni brief     | —                                                 | Cuenta de mesa atada solo por el servidor.                                                                                                |
| STK-CAL-1 (=PAN-11) | media             | stock              | Sin PR ni brief     | —                                                 | Calidad de lote sin entrada en pantalla.                                                                                                  |
| STK-COSTO-1         | media             | stock              | Sin PR ni brief     | —                                                 | Costo promedio solo lo garantiza el servidor.                                                                                             |
| VFCP-10             | media             | ventas/salón       | Sin PR ni brief     | —                                                 | Aislamiento por sucursal solo en el servidor. Ojo: el PR #777 se llama «VFCP-10» pero es «Devolver por otro medio»: otro tema.            |
| VFCP-13             | media             | clientes           | Sin PR ni brief     | —                                                 | Anonimizar una parte sin pantalla.                                                                                                        |
| VFCP-17             | media             | fiscal             | Sin PR ni brief     | —                                                 | Tributos en la factura emitida y Libro IVA Ventas.                                                                                        |
| VFCP-19             | media             | ventas             | Sin PR ni brief     | —                                                 | Acoples ventas↔cuenta corriente y ventas↔stock solo en el servidor.                                                                       |
| VFCP-4              | media             | fiscal             | Sin PR ni brief     | —                                                 | Nota de débito sin pantalla.                                                                                                              |
| VFCP-6              | media             | fiscal             | Sin PR ni brief     | —                                                 | Letra ↔ condición de IVA.                                                                                                                 |
| VFCP-7              | media-baja        | fiscal             | Sin PR ni brief     | —                                                 | IVA por alícuota (sospecha).                                                                                                              |
| VFCP-8              | media             | fiscal             | Sin PR ni brief     | —                                                 | NC/ND sin tope. Es decisión del dueño (D-11/D-72).                                                                                        |
| CAJ-5               | baja              | caja               | Sin PR ni brief     | —                                                 |                                                                                                                                           |
| CAJ-6               | baja              | caja               | Sin PR ni brief     | —                                                 |                                                                                                                                           |
| CAT-PUB-1           | baja              | catálogo           | Sin PR ni brief     | —                                                 |                                                                                                                                           |
| CC-3                | baja              | cuenta corriente   | Sin PR ni brief     | —                                                 |                                                                                                                                           |
| CC-4                | baja              | cuenta corriente   | Sin PR ni brief     | —                                                 |                                                                                                                                           |
| CIE-1               | baja              | cierre             | Sin PR ni brief     | —                                                 | Cerrar jornada con sesiones abiertas. No confundir con el cierre de caja con venta armada (decisión nueva del dueño).                     |
| COM-10              | baja              | compras            | Sin PR ni brief     | —                                                 |                                                                                                                                           |
| COM-11              | baja              | compras            | Sin PR ni brief     | —                                                 |                                                                                                                                           |
| COM-12              | baja              | compras/libro      | Sin PR ni brief     | —                                                 |                                                                                                                                           |
| COM-15              | baja              | compras            | Sin PR ni brief     | —                                                 |                                                                                                                                           |
| COM-16              | baja              | compras            | Sin PR ni brief     | —                                                 |                                                                                                                                           |
| COM-17              | baja              | compras            | Sin PR ni brief     | —                                                 |                                                                                                                                           |
| COM-18 (=H-BASE-01) | baja              | base               | Solo brief (sin PR) | brief PR-CI-P3                                    | NOT VALID sin VALIDATE ni vencimiento.                                                                                                    |
| H-BASE-05           | baja              | compras/base       | Sin PR ni brief     | —                                                 |                                                                                                                                           |
| H-BASE-06           | baja              | captación/carta    | Sin PR ni brief     | —                                                 |                                                                                                                                           |
| H-BASE-08           | baja              | base               | Sin PR ni brief     | —                                                 |                                                                                                                                           |
| H-BASE-09           | baja              | base               | Sin PR ni brief     | —                                                 |                                                                                                                                           |
| H8                  | baja              | identidad          | Sin PR ni brief     | —                                                 |                                                                                                                                           |
| PAN-06              | baja              | compras            | Sin PR ni brief     | —                                                 |                                                                                                                                           |
| PAN-13              | baja              | compras            | Sin PR ni brief     | —                                                 |                                                                                                                                           |
| PAN-16              | baja              | compras/fiscal     | Sin PR ni brief     | —                                                 |                                                                                                                                           |
| PRO-COSTO-1         | baja              | producción         | Sin PR ni brief     | —                                                 |                                                                                                                                           |
| SAL-1               | baja              | saldos             | Sin PR ni brief     | —                                                 |                                                                                                                                           |
| SAL-2               | baja              | saldos/cc          | Sin PR ni brief     | —                                                 |                                                                                                                                           |
| SAL-3               | baja              | saldos             | Sin PR ni brief     | —                                                 |                                                                                                                                           |
| STK-ARB-1           | baja              | stock              | Sin PR ni brief     | —                                                 |                                                                                                                                           |
| STK-NEG-1           | baja              | stock              | Sin PR ni brief     | —                                                 | #779 (STK-1) cubre la venta; ajustes y anulaciones siguen sin el control.                                                                 |
| VFCP-11             | baja              | ventas             | Sin PR ni brief     | —                                                 |                                                                                                                                           |
| VFCP-12             | baja              | ventas/clientes    | Sin PR ni brief     | —                                                 |                                                                                                                                           |
| VFCP-14             | baja              | fiscal             | Sin PR ni brief     | —                                                 |                                                                                                                                           |
| VFCP-15             | baja              | fiscal             | Sin PR ni brief     | —                                                 |                                                                                                                                           |
| VFCP-16             | baja              | portal             | Sin PR ni brief     | —                                                 |                                                                                                                                           |
| VFCP-18             | baja              | fiscal             | Sin PR ni brief     | —                                                 |                                                                                                                                           |
| VFCP-1              | crítica           | fiscal             | En main             | #761                                              | Mergeado. La migración 0139 está en main y NO aplicada.                                                                                   |

## Lo que no tiene PR ni brief, por severidad

### Crítica (0)

Ninguna.

### Alta (1)

- **VFCP-5 (=PAN-03)** (fiscal): Emisión manual: SERVICIOS, IVA discriminado, descuento

### Media (30)

- **CAJ-2** (caja): Salida a empleado
- **CAJ-3** (caja): Salida por otro medio; cuenta de cobro nula
- **CC-1** (cuenta corriente): Límite de crédito, ficha suspendida, rol cliente
- **CC-2** (cuenta corriente): Cobros parciales, ajustes, saldo a favor
- **CIE-2** (cierre): Venta a crédito del día en la pantalla del cierre
- **COM-07** (compras): Alcance de sucursal en `anularFactura` y `registrarFactura`
- **COM-08** (compras): Gasto exige CUIT
- **COM-13** (compras): Rubro reactivable; código contable
- **COM-TKT-1** (comandas/ventas): Impresora TICKET 58/80 y documento TICKET
- **H-BASE-02 (=COM-19)** (compras/base): Cabecera = suma de líneas, importes por alícuota y tributos
- **H-BASE-03** (stock/base): `costo_de_articulo` solo por disparador
- **H-BASE-04** (compras): Anulación con registro espejo en todas las tablas
- **H4** (identidad): Persona apagada con rol propio archivado reactivable
- **H6** (registro): Funciones `CON_PANTALLA` con ruta sin uso en `apps/` (9 de plataforma)
- **H7** (planes): Módulo desconocido en plan tumba permisos del tenant
- **PAN-07** (compras): `cerrarOrden` es la única vía a CERRADA
- **PAN-08** (compras): Diferencias de conciliación
- **PAN-10** (compras): `anularFactura` sin pantalla
- **PAN-15** (pantallas): Campos con `dato="pendiente"` fuera del registro
- **SAL-ANCLA-1** (salón/ventas): Cuenta de mesa atada a mesa existente, activa, misma sucursal
- **STK-CAL-1 (=PAN-11)** (stock): Modo LOTE y 4 estados de calidad
- **STK-COSTO-1** (stock): Costo promedio y congelado por renglón
- **VFCP-10** (ventas/salón): Aislamiento por sucursal
- **VFCP-13** (clientes): Anonimizar parte: sin pantalla; impedimentos solo servidor
- **VFCP-17** (fiscal): Tributos en factura emitida; Libro IVA Ventas
- **VFCP-19** (ventas): Acople ventas↔cuenta corriente y ventas↔stock
- **VFCP-4** (fiscal): Nota de débito emitible
- **VFCP-6** (fiscal): Letra ↔ condición de IVA de emisor y receptor
- **VFCP-7** (fiscal): IVA por alícuota = neto por tasa
- **VFCP-8** (fiscal): NC/ND ≤ lo facturado

### Baja (32)

- **CAJ-5** (caja): Alcance y «activa» de sucursal imputada
- **CAJ-6** (caja): Fondo inicial por sesión
- **CAT-PUB-1** (catálogo): RLS pública más laxa que el lector
- **CC-3** (cuenta corriente): Fecha de negocio: libro por empresa vs sucursal
- **CC-4** (cuenta corriente): «Hoy» fijo en Argentina vs `empresa.zona_horaria`
- **CIE-1** (cierre): Cerrar jornada con sesiones abiertas o sin foto de caja
- **COM-10** (compras): Ficha del proveedor y letra de NC exigidas
- **COM-11** (compras): Fecha de pago ≥ fecha del comprobante; vínculo pago-caja
- **COM-12** (compras/libro): Límites 999.999.999,99 vs 10^16
- **COM-15** (compras): Gasto pagado muestra «A pagar»
- **COM-16** (compras): `retencion_de_pago.archivo_id` sin GRANT
- **COM-17** (compras): RLS de INSERT no ata `registrado_por`
- **H-BASE-05** (compras/base): 8 columnas `numeric` de tolerancias sin CHECK
- **H-BASE-06** (captación/carta): `solicitud_de_alta` sin adaptador; `CUADRICULA` sin entrada
- **H-BASE-08** (base): El ejecutor no rechaza número de migración menor al último
- **H-BASE-09** (base): `contexto_clave` sin FORCE
- **H8** (identidad): Aceptar invitación revalida sucursal activa
- **PAN-06** (compras): `condicionIva` del proveedor
- **PAN-13** (compras): Tipos de comprobante del proveedor: 9 (A/B/C)
- **PAN-16** (compras/fiscal): 9999 de cantidad en tres capas; `inicio_actividades`
- **PRO-COSTO-1** (producción): `orden_costo_ck >= 0`
- **SAL-1** (saldos): `registrarAsientoEnTx` éxito silencioso con huella distinta
- **SAL-2** (saldos/cc): `*EnTx` no autorizan por sí mismas
- **SAL-3** (saldos): `vence_el`, Σ por centro, anonimización
- **STK-ARB-1** (stock): Profundidad de recetas hacia arriba
- **STK-NEG-1** (stock): Existencia negativa en ajustes/anulaciones
- **VFCP-11** (ventas): Jornada cerrada solo servidor
- **VFCP-12** (ventas/clientes): Valores permitidos que nada escribe
- **VFCP-14** (fiscal): Límite del documento del receptor
- **VFCP-15** (fiscal): Comprobante a datos fiscales no vigentes
- **VFCP-16** (portal): Orden de tarjetas único / zonas sin solape
- **VFCP-18** (fiscal): Umbral de identificación del consumidor final

## Primitivas y automatización en CI (anexos 02 y 03)

Estos no están en la tabla de 84: son recomendaciones de `02-primitivas.md` y `03-automatizar-en-ci.md`.

| Recomendación                                                                                                                                                                                     | Estado          | Dónde                                                       |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- | ----------------------------------------------------------- |
| P3 · restricciones `NOT VALID` con plan y vencimiento                                                                                                                                             | Solo brief      | `briefs/ci/PR-CI-P3-…`                                      |
| P1 · capacidad del dominio contra lo que ofrece la pantalla (alícuotas y tributos primero)                                                                                                        | Solo brief      | `briefs/ci/PR-CI-P1-…`                                      |
| P5 · regla de PR al agregar enumerado, columna o constraint                                                                                                                                       | Sin PR ni brief | se apoya en P1 y P3                                         |
| P2 · registro de invariantes de datos (consultas) en integración y nocturna                                                                                                                       | Sin PR ni brief | el informe lo recomienda con al menos 10 invariantes listas |
| P4 · «solo pantalla»: validación del frontend con su par en servidor o base                                                                                                                       | Sin PR ni brief | el informe lo deja para después de P1                       |
| Registro único de valores transversales (UUID en 35 archivos, 100 % en 10 lugares, alícuotas, medios de pago, tipos de tributo) y alarma de «candidata a primitiva» con presupuesto que solo baja | Sin PR ni brief | `02-primitivas.md`, sección (e)                             |
| El criterio de extracción de una primitiva vive solo en prosa y `contratos.json` está vacío                                                                                                       | Sin PR ni brief | `02-primitivas.md`, resumen 1 y 2                           |

## Preguntas de la auditoría

Las 5 preguntas al dueño se respondieron el 05/12/2026 y sus decisiones están en `decisiones-del-dueno-2026-12.md` del repositorio de documentos: notas del proveedor computan crédito fiscal, Libro IVA, tope de $1 por alícuota, anular cobrado con devolución, suspensión y traspaso por workflow del dueño.

## Método y límites

- Cruce por el cuerpo de los PR #753 a #780 (la auditoría se hizo sobre `main` en #752) y por los briefs de la rama `diseno/compras-gastos-y-servicios` del repositorio de documentos.
- Un hallazgo puede haber quedado cubierto de rebote por un PR que no lo nombra: no lo detecto leyendo títulos. Si lo encontrás, se corrige la fila.
- Los nombres de los PR y los de los hallazgos chocan en dos casos: «PR-CAJ-1» (#778, la caja no queda en negativo) no es el hallazgo CAJ-1 (ingreso de dinero sin ticket), y «VFCP-10» (#777, devolver por otro medio) no es el hallazgo VFCP-10 (aislamiento por sucursal).
- Los hallazgos de Usuario 0 (por ejemplo la fuga de la ficha del proveedor, #773 y #780) no son de esta auditoría y no figuran en la tabla.
