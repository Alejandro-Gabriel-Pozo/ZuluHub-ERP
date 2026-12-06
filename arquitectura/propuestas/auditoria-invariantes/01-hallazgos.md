# 01 · Hallazgos (ordenados por severidad)

Auditoría AUDITORÍA-INV, solo lectura. Rama `claude/auditoria-invariantes`, sobre `main` al 05/12/2026.

## Resumen (10 líneas)

1. Sin duplicados, salen **84 hallazgos nuevos: 1 crítico, 12 altos, 38 medios, 33 bajos** (la tabla de abajo los lista por ID, una fila cada uno; PAN-xx y H-BASE-xx que repiten a otro se anotan como «=» en la fila del principal y no se cuentan dos veces; el recuento es el de las filas, y la severidad es criterio de esta lectura).
2. El único crítico es **VFCP-1**: la identidad del comprobante fiscal (`comprobante_identidad_uk`, 0009:280) y la lectura de vigencia no miran el `ambiente`. Cada pieza está verificada; la secuencia completa (ticket facturado en homologación y después paso a producción) NO está reproducida, así que el crítico es **provisional**.
3. Ningún hallazgo muestra mezcla entre empresas: 168 tablas con `empresa_id`, FK compuestas y RLS forzada. El riesgo de dinero está en las uniones entre módulos (ticket↔comprobante, cobranza↔caja, total del papel↔total calculado), que viven solo en el servidor.
4. El patrón de PERCEP-1 se repite: alícuotas 5 de 8 en la pantalla de compras, tributos 1 de 7 más 3 columnas sin camino de carga, emisión fija en PRODUCTOS/IVA incluido, nota de débito sin pantalla, calidad de lote, salida de caja a empleado y por otro medio, ingreso de dinero sin ticket.
5. No existe un Libro IVA Compras: la «exportación de compras» filtra por fecha del comprobante (no por `periodo`) y deja afuera gastos, N3/N4, notas, IVA por alícuota y tributos (COM-04). No existe Libro IVA Ventas ni tributos en la factura emitida (VFCP-17).
6. El crédito fiscal de las notas de crédito/débito de proveedor se guarda en cero aunque lleven IVA (COM-03, supuesto D-32).
7. Identidad: un admin de plataforma puede quedar con membresía en un cliente por una invitación USUARIO (H1), y un rol propio con `usuarios.invitar` puede invitar un ADMINISTRADOR o editar sucursales ajenas (H2). Con los tres roles base no hay brecha: requiere que el gerente delegue.
8. Registro de funciones: 103 de 497 `SOLO_SERVIDOR` (88 legadas) y al menos 10 funciones `CON_PANTALLA` sin ningún uso en `apps/` (H6, VFCP-4): la regla de alcanzabilidad no las ve.
9. Preguntas para el dueño (modelo de datos/dinero/permisos): ver al final.
10. Los hallazgos están VERIFICADOS leyendo salvo los marcados SOSPECHA; el detalle completo con evidencia archivo:línea, arreglo propuesto y detección mecánica de cada uno está en los anexos B1 a B7.

## Tabla consolidada

Severidad: crítica = puede mover dinero, mezclar empresas o falsear un comprobante fiscal. «V» = verificado leyendo; «S» = sospecha. El anexo con el detalle está entre paréntesis.

| ID                  | Módulo             | Regla o capacidad                                                                             | Dónde se hace cumplir hoy                                                                              | Sev.                      | Estado                                        |
| ------------------- | ------------------ | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------- | --------------------------------------------- |
| VFCP-1              | fiscal             | Ambiente (homologación/producción) fuera de la identidad y de la vigencia del comprobante     | NADIE (índice sin `ambiente`, lectura sin filtro)                                                      | **crítica (provisional)** | V piezas; secuencia no reproducida (B4)       |
| COM-02 (=PAN-05)    | compras            | `total_segun_factura` ≈ `total_calculado`                                                     | NADIE frena: solo aviso D-64; pago y saldo usan el total del papel                                     | alta                      | V (B1)                                        |
| COM-03              | compras/fiscal     | Crédito fiscal de NC/ND con IVA                                                               | servidor lo fija en 0 (supuesto D-32)                                                                  | alta                      | V (B1)                                        |
| COM-04 (=PAN-04)    | compras            | Libro IVA Compras / exportación por `periodo`                                                 | NADIE: no existe; la exportación no sirve                                                              | alta                      | V (B1)                                        |
| COM-05 (=PAN-02)    | compras            | Tipos de tributo (7) y columnas `descripcion`/`base_imponible`/`alicuota`; notas sin tributos | dominio+base sí; pantalla 1 campo                                                                      | alta                      | V (B1)                                        |
| CAJ-4               | caja/informes      | Rubro y sucursal imputada de la salida de dinero los lee algún informe                        | NADIE los consume                                                                                      | alta                      | V; que esté planificado: S (B2)               |
| VFCP-2              | ventas/fiscal      | Puntero ticket→comprobante: total, sucursal, receptor                                         | solo servidor                                                                                          | alta                      | V (B4)                                        |
| VFCP-3              | ventas/caja        | Cobro de caja de una cobranza ligado al movimiento                                            | solo servidor (`cobro_id` opaco)                                                                       | alta                      | V (B4)                                        |
| VFCP-5 (=PAN-03)    | fiscal             | Emisión manual: SERVICIOS, IVA discriminado, descuento                                        | base+servidor sí; pantalla fija PRODUCTOS/IVA incluido                                                 | alta                      | V hechos; efecto fiscal real S (B4)           |
| VFCP-9              | ventas/caja        | Anular ticket COBRADO exige devolver/explicar el dinero                                       | NADIE (control informativo del cierre)                                                                 | alta (media-alta)         | V (B4)                                        |
| H1                  | identidad          | Admin de plataforma sin membresía en un cliente                                               | solo alta del gerente; invitación USUARIO NADIE                                                        | alta                      | V (B5)                                        |
| H2                  | identidad/empresas | Rol propio respeta alcance de sucursal y no escala                                            | NADIE (casos de uso no consultan alcance; sin piso SOLO_GERENTE)                                       | alta                      | V; que la pantalla de roles lo ofrece: S (B5) |
| H3                  | plataforma         | Reemplazo de la gerencia (traspaso)                                                           | NADIE (sin pantalla ni script ni caso de plataforma)                                                   | alta                      | V (B5)                                        |
| COM-01 (=PAN-01)    | compras            | Alícuotas 8                                                                                   | dominio+base 8; pantalla 5                                                                             | media                     | V (B1)                                        |
| COM-06              | compras            | Política de período y fecha del comprobante                                                   | SOLO PANTALLA (precarga mes de carga); servidor usa mes de la fecha; sin CHECK `periodo >= mes(fecha)` | media                     | V (B1)                                        |
| COM-07              | compras            | Alcance de sucursal en `anularFactura` y `registrarFactura`                                   | NADIE                                                                                                  | media                     | V; efecto por rol: S (B1)                     |
| COM-08              | compras            | Gasto exige CUIT                                                                              | solo base, error sin traducir                                                                          | media                     | S (B1)                                        |
| COM-09              | compras            | Gasto por rubro × sucursal × mes reconstruible                                                | NADIE (ajuste no toca el libro)                                                                        | media                     | V; punto 4: S (B1)                            |
| COM-13              | compras            | Rubro reactivable; código contable                                                            | NADIE                                                                                                  | media                     | V (B1)                                        |
| COM-14              | compras            | Dominio sin pantalla: anticipos, retención, tolerancias/diferencias                           | solo servidor                                                                                          | media                     | V (B1)                                        |
| PAN-07              | compras            | `cerrarOrden` es la única vía a CERRADA                                                       | sin pantalla                                                                                           | media                     | V (B7)                                        |
| PAN-08              | compras            | Diferencias de conciliación                                                                   | sin pantalla (ver COM-14)                                                                              | media                     | V (B7)                                        |
| PAN-10              | compras            | `anularFactura` sin pantalla                                                                  | solo servidor                                                                                          | media                     | V (B7)                                        |
| H-BASE-02 (=COM-19) | compras/base       | Cabecera = suma de líneas, importes por alícuota y tributos                                   | solo servidor                                                                                          | media                     | V (B6)                                        |
| H-BASE-03           | stock/base         | `costo_de_articulo` solo por disparador                                                       | el rol app puede UPDATE; servidor hace UPDATE directo                                                  | media                     | V; otro camino: S (B6)                        |
| H-BASE-04           | compras            | Anulación con registro espejo en todas las tablas                                             | dos modelos conviven (mutan estado)                                                                    | media                     | V (conocido, B6)                              |
| H-BASE-07           | base/dominio       | Fuente única de enumerados                                                                    | NADIE (52 CHECK sin array en `src/`)                                                                   | media                     | V (B6)                                        |
| CAJ-1               | caja               | Ingreso de dinero (ENTRADA) sin ticket                                                        | base+dominio sí, sin caso de uso ni pantalla                                                           | media                     | V (B2)                                        |
| CAJ-2               | caja               | Salida a empleado                                                                             | base+servidor sí; frontera solo `{nombre}`                                                             | media                     | V (B2)                                        |
| CAJ-3               | caja               | Salida por otro medio; cuenta de cobro nula                                                   | sin pantalla; cae en balde «sin cuenta»                                                                | media                     | V (B2)                                        |
| CC-1                | cuenta corriente   | Límite de crédito, ficha suspendida, rol cliente                                              | solo servidor; `registrarAsientoEnTx` exportado                                                        | media                     | V (B2)                                        |
| CC-2                | cuenta corriente   | Cobros parciales, ajustes, saldo a favor                                                      | base/libro sí; sin camino (puede ser decisión del dueño)                                               | media                     | V; decisión: S (B2)                           |
| CIE-2               | cierre             | Venta a crédito del día en la pantalla del cierre                                             | servidor calcula; pantalla la oculta                                                                   | media                     | V (B2)                                        |
| STK-CAL-1 (=PAN-11) | stock              | Modo LOTE y 4 estados de calidad                                                              | base+dominio sí; pantalla fija modo y apaga calidad                                                    | media                     | V (B3)                                        |
| STK-COSTO-1         | stock              | Costo promedio y congelado por renglón                                                        | solo servidor                                                                                          | media                     | V (B3)                                        |
| SAL-ANCLA-1         | salón/ventas       | Cuenta de mesa atada a mesa existente, activa, misma sucursal                                 | solo servidor (ancla opaca)                                                                            | media                     | V; carrera: S (B3)                            |
| COM-TKT-1           | comandas/ventas    | Impresora TICKET 58/80 y documento TICKET                                                     | ticket fijo a 80 mm; nada lo dispara                                                                   | media-baja                | V (B3)                                        |
| VFCP-4              | fiscal             | Nota de débito emitible                                                                       | sin pantalla; registro dice CON_PANTALLA                                                               | media                     | V (B4)                                        |
| VFCP-6              | fiscal             | Letra ↔ condición de IVA de emisor y receptor                                                 | solo `letraParaFactura`                                                                                | media                     | V (B4)                                        |
| VFCP-7              | fiscal             | IVA por alícuota = neto por tasa                                                              | base solo suma                                                                                         | media-baja                | S (B4)                                        |
| VFCP-8              | fiscal             | NC/ND ≤ lo facturado                                                                          | NADIE (decisión D-11/D-72)                                                                             | media                     | V; decisión del dueño (B4)                    |
| VFCP-10             | ventas/salón       | Aislamiento por sucursal                                                                      | solo servidor                                                                                          | media                     | V muestreo (B4)                               |
| VFCP-13             | clientes           | Anonimizar parte: sin pantalla; impedimentos solo servidor                                    | solo servidor                                                                                          | media                     | V; impedimentos cableados: S (B4)             |
| VFCP-17             | fiscal             | Tributos en factura emitida; Libro IVA Ventas                                                 | `ImpTrib` siempre 0; no existe                                                                         | media                     | V (B4)                                        |
| VFCP-19             | ventas             | Acople ventas↔cuenta corriente y ventas↔stock                                                 | solo la transacción del servidor                                                                       | media                     | V (B4)                                        |
| H4                  | identidad          | Persona apagada con rol propio archivado reactivable                                          | NADIE                                                                                                  | media                     | S fuerte (B5)                                 |
| H5 (=PAN-12)        | plataforma         | Suspender/reactivar/dar de baja empresa, tenant, persona                                      | SOLO_SERVIDOR; DELETING sin productor                                                                  | media                     | V (B5)                                        |
| H6                  | registro           | Funciones `CON_PANTALLA` con ruta sin uso en `apps/` (9 de plataforma)                        | falsa cobertura                                                                                        | media                     | V (B5)                                        |
| H7                  | planes             | Módulo desconocido en plan tumba permisos del tenant                                          | base valida forma; dominio lanza                                                                       | media                     | S (B5)                                        |
| PAN-09              | compras            | Aplicar/deshacer anticipo; completar datos de retención                                       | sin pantalla (planificado CP-2c, vence 2027-02-28)                                                     | media                     | V (B7)                                        |
| PAN-15              | pantallas          | Campos con `dato="pendiente"` fuera del registro                                              | 52 pendientes, 42 crudos en 37 archivos                                                                | media                     | V (B7)                                        |
| COM-10              | compras            | Ficha del proveedor y letra de NC exigidas                                                    | NADIE                                                                                                  | baja                      | V (B1)                                        |
| COM-11              | compras            | Fecha de pago ≥ fecha del comprobante; vínculo pago-caja                                      | NADIE / solo por clave                                                                                 | baja                      | V (B1)                                        |
| COM-12              | compras/libro      | Límites 999.999.999,99 vs 10^16                                                               | dos capas desalineadas                                                                                 | baja                      | V (B1)                                        |
| COM-15              | compras            | Gasto pagado muestra «A pagar»                                                                | pantalla                                                                                               | baja                      | V (B1)                                        |
| COM-16              | compras            | `retencion_de_pago.archivo_id` sin GRANT                                                      | base                                                                                                   | baja                      | V (B1)                                        |
| COM-17              | compras            | RLS de INSERT no ata `registrado_por`                                                         | base                                                                                                   | baja                      | V (B1)                                        |
| COM-18 (=H-BASE-01) | base               | NOT VALID sin VALIDATE ni vencimiento                                                         | NADIE                                                                                                  | baja                      | V (B1/B6)                                     |
| VFCP-11             | ventas             | Jornada cerrada solo servidor                                                                 | servidor (diseño J6)                                                                                   | baja                      | V (B4)                                        |
| VFCP-12             | ventas/clientes    | Valores permitidos que nada escribe                                                           | —                                                                                                      | baja                      | V (B4)                                        |
| VFCP-14             | fiscal             | Límite del documento del receptor                                                             | base más laxa                                                                                          | baja                      | V (B4)                                        |
| VFCP-15             | fiscal             | Comprobante a datos fiscales no vigentes                                                      | NADIE                                                                                                  | baja                      | V (B4)                                        |
| VFCP-16             | portal             | Orden de tarjetas único / zonas sin solape                                                    | NADIE (cosmético)                                                                                      | baja                      | V (B4)                                        |
| VFCP-18             | fiscal             | Umbral de identificación del consumidor final                                                 | NADIE                                                                                                  | baja                      | S (B4)                                        |
| CIE-1               | cierre             | Cerrar jornada con sesiones abiertas o sin foto de caja                                       | solo servidor (módulo caja apagado se omite)                                                           | baja                      | V; escenario: S (B2)                          |
| CC-3                | cuenta corriente   | Fecha de negocio: libro por empresa vs sucursal                                               | dos fechas                                                                                             | baja                      | V (B2)                                        |
| CC-4                | cuenta corriente   | «Hoy» fijo en Argentina vs `empresa.zona_horaria`                                             | servidor                                                                                               | baja                      | V (B2)                                        |
| CAJ-5               | caja               | Alcance y «activa» de sucursal imputada                                                       | solo servidor                                                                                          | baja                      | V (B2)                                        |
| CAJ-6               | caja               | Fondo inicial por sesión                                                                      | NADIE                                                                                                  | baja                      | V (B2)                                        |
| SAL-1               | saldos             | `registrarAsientoEnTx` éxito silencioso con huella distinta                                   | servidor                                                                                               | baja                      | V (B2)                                        |
| SAL-2               | saldos/cc          | `*EnTx` no autorizan por sí mismas                                                            | el llamador                                                                                            | baja                      | V (B2)                                        |
| SAL-3               | saldos             | `vence_el`, Σ por centro, anonimización                                                       | varios                                                                                                 | baja                      | V (B2)                                        |
| STK-NEG-1           | stock              | Existencia negativa en ajustes/anulaciones                                                    | NADIE (decisión documentada)                                                                           | baja                      | V (B3)                                        |
| STK-ARB-1           | stock              | Profundidad de recetas hacia arriba                                                           | solo servidor                                                                                          | baja                      | V (B3)                                        |
| PRO-COSTO-1         | producción         | `orden_costo_ck >= 0`                                                                         | base laxa, servidor cierra                                                                             | baja                      | V (B3)                                        |
| CAT-PUB-1           | catálogo           | RLS pública más laxa que el lector                                                            | solo lector                                                                                            | baja                      | V (B3)                                        |
| H8                  | identidad          | Aceptar invitación revalida sucursal activa                                                   | NADIE                                                                                                  | baja                      | S (B5)                                        |
| H-BASE-05           | compras/base       | 8 columnas `numeric` de tolerancias sin CHECK                                                 | NADIE                                                                                                  | baja                      | S (B6)                                        |
| H-BASE-06           | captación/carta    | `solicitud_de_alta` sin adaptador; `CUADRICULA` sin entrada                                   | —                                                                                                      | baja                      | V (B6)                                        |
| H-BASE-08           | base               | El ejecutor no rechaza número de migración menor al último                                    | NADIE                                                                                                  | baja                      | S (B6)                                        |
| H-BASE-09           | base               | `contexto_clave` sin FORCE                                                                    | tabla interna                                                                                          | baja                      | V (B6)                                        |
| PAN-06              | compras            | `condicionIva` del proveedor                                                                  | pantalla manda solo CUIT                                                                               | baja                      | V (B7)                                        |
| PAN-13              | compras            | Tipos de comprobante del proveedor: 9 (A/B/C)                                                 | limitación común                                                                                       | baja                      | V (B7)                                        |
| PAN-16              | compras/fiscal     | 9999 de cantidad en tres capas; `inicio_actividades`                                          | base más laxa                                                                                          | baja                      | V (B7)                                        |

(84 filas; recuento por severidad: 1 crítica, 12 alta, 38 media —incluye media-baja y media-alta—, 33 baja.)

## Adenda del 06/12/2026: dos asientos fuera del recuento de 84

Pedidos por el dueño después del informe. No están contados en el resumen de arriba (que sigue en 84); se suman en `04-cobertura-de-hallazgos.md` (86).

**COM-20 · compras · alta · VERIFICADO leyendo.** Cerrar y anular una orden de compra con destino nulo no mira el alcance de sucursal.

- Dónde se hace cumplir hoy: NADIE para esos dos actos. `armarCerrarOrden` y `armarAnularOrden` autorizan el permiso (`ordenes_de_compra.cerrar` y `.anular`) y bloquean la orden, pero no llaman a `exigirAlcanceDeSucursal`; ese control solo está al crear y editar (`src/modulos/compras/casos-de-uso/ordenes.ts:46`) y el pedir lo hace por `comprobarContenido` con `sucursalDestinoId` (`ordenes-de-estado.ts:56`).
- Riesgo: una persona con alcance parcial puede cerrar o anular una orden de una sucursal que no es suya, sobre todo cuando el destino es nulo y no hay sucursal contra la cual comparar. Cerrar una orden «con saldo» cambia lo que queda esperando mercadería.
- Estado: el comportamiento se acepta como SUPUESTO TEMPORAL confirmado por el dueño el 06/12/2026; hay que cerrarlo. Se agrupa con COM-07, VFCP-10 y SAL-ANCLA-1 (grupo AUD-AISL-1).
- Arreglo propuesto (sin hacerlo): definir con el dueño qué alcance rige para una orden sin destino (todas las sucursales o solo alcance total) y exigirlo en cerrar y anular, igual que al editar. Detección mecánica: una prueba que recorra los casos de uso de Compras que reciben un id de entidad con sucursal y exija `exigirAlcanceDeSucursal`, con la lista de excepciones declarada.

**ANON-1 · clientes · media (clasificada por el dueño el 06/12/2026) · ABIERTO.** Límite de concurrencia de Anonimizar.

- Un alta en READ COMMITTED contra una anonimización en SERIALIZABLE no se ve. La aplicación escribe siempre en SERIALIZABLE, así que no se produce hoy por ese camino.
- Cerrarlo exige una regla de CI que lo impida (por ejemplo, que ninguna escritura sobre partes use un nivel más bajo). El dueño decidió «sin la regla por ahora»: queda abierto y documentado en la migración 0151 (PR-2 de Anonimizar).
- Qué no verifiqué: la migración 0151 no está en `main` al momento de escribir esto (la última es 0146), así que el texto sale del pedido y no de haber leído esa migración.

## Ya conocido, verificado

- PERCEP-1: confirmado y extendido (COM-05).
- Ventana de período solo en pantalla (PERIODO-1b): lo que queda abierto es COM-06 (política del mes de carga y falta `periodo >= mes(fecha)`).
- NOT VALID sin VALIDATE: es UNA sola (0134:48-50); en el repo no hay «otras». Detección: `select conrelid::regclass, conname from pg_constraint where not convalidated;`
- Brecha en `anularPago` (compras): H-BASE-04 y COM-11 la rodean; no la reproduje.
- Facturas B/C sin alícuota guardada: relacionada con COM-04 y H-BASE-02.
- Empresa sin rubros sembrados: relacionada con COM-13.
- `corrida-de-carga-de-carta.test.ts` y `d.consultas is not a function`: fuera de mi lectura, no verificados.

## Preguntas para el dueño (las que cambian modelo de datos, dinero o permisos)

1. ¿Las notas de crédito/débito de proveedor con IVA deben computar crédito fiscal (COM-03)? Hoy es 0 por decisión D-32.
2. ¿Qué es el Libro IVA Compras para el contador: un informe por `periodo` que incluya gastos, notas y N3/N4, con IVA por alícuota y tributos (COM-04)? Define qué hay que capturar.
3. ¿Un tope de diferencia entre el total del papel y el calculado que frene la carga, en vez de avisar (COM-02)?
4. ¿Anular un ticket cobrado debe exigir devolución o explicación del dinero antes de anular (VFCP-9)?
5. ¿Tope de sucursales por empresa como perilla del plan? ¿Suspender/reactivar y traspaso de gerencia por pantalla de plataforma o por workflow del dueño (H3, H5)?

## Qué no pude verificar

- Ninguna consulta-invariante se corrió contra datos: no hay `node_modules` ni arnés de integración en este entorno. Quedan escritas en los anexos C, con nombres de tabla y columna verificados contra el esquema (aplicado en un Postgres 16 vacío sin errores de columna).
- VFCP-1: no reproduje la secuencia completa de cambio de ambiente; no leí `cambiarAmbienteDePuntoDeVenta` entero.
- Cuerpos de triggers de 0063/0066/0067/0084, `conciliar-factura.ts`, `correcciones.ts`, cambio de mesa/unir/dividir en salón, `contexto-firmado.ts` y los casos de uso de `tenants`/`marcas` no se leyeron a fondo.
- Las matrices de permisos por rol solo se miraron cuando un hallazgo dependía de ellas.
- Los valores normativos de ARCA (umbral del consumidor final, reglas de IVA por tasa) no los verifiqué contra la norma.
- El recuento por severidad es de mi consolidación; la severidad de cada uno es criterio de la lectura y puede discutirse.

---

# ANEXOS: detalle por módulo (formato completo)

## B1. Compras

## B. HALLAZGOS

Formato: ID | Módulo | Regla/capacidad | Dónde se cumple hoy | Evidencia | Riesgo/consecuencia | Severidad | Arreglo propuesto | Detección mecánica | Estado.

**COM-01 | Compras (carga factura A, gasto, nota A) | Capacidad vs entrada: alícuotas**

- Hoy: dominio, DB y zod admiten 8 (`0, 2.5, 5, 10.5, 21, 27, EXENTO, NO_GRAVADO`); la pantalla ofrece 5 (`21, 10.5, 27, EXENTO, NO_GRAVADO`). Notas y gastos reusan la misma lista.
- Evidencia: comprobante.ts:82-91; 0037:324,339; entradas-de-comprar.ts:118; entradas-de-gastos.ts:27; modelo-de-factura.ts:21; modelo-de-pedido-de-nota.ts:9.
- Riesgo: una línea al 2,5 %, 5 % o 0 % gravado no se puede cargar; la persona elige otra alícuota, el IVA y el crédito fiscal salen mal, y como el total que no coincide solo avisa (COM-02) se guarda igual.
- Severidad: media. Arreglo: ofrecer las 8 (hoy el comentario dice "de la lista del dominio"; la prueba solo falla si una de la pantalla NO existe allá). Detección: prueba que exija igualdad de conjuntos (no inclusión) entre `ALICUOTAS_PARA_ELEGIR` y `ALICUOTAS_DE_COMPRA`. Estado: VERIFICADO leyendo.

**COM-02 | Compras | Total según factura vs total calculado | NADIE lo frena**

- Hoy: `calcularComprobante` devuelve `totalCoincide` y solo informa (D-64); DB solo exige `total_calculado = suma de componentes`; `total_segun_factura` es cualquier importe ≥ 0. El cargo del libro, el pago y el tope de NC usan `total_segun_factura`; el Libro IVA usaría neto/IVA/tributos. En un gasto la diferencia entera se suma a la PRIMERA sucursal.
- Evidencia: comprobante.ts:308,367-389; registrar-compra-apoyo.ts:167; gasto.ts:174-190; 0037:287,309; cargo-de-la-factura.ts (total = `totalSegunFactura`, registrar-gasto.ts:208-216).
- Riesgo: un cero de más al tipear el total ($ 1.000.000 en vez de $ 100.000) crea una deuda 10x en cuenta del proveedor, se paga ese neto, y el IVA declarado no coincide con lo que se debe. Quien pague va a pagar el total del papel mal tipeado.
- Severidad: alta (mueve dinero). Es decisión del dueño (D-64), pero no hay tope ni confirmación explícita. Arreglo: umbral (p. ej. diferencia > 1 % o > $ X exige motivo/confirmación firmada y queda auditada) o CHECK `abs(total_segun_factura - total_calculado) <= tolerancia` + tabla de excepción. Detección: C2-f. Estado: VERIFICADO leyendo (es diseño documentado, el hueco es la falta de cota).

**COM-03 | Compras/Fiscal | Crédito fiscal computable de notas queda en cero**

- Hoy: `credito_fiscal_computable` se calcula solo para `FACTURA_A` + empresa RI; las notas se guardan con `"0.00"` por "supuesto D-32" aunque tengan `iva > 0`. La DB solo pide `>= 0` (no `<= iva`, no coherencia con el tipo).
- Evidencia: comprobante.ts:385; notas-de-credito.ts:192-195; 0037:281.
- Riesgo: una NC A del proveedor no reduce el crédito fiscal ni una ND A lo aumenta: el Libro IVA Compras / DDJJ de IVA queda con crédito sobreestimado (NC) o subestimado (ND) por el IVA de las notas. Impacto fiscal real en una empresa RI.
- Severidad: alta (cifra fiscal). Arreglo: definir con el contador y calcular `credito = ±iva` por clase (NC resta, ND suma), guardar con signo o columna `signo`; CHECK `credito_fiscal_computable <= iva`. Detección: C2-e (cuenta de notas con `iva>0 and credito=0`). Estado: VERIFICADO leyendo (el propio código lo marca como no verificado con el contador).

**COM-04 | Compras | Informes: Libro IVA Compras no existe; la "exportación de compras" no sirve para eso**

- Hoy: no hay ningún "Libro IVA Compras" (grep en src, apps, migraciones, arquitectura: solo un comentario en 0129:25). La única exportación es el Excel de compras N1/N2 (Cabecera/Detalle/Resumen/Pagos): filtra por `coalesce(fecha_del_comprobante, fecha_negocio)`, no por `periodo`; solo recepciones `COMPRA_SIMPLE/CON_COMPROBANTE` confirmadas; no incluye gastos, facturas N3/N4 solas, NC/ND (la columna `-1/1` es código muerto: las notas no tienen recepción), crédito fiscal, importes por alícuota ni tributos por tipo (solo `tributos_total`).
- Evidencia: repositorio-de-exportacion-de-compras.ts:101,114; repositorio-de-recepciones.ts:17; armar-hojas.ts:199,212; datos.ts (ComprobanteParaExportar: sin `periodo`, `credito`, `naturaleza`, `clase` de nota); 0129:25.
- Riesgo: los datos que pide el Libro IVA (período, neto por alícuota, IVA por alícuota, no gravado, exento, percepciones por tipo, crédito computable, CUIT, signo de notas, gastos) existen a medias en base pero no salen; lo que sale se agrupa por otro criterio de fecha. Hoy el contador no puede conciliar contra ARCA con esto.
- Severidad: alta (informe fiscal). Arreglo: consulta nueva sobre `comprobante_de_proveedor` por `coalesce(periodo, date_trunc('month', fecha_del_comprobante))` con `importe_por_alicuota`, tributos y notas con signo; resolver antes PERCEP-1 y COM-03. Detección: prueba de integración "el Libro del período = Σ comprobantes no anulados del período" (C2/C3). Estado: VERIFICADO leyendo que no existe; SOSPECHA de que el dueño/diseño lo tenga en otra rama o repositorio de docs.

**COM-05 | Compras | Capacidad vs entrada: tributos (extiende PERCEP-1)**

- Hoy: dominio y DB admiten 7 tipos; entrada: un campo `percepciones` en compra, factura N3, gasto (los 3 zod) → `PERCEPCION_SIN_CLASIFICAR`. Además: `descripcion`, `base_imponible`, `alicuota` del tributo (que `leerTributo` valida y la DB guarda) no tienen camino de entrada, y las NC/ND no aceptan tributos (se llama `calcularComprobante` sin `tributos`); tampoco `IMPUESTO_INTERNO`/`OTRO_TRIBUTO`.
- Evidencia: factura.ts:164-168; entradas-de-gastos.ts:43; entradas-de-comprar.ts:130; notas-de-credito.ts:149-160; comprobante.ts:271-296.
- Riesgo: percepciones de IVA e IIBB (que se computan distinto) quedan mezcladas; una NC con percepción no cuadra con el papel.
- Severidad: alta junto con COM-04 (informe), media sola. Arreglo: lista de tributos `{tipo, base?, alícuota?, importe}` en los 3 formularios y en notas. Detección: prueba "cada valor de `TIPOS_DE_TRIBUTO` es alcanzable desde un esquema de entrada". Estado: VERIFICADO (PERCEP-1 ya conocido; lo nuevo son las columnas y las notas).

**COM-06 | Compras | Fechas y período: reglas en una sola capa, o en ninguna**

- (a) La política "la factura tardía entra en el mes de carga" es solo precarga de pantalla; el servidor, sin período, usa el mes de la fecha (un mes ya presentado) y acepta cualquier período entre ese mes y el actual: borrar la precarga la saltea. (b) No hay concepto de mes cerrado/presentado: anular o reemplazar una factura de un mes viejo cambia ese mes retroactivamente. (c) `fecha_del_comprobante` y vencimiento solo exigen ser fecha real (años 0001-9999): un 2062 por 2026 pone el comprobante en un mes futuro/ilegible. (d) Falta el CHECK barato `periodo >= date_trunc('month', fecha_del_comprobante)`.
- Evidencia: periodo.ts:25-35 y 30 (`periodo undefined ⇒ ok`); modelo-de-periodo.ts:13-17; factura.ts:73-76,90-92; notas: nota-de-credito.ts:76; 0129:82-83; registrar-gasto.ts:119.
- Riesgo: Libro IVA de un mes ya presentado se modifica; fechas absurdas no se detectan hasta el informe.
- Severidad: media. Arreglo: default del servidor = `max(mes de la fecha, mes de carga)` si la política es esa; CHECK de periodo vs fecha; rango de fecha de comprobante (p. ej. ≤ hoy + 1 día, ≥ hoy − N años); modelar cierre de IVA si el dueño lo quiere. Detección: C3-a/C3-b. Estado: VERIFICADO (a, c, d); SOSPECHA (b: no vi cierre de período en ningún lado).

**COM-07 | Compras | Alcance de sucursales ausente en dos casos de uso de facturas de la empresa (N3/N4)**

- Hoy: todo acto sobre una factura sin recepción (pagar, notas, reemplazar, pago a cuenta, anticipo) exige alcance TODAS vía `exigirAlcanceDelComprobante`; `anularFactura` y `registrarFactura` (N3/N4) no lo llaman. Una persona con permiso `comprobantes_de_proveedor.anular` limitada a una sucursal anula una factura de la empresa que no puede ni ver.
- Evidencia: anular-factura.ts:23-62 (sin `exigirAlcance…`; compara con anular-gasto.ts:49); registrar-factura.ts:52-90 y cargo `sucursalId: null` (registrar-factura.ts:188); comun.ts:70-74.
- Riesgo: anulación (y su espejo en el libro) fuera del alcance de quien opera; factura cargada que quien la cargó ya no puede tocar. Mezcla de sucursales, no de empresas.
- Severidad: media (anular) / baja (registrar). Arreglo: llamar `exigirAlcanceDelComprobante` en `anularFactura` y exigir TODAS en `registrarFactura`. Detección: prueba de arquitectura "todo caso de uso que toma un comprobante bloqueado llama a un `exigirAlcance*`" o prueba de integración con actor de sucursal limitada. Estado: VERIFICADO leyendo.

**COM-08 | Compras | Gasto exige CUIT solo en la base; error sin traducir**

- Hoy: `cp_gasto_completo_ck` exige `proveedor_cuit IS NOT NULL`; el servidor solo pre-valida "documento nulo y sin CUIT en el pedido". Si la parte tiene DNI/CUIL/CDI, `cuit` queda null, y completar el CUIT choca con `PARTE_CON_OTRO_DOCUMENTO`.
- Evidencia: 0129:91; registrar-compra-apoyo.ts:137-160; errores-por-restriccion-de-gastos.ts:13 (`NO_TRADUCIDA`); documento.ts:18-26 (hay DNI).
- Riesgo: ese proveedor no puede recibir gastos (dead end, mensaje técnico). Para mercadería la factura queda con `proveedor_cuit` NULL (Libro IVA sin CUIT emisor).
- Severidad: media. Arreglo: error de negocio `CUIT_REQUERIDO_EN_GASTO` antes de escribir; para persona con DNI exigir CUIT/CUIL en la ficha. Detección: C2-h. Estado: SOSPECHA fuerte (camino leído, no ejecutado).

**COM-09 | Compras/Informes | Gasto por rubro × sucursal × mes: la base no lo permite sin reconstruir**

- Hoy: (1) el reparto en centavos se hace por CONCEPTO (neto por alícuota, IVA, percepción), no por rubro, con sobrante al primero; en la base quedan solo los % por comprobante y, en el libro, el total por sucursal del cargo. (2) El ajuste de imputación no toca el libro: tras un ajuste, `distribucion_de_asiento` y la imputación vigente divergen por diseño. (3) Las NC/ND de un gasto nacen con naturaleza MERCADERIA, sin rubro ni imputación, y la lista de gastos filtra `naturaleza='GASTO' and clase='FACTURA'`: el gasto por rubro queda sobrestimado y la NC es invisible. (4) Salidas de caja con rubro (`movimiento_de_dinero.rubro_id`) y facturas GASTO pagadas en efectivo (egreso `PAGO_A_PROVEEDOR`) son dos fuentes de "gasto" que un informe puede sumar dos veces.
- Evidencia: reparto-del-gasto.ts:11-14; 0132 (encabezado: "sin tocar … el libro"); notas-de-credito.ts:168-196 (sin `naturaleza`); repositorio-de-gastos.ts:183-184; 0134:25-45.
- Severidad: media (informe de gestión; no mueve dinero). Arreglo: definir una vista/consulta única "gasto imputado" que use imputación vigente × neto por rubro con la MISMA regla de redondeo (o persistir el reparto por rubro), netee NC con el rubro/% de su factura y excluya anulados; documentar si el libro por centro debe seguir al ajuste. Detección: C3. Estado: VERIFICADO leyendo (1, 2, 3); SOSPECHA (4).

**COM-10 | Compras | Reglas capturadas pero no exigidas (ficha del proveedor, notas)**

- (a) `comprobante_de_la_ficha` (qué tipos emite el proveedor) se administra con pedidos pero nunca se consulta al cargar una factura/nota; solo se exige el punto de venta y la letra avisa. (b) Una NC/ND puede ser de letra distinta de la factura asociada y fechada antes que ella; nada lo mira (ni DB ni servidor ni pantalla).
- Evidencia: 0037:98-109; ficha.ts:265; registrar-compra-apoyo.ts:107-113,163-166; notas-de-credito.ts:107-159.
- Riesgo: comprobante A recibido de un proveedor monotributista, NC A contra Factura C: pasa. Menor: dato maestro sin efecto.
- Severidad: baja-media. Arreglo: decidir con el dueño si es aviso o freno; (b) CHECK/servidor `letra(nota) = letra(factura)`. Detección: prueba "cada tabla de ficha tiene un consumidor en un caso de uso de carga". Estado: VERIFICADO (a: grep; b: lectura).

**COM-11 | Compras | Pagos: reglas que viven en una capa o en ninguna**

- (a) El vínculo pago ↔ egreso de caja de `declararPago` es solo la clave `egreso_pago_a_proveedor_<pagoId>` (no hay columna ni FK en `pago_de_comprobante`); `pago_a_proveedor` sí tiene `caja_id` + trigger. Si un día alguien paga con efectivo por otro camino, la base no lo detecta. (b) Fecha de pago sin cota inferior (puede ser anterior al comprobante) y en `pago_de_comprobante` sin cota superior en la base (solo servidor). (c) "No se anula una factura con pago vigente": servidor + efecto indirecto del libro; sin trigger. (d) `pago_de_comprobante.importe >= 0` acepta cero.
- Evidencia: 0037:426; pagos.ts:63-67,139-146,225-232; egreso-por-origen.ts:30-32; anular-comprobante.ts:30-33; 0133:60,66.
- Riesgo: descuadre caja-pago difícil de ver; pagos fechados antes de existir la factura.
- Severidad: media (a), baja (b-d). Arreglo: columna `caja_movimiento_id` o consulta de conciliación periódica (C5); CHECK `fecha_de_pago >= fecha_del_comprobante` (por trigger), `importe > 0`. Detección: C5-a/C5-b. Estado: VERIFICADO leyendo.

**COM-12 | Compras ↔ libro | Límites duplicados que ya no coinciden**

- Hoy: comprobantes y pagos de compras admiten importes hasta ~10^16 (`numeric(18,2)`, `MAXIMO_DE_UNIDADES = 10^18-1` unidades); el libro rechaza importes 0 o > 999.999.999,99 (`asiento_de_saldo_importe_tope_ck`, `TOPE_DEL_IMPORTE_EN_CENTAVOS`). Una factura con total 0 o ≥ mil millones pasa el dominio y la DB de compras y falla al asentar el cargo (rollback con error del libro). Pagos a cuenta y retenciones ya usan 999999999.99 (0133).
- Evidencia: 0037:276-283; decimal-fijo.ts:9; asiento.ts:17,70-73; 0092 (tope_ck); 0133:43.
- Riesgo: falla cerrada y entera (no hay dinero mal asentado), pero el error es del libro, no de compras. Aumenta con la inflación.
- Severidad: baja. Arreglo: un solo tope (importar desde el libro vía `publico`) y error de negocio en `calcularComprobante`. Detección: fuente-unica test sobre `999999999.99`. Estado: VERIFICADO leyendo.

**COM-13 | Compras | Rubros: sin reactivar y código contable inalcanzable**

- Hoy: la base permite `activo true` (GRANT UPDATE (activo)); no hay caso de uso `reactivar`; `nombre_clave` es único por empresa, así que un rubro desactivado por error ni se reactiva ni se vuelve a crear con el mismo nombre. `codigo_contable` lo acepta el caso de uso pero el zod strict lo rechaza (la pantalla "todavía no tiene texto aprobado").
- Evidencia: 0129:115,251; rubros-de-gasto.ts (crear y desactivar solo); entradas-de-rubros-de-gasto.ts:7,18.
- Severidad: media-baja. Arreglo: `reactivarRubroDeGasto` (con auditoría) o permitir recrear. Estado: VERIFICADO leyendo.

**COM-14 | Compras | Dominio completo sin pantalla (registro `funciones.json`; ya conocido como deuda, con consecuencias)**

- `aplicarAnticipoAFactura`, `deshacerAplicacionDeAnticipo`, `completarDatosDeRetencion`, `retencionesConDatosIncompletos`, `anticiposSinFacturaAplicada` (CP-2c pendiente): la pantalla ya permite REGISTRAR un anticipo y pagar a cuenta con retenciones, pero un anticipo no se aplica a una factura ni se completan los datos del certificado (la pantalla avisa "Faltan datos del certificado" sin camino para completarlos). `resolverDiferencia`/`listarDiferencias`/`configurarTolerancias`: sin tolerancias definidas toda diferencia de conciliación queda ABIERTA y ninguna pantalla las muestra ni resuelve. Otros SOLO_SERVIDOR: `anularFactura` (N3/N4), `cerrarOrden`, `editarOrden`, `exportarCompras` (hay ruta de descarga), notas obtener/listar ND.
- Evidencia: funciones.json:691,730,747,776,852,1057; diferencias.ts:18-31; modelo-de-cuenta.ts:134-138.
- Riesgo: plata a favor del proveedor "atrapada" como saldo; diferencias de precio/cantidad acumuladas sin ver. Vencen entre 26 y 28/02/2027.
- Severidad: media. Arreglo: priorizar aplicar anticipo y diferencias. Detección: ya existe (`funciones-con-pantalla.test.ts`). Estado: VERIFICADO.

**COM-15 | Compras | Pantalla muestra menos de lo que distingue el dominio: estado del gasto**

- La lista y la ficha de gasto solo dicen "A pagar" o "Anulado"; un gasto con pago vigente (o saldado por pago a cuenta) sigue como "A pagar". Evidencia: lectura-de-gastos.ts:101-102; modelo-de-gastos.ts:17,78; PantallaDeFichaDeGasto.tsx:57. Severidad: baja. Arreglo: derivar estado desde pago vigente/libro. Estado: VERIFICADO.

**COM-16 | Compras | Columnas sin camino de escritura**

- `retencion_de_pago.archivo_id` (sin GRANT INSERT ni caso de uso); `tributo_de_comprobante.{descripcion,base_imponible,alicuota}` (COM-05); `comprobante_de_proveedor.fecha_de_vencimiento_de_pago` sí entra. Evidencia: 0133:105,345; 0037:353-355. Severidad: baja. Estado: VERIFICADO.

**COM-17 | Compras | RLS de INSERT no ata la persona (0037 a 0112)**

- Las políticas de alta de 0037 (y recepción, orden, devolución…) solo exigen empresa operable; desde 0129/0132/0133 también `registrado_por = app_persona_id()`. Un bug de código podría registrar a nombre de otro sin que la base lo frene. Evidencia: 0037:729-731 vs 0133:362-364. Severidad: baja. Arreglo: política uniforme (migración aditiva). Detección: test de arquitectura que exija `registrado_por` en políticas de INSERT. Estado: VERIFICADO leyendo.

**COM-18 | Compras/caja | NOT VALID sin VALIDATE (confirmación del conocido)**

- En todo `migraciones/` hay una sola `NOT VALID` (`movimiento_de_dinero_rubro_obligatorio_ck`, 0134:48-50) y cero `VALIDATE CONSTRAINT`. No hallé otras. Las filas viejas "Gasto menor/Otro" sin rubro rompen cualquier informe por rubro (query C8). Estado: VERIFICADO (grep).

**COM-19 | Compras | Cabecera vs hijas sin cinturón en la base**

- `cp_total_ck` cuida solo la suma interna de la cabecera; nada compara `neto_gravado/no_gravado/exento/iva` con líneas o `importe_por_alicuota`, ni `tributos_total` con los tributos, ni `credito` con `iva`. Hoy todo sale de un solo camino (`calcularComprobante` + `guardar*`), por eso no hay evidencia de rotura; es el tipo de invariante que una migración de datos o un 2º camino de carga rompe. Estado: VERIFICADO leyendo (ausencia). Severidad: baja. Detección: C2.

Cosas revisadas y bien (para no repetir trabajo): aislamiento por empresa en todas las tablas (columna, FK compuesta, RLS forzada); idempotencia por (empresa, clave)+huella en todos los actos; espejo único por `anula_a`; `Σ medios = importe`; tope de NC por factura bajo `FOR UPDATE`; suma 100,00 de imputaciones y ajustes; asignado ≤ recibido/facturado; orden de bloqueo documentado; enumerados de medios, retenciones, tipos de comprobante y niveles iguales entre dominio, DB y pantalla.

---

## B2. Caja, cierre, cuenta corriente, saldos

## (B) HALLAZGOS

Ninguno de severidad crítica en estos módulos. Orden por severidad y luego por módulo.

### CAJ-4 | caja (+ compras, informes) | El rubro y la sucursal imputada de una salida de dinero se capturan y NO los lee ningún informe

- **Dónde se hace cumplir hoy:** captura completa (base 0134, servidor, pantalla). Consumo: ninguno.
- **Evidencia:** columnas `movimiento_de_dinero.rubro_id`, `sucursal_imputada_id` (0134:28-34). `grep movimiento_de_dinero` fuera de `src/modulos/caja` solo aparece en `src/composicion/tx-de-caja.ts` y `entradas-de-sesion-de-caja.ts` (armado de la transacción y de la entrada), y `compras/consultas/gastos.ts` / `repositorio-de-gastos.ts` no nombran caja ni salidas. La migración declara que existe "para que el informe de gasto por rubro y sucursal no quede incompleto" (0134:1-2).
- **Riesgo y consecuencia:** el dueño carga "gasto menor" con rubro y sucursal y espera verlo en gasto por rubro/sucursal/mes; hoy ese gasto es invisible para Compras (la salida "NO crea ningún gasto de Compras", 0134:2). Además, la anulación de la salida es un espejo en `movimiento_caja` y la fila de `movimiento_de_dinero` conserva su rubro: cualquier informe futuro que sume `movimiento_de_dinero` sin descontar los egresos anulados sobrestima el gasto. Y la sucursal imputada es NULL = la de la caja (hay que `coalesce(sucursal_imputada_id, sucursal_id)`).
- **Severidad:** alta (informe de gasto incompleto = decisión de gastos con números falsos). Puede ser un tramo pendiente: SOSPECHA de que está planificado.
- **Arreglo propuesto:** definir una consulta/vista única "gasto imputado" que una gastos de Compras y salidas de Caja netas de anulación, antes de construir el informe; o declarar explícitamente que el informe de gasto por rubro es solo de Compras.
- **Detección mecánica:** prueba de arquitectura: toda columna de `registro-de-caja.ts` con consumidor "informe de gasto" debe tener una consulta que la lea (el registro de datos ya declara consumidores; ver `campos-con-dato`).
- **Estado:** VERIFICADO leyendo (ausencia de consumidor por grep); que sea planificado es SOSPECHA.

### CAJ-1 | caja | El sentido ENTRADA de `movimiento_de_dinero` (ingresar plata sin ticket) no tiene camino de entrada

- **Dónde:** base (CHECK `sentido_ck`, `forma_ck`, trigger de cuadre `movimiento_de_dinero_cuadre`, `concepto`) y dominio (`SENTIDOS_DE_MOVIMIENTO_DE_DINERO`, `ORIGEN_DEL_MOVIMIENTO_DE_DINERO`). Servidor: ningún caso de uso inserta `sentido: "ENTRADA"`; pantalla: ninguna.
- **Evidencia:** 0091:27, 55, 251-253; movimiento-de-dinero.ts:21 y :~144; `grep '"ENTRADA"' src/modulos/caja` sin escrituras; 0091 cabecera: "Nadie la escribe todavía (PR-S2, PR-E1, PR-D1)". También lo consume sin escribirlo la devolución (`devuelve_a` apunta a una ENTRADA) y la anulación de cobro de acto (0091:~320-345).
- **Riesgo:** código muerto con superficie de base grande (cuadre, bloqueo, anulación de cobros del acto): lo no ejercitado en producción es lo que más probablemente esconda bugs cuando se active. Sin ENTRADA no hay "devolución de un ingreso" real (`DEVOLUCION_DE_UN_COBRO` solo funciona hoy contra cobranzas de ticket, 0114).
- **Severidad:** media.
- **Arreglo:** construir PR-E1 o declarar el sentido "reservado" en `funciones.json` con vencimiento (hoy no figura porque no hay función declarada).
- **Detección mecánica:** regla de arquitectura: todo valor de un CHECK de enumerado (`sentido_ck`) debe tener un `insertar` que lo use (prueba de cobertura de enumerados del esquema contra los repositorios).
- **Estado:** VERIFICADO leyendo.

### CC-1 | cuenta_corriente | Límite de crédito, ficha suspendida y rol cliente: solo en el servidor; la base no liga asiento y ficha

- **Dónde:** servidor (`cargarVentaEnTx`: guard, ficha `FOR UPDATE`, `CUENTA_SUSPENDIDA`, `excesoDelLimite`, aprobación con permiso y motivo). Base: solo guarda `limite` y `estado`; ninguna FK/trigger exige que un asiento `CARGO_DE_VENTA_A_CUENTA` tenga ficha HABILITADA.
- **Evidencia:** 0106:5 ("El límite acá solo se GUARDA"); cargar-venta.ts:99-120; `registrarAsientoEnTx` exportado por `saldos_de_partes/publico.ts` y usado también por `composicion/libro-de-proveedores.ts`, `registrar-pago-a-cuenta-en-el-libro.ts`; 0092:268-330 (el trigger del asiento mira solo `parte.estado`).
- **Riesgo:** cualquier camino futuro que llame al libro con clase A_COBRAR (otro módulo, un script) puede endeudar a un cliente sin ficha, suspendido o por encima del límite, y a una parte sin rol CUSTOMER (el rol solo se mira al habilitar la ficha; si luego se desactiva el rol, el cargo sigue pasando). Dinero a crédito sin tope.
- **Severidad:** media (no hay camino hoy que lo viole; el diseño dice que el límite "no es un bloqueo duro").
- **Arreglo:** o bien un trigger en `asiento_de_saldo` para clase `CARGO_DE_VENTA_A_CUENTA` que exija ficha HABILITADA (el límite puede seguir en servidor por la aprobación), o bien restringir `registrarAsientoEnTx` con A_COBRAR a `cargarVentaEnTx` (regla de arquitectura).
- **Detección:** regla de arquitectura "solo `cuenta_corriente` registra asientos A_COBRAR" + consulta C.6.
- **Estado:** VERIFICADO leyendo; ausencia de otro llamador por grep.

### CC-2 | cuenta_corriente / saldos | Cobros parciales, ajustes y saldo a favor del cliente no tienen camino de entrada

- **Dónde:** base y dominio sí los soportan: `imputacion_de_saldo` y `saldo_de_asiento.importe_imputado <= tope` admiten imputación parcial; la clase `AJUSTE_DE_SALDO` (A_COBRAR y A_PAGAR, signo ±, exige detalle) está sembrada (0106:~148, 0092:~38). Servidor: `cobrarVentaEnTx` cobra "el cargo ENTERO: otro importe se rechaza" (`IMPORTE_INVALIDO`). Pantalla: el importe "se MUESTRA, pero NO viaja".
- **Evidencia:** cargar-venta.ts:185 y :201; modelo-de-cobrar-a-cuenta.ts:21; clases.ts:75 y :97 (`AJUSTE_DE_SALDO`, sin ningún llamador: `grep AJUSTE_DE_SALDO src apps` solo devuelve clases.ts); `REINTEGRO_DE_PROVEEDOR` tampoco tiene llamador (clases.ts:46). Comentario de siembra: "CC-6 siembra crédito a favor y nota de crédito" (clases.ts:~106).
- **Riesgo:** un cliente que paga a cuenta una parte o más de lo que debe no se puede registrar; el mostrador lo resuelve fuera del sistema y el saldo del libro queda desfasado de la realidad. Un error del libro (cargo mal hecho) no tiene cómo corregirse salvo anular el ticket.
- **Severidad:** media. Puede ser decisión (CC-3 "1 a 1") y tramo CC-6 pendiente: SOSPECHA.
- **Arreglo:** confirmar con el dueño si v1 es "ticket por ticket"; si sí, declararlo; si no, caso de uso de cobranza a cuenta parcial con imputación (el libro ya lo soporta).
- **Detección:** la misma regla de CAJ-1 aplicada a catálogos sembrados (`clase_de_asiento`): toda clase sembrada debe tener un llamador.
- **Estado:** VERIFICADO leyendo (ausencia de llamador); intención SOSPECHA.

### CIE-2 | cierre / cuenta_corriente | La venta a crédito del día no aparece en la pantalla del cierre

- **Dónde:** el servidor calcula el control `ventas.tickets_a_cuenta_corriente` (INFORMA); la pantalla lo oculta porque "no tienen texto aprobado".
- **Evidencia:** ventas/aporte-al-cierre.ts:~96-101; modelo-del-cierre.ts:56-61 y :190 (`CONTROLES_QUE_NO_SE_MUESTRAN`).
- **Riesgo:** al cerrar el día, quien cierra ve cobrado por medio y diferencias, pero no cuánto se vendió a cuenta corriente: una venta de $ 200.000 a crédito no figura ni como "por cobrar" (se excluye de `tickets_por_cobrar`, aporte-al-cierre.ts:~91) ni como crédito. El día "cierra" sin enterarse del crédito otorgado.
- **Severidad:** media. No bloquea; es información de gestión.
- **Arreglo:** texto aprobado (DEC) y mostrarlo. Sin tocar el servidor.
- **Detección:** la prueba `modelo-del-cierre.test.ts` ya compara; falta fallar si un control del servidor está en `CONTROLES_QUE_NO_SE_MUESTRAN` sin DEC con vencimiento.
- **Estado:** VERIFICADO leyendo.

### CAJ-3 | caja | Salida de dinero por medio que no es efectivo: existe en servidor y base, no en pantalla; y la pantalla nunca manda cuenta de cobro

- **Dónde:** servidor `registrarSalidaDeDineroPorOtroMedio` (acción `salidas_de_dinero.registrar`, 2ª puerta) y base (trigger diferido `egreso_con_acto`); pantalla: la página ofrece solo el efectivo de la sesión, y el pedido manda `cuentaDeCobroId: null` fijo.
- **Evidencia:** declaraciones.ts:204; casos-de-uso.ts:63; funciones.json:185-191 (SOLO_SERVIDOR, `legada`, vence 2027-02-26); salida-de-dinero/page.tsx:32-34 (`medioTipo === "EFECTIVO" && cuentaDeCobroId === null`); modelo-de-salida-de-dinero.ts:107 (`cuentaDeCobroId: null`); 0091:255.
- **Riesgo:** el dueño decidió "Q-D8 A: todas las categorías por cualquier medio" (registrar-salida-de-dinero.ts doc) pero hoy solo se puede por efectivo. Una transferencia a un proveedor sin factura (o un retiro del dueño por transferencia) no se puede registrar; se hace como efectivo falso y la conciliación por medio queda mal. Si la pantalla se amplía y sigue mandando `cuentaDeCobroId: null`, la salida cae en el balde (medio, sin cuenta) y las transferencias entrantes están en (medio, cuenta X): la conciliación muestra dos líneas que no se compensan.
- **Severidad:** media (ya registrado como deuda con vencimiento; lo nuevo es el detalle de la cuenta).
- **Arreglo:** construir la pantalla con medio y cuenta, o declarar definitivo solo-efectivo y borrar la puerta.
- **Detección:** ya existe `funciones-con-pantalla`; falta que el vencimiento dispare.
- **Estado:** VERIFICADO leyendo.

### CIE-1 | cierre / caja | Cerrar la jornada con sesiones de caja sin cerrar o sin la foto de caja: la base no lo impide

- **Dónde:** solo servidor: `impedimentosDeCaja` + control BLOQUEA al iniciar la auditoría y al cerrar; la foto de caja la congela el aporte de caja. La base valida la foto SI se inserta (`cierre_de_caja_verificar`) pero nada exige que exista, ni que las sesiones estén CERRADAS cuando la jornada pasa a CERRADA (J6: "la base no sabe nada de los módulos").
- **Evidencia:** 0026:31-33 (J6) y 91-138 (el trigger de jornada no mira caja); 0027:1562 (solo AFTER INSERT de la cabecera); cierre/comun.ts:66-77 (`aportesDeLaEmpresa` filtra por módulos activos o en solo lectura: un módulo apagado o en desarrollo "no aporta ni impide"); controles-del-dia.ts (`impedimentosDeCaja`).
- **Riesgo:** (1) si el módulo caja se apaga/queda en desarrollo con una sesión abierta, la jornada puede cerrarse sin foto y sin arqueo; la sesión abierta bloquea además al próximo día por `sesion_caja_vigente_uk` (0027:342). (2) SQL directo (soporte) puede cerrar una jornada sin aporte. Hoy nadie lo hace; es un hueco de la defensa final.
- **Severidad:** baja a media.
- **Arreglo:** trigger diferido en `jornada_de_sucursal`: al pasar a CERRADA, si existe alguna `sesion_caja` de esa sucursal y fecha, debe existir su `cierre_de_caja_de_jornada` y ninguna sesión `<> 'CERRADA'` (la base de caja ya es posterior a 0026; va en una migración de caja).
- **Detección:** consultas C.8 y C.9.
- **Estado:** VERIFICADO leyendo; el escenario "módulo apagado con sesión abierta" es SOSPECHA (no probé cómo se apaga un módulo con actividad).

### CC-3 | cuenta_corriente / saldos | Dos fechas de negocio distintas para la misma venta (jornada de la sucursal vs libro por empresa)

- **Dónde:** el vencimiento se calcula con la fecha de negocio del TICKET (sucursal, hora de corte); `asiento_de_saldo.fecha_negocio` la fija la base con la zona de la empresa y corte 00:00; la antigüedad y el estado de cuenta usan la del asiento.
- **Evidencia:** 0092:277 (`fecha_de_negocio(NEW.hecho_en, e.zona_horaria, TIME '00:00')`, y el comentario lo declara "aceptado por el orquestador el 20/11"); cargar-venta.ts:122 (plazo desde la fecha del ticket); ver-estado-de-cuenta.ts:262 (`antiguedadEnDias(c.fechaNegocio, hoy)`).
- **Riesgo:** con hora de corte 04:00, una venta a las 01:30 es de la jornada D-1 (ticket, caja, cierre) y del día D en el estado de cuenta: el cliente ve su deuda un día "más nueva", la antigüedad se desfasa 1 día y un filtro por fechas en el estado de cuenta no coincide con el cierre del día. Cuantía baja, pero es un reclamo cantado.
- **Severidad:** baja.
- **Arreglo:** guardar también la fecha de negocio del origen (ticket) en el asiento, o documentarlo en el estado de cuenta.
- **Detección:** consulta C.10.
- **Estado:** VERIFICADO leyendo; la magnitud depende de que existan sucursales con corte ≠ 00:00 (SOSPECHA).

### CAJ-2 | caja | Salida a un empleado ("adelanto de sueldo"): la persona no tiene camino de entrada

- **Dónde:** base (`tercero_persona_id` FK a persona, CHECK `tercero_ck`), dominio y servidor (`terceroPersona`, `esMiembroActivo`) lo soportan. La frontera solo arma `{ nombre }`.
- **Evidencia:** 0091:36 y ~75; registrar-salida-de-dinero.ts:197-199 y :262-268; entradas-de-sesion-de-caja.ts:260 (`tercero: v.quienRecibio === null ? null : { nombre: v.quienRecibio }`); forma de la pantalla `quienRecibio` texto (modelo-de-salida-de-dinero.ts:55-60).
- **Riesgo:** un adelanto de sueldo queda a nombre escrito a mano ("juan", "Juan P."): ninguna liquidación ni informe por empleado puede agruparlo; el control `caja.salida_sin_identificar` lo da por identificado por tener un nombre.
- **Severidad:** media-baja.
- **Arreglo:** selector de empleado en `ADELANTO_DE_SUELDO` que mande `personaId`.
- **Detección:** misma regla de CAJ-1 para columnas: toda columna de entrada de la tabla debe ser alcanzable desde un esquema de frontera.
- **Estado:** VERIFICADO leyendo.

### CAJ-5 | caja | Sucursal imputada de una salida: alcance y "activa" solo en servidor

- **Dónde:** la base exige FK compuesta (existe en la empresa); el servidor exige alcance de quien carga y sucursal activa.
- **Evidencia:** 0134:32-34; registrar-salida-de-dinero.ts:252-262.
- **Riesgo:** SQL directo o un llamador futuro imputa gasto a una sucursal inactiva o fuera del alcance: reparto de gasto adulterado. Hoy no hay otro llamador.
- **Severidad:** baja. **Arreglo:** ninguno urgente; trigger análogo al de rubro. **Detección:** C.14.
- **Estado:** VERIFICADO leyendo.

### CAJ-6 | caja | La base no exige que cada sesión tenga FONDO_INICIAL

- **Evidencia:** 0027:536 (solo UNIQUE parcial de "a lo sumo uno"); `abrirSesion` los escribe juntos (abrir-sesion.ts:~183-217, SOSPECHA de lectura parcial).
- **Riesgo:** sesión sin fondo = esperado de efectivo sin el fondo: el arqueo cierra "bien" con diferencia equivocada (el esperado se recalcula, no hay nadie que mire el fondo). Solo por SQL directo o bug.
- **Severidad:** baja. **Arreglo:** disparador diferido "sesión ⇒ un FONDO_INICIAL" o CHECK vía cierre. **Detección:** C.7.
- **Estado:** VERIFICADO (la base no lo exige); que `abrirSesion` los escribe juntos viene de la lectura del encabezado de 0027 C1 y de la documentación (SOSPECHA).

### SAL-1 | saldos_de_partes | `registrarAsientoEnTx` devuelve éxito silencioso por origen aunque la huella no coincida

- **Evidencia:** registrar-asiento.ts:34-46 (por clave se compara huella; por origen NO: `return ok({ ..., yaExistia: true })` aunque la parte, el importe o la clase del pedido sean otros).
- **Riesgo:** un llamador que reintenta el mismo origen con otro importe (p. ej. un cargo recalculado) cree haber registrado el nuevo valor; el libro conserva el viejo y el saldo queda desfasado sin error. Hoy los dos llamadores usan claves y orígenes deterministas (el ticket no se corrige, no hay `corregir-ticket` en ventas).
- **Severidad:** baja. **Arreglo:** comparar la huella (o parte/importe) contra la del existente y devolver `ORIGEN_YA_REGISTRADO` si difiere. **Detección:** prueba unitaria del puerto con mismo origen y otro importe.
- **Estado:** VERIFICADO leyendo.

### SAL-2 | saldos_de_partes / cuenta_corriente | Las funciones `*EnTx` del libro y de la cuenta no autorizan: confían en que el llamador lo hizo

- **Evidencia:** comun.ts:9 (solo `exigirActor`); `cobrarVentaEnTx`, `anularCargoDeVentaEnTx`, `anularCobranzaDeVentaEnTx` sin `exigirAccion` (cargar-venta.ts:161, 188, 226; solo `cargarVentaEnTx` y `aprobarExcesoEnTx` lo hacen, :99 y :73). La documentación lo declara ("ya autorizó con `tickets.cobrar`", :185).
- **Riesgo:** una composición nueva que las llame sin guard escribe asientos sin permiso. Contrato implícito, sin chequeo.
- **Severidad:** baja (por diseño). **Arreglo:** regla de arquitectura "todo `*EnTx` exportado por `publico.ts` de un módulo de dinero declara en su cabecera quién autoriza".
- **Estado:** VERIFICADO leyendo; que haya un llamador sin guard es SOSPECHA (no recorrí `composicion/` y `ventas` entero).

### CC-4 | cuenta_corriente | "Hoy" fijo en Argentina frente a `empresa.zona_horaria` configurable

- **Evidencia:** fecha-civil-hasta-hoy.ts:29 (`hoyEnArgentina`, regla permanente "UTC-3"); listar-clientes-con-cuenta.ts:70 y ver-estado-de-cuenta.ts:150 lo usan para "vencida"; el libro y la caja usan `empresa.zona_horaria` (0092:277; 0027:379-385), editable por plataforma (0001:634).
- **Riesgo:** nulo mientras todas las empresas estén en Argentina (hoy cierto por regla del proyecto); si una empresa cambia de zona, "vencida" y la fecha del libro discrepan.
- **Severidad:** baja. **Detección:** prueba que falle si `zona_horaria` ≠ Buenos Aires en el GRANT/trigger, o un solo origen de "hoy".
- **Estado:** VERIFICADO leyendo.

### SAL-3 | saldos_de_partes | Menores

- `vence_el` solo exige `isfinite` (0092:103): puede ser anterior a la fecha del asiento (nace "vencido"). Baja.
- El comentario "Invariante (al confirmar): Σ por centro = `saldo_de_parte`" (0092:233) no corresponde a ningún trigger diferido propio (solo hay dos constraint triggers, 509 y 514, sobre la distribución de cada asiento): vale por construcción (Σ de cada asiento = importe), pero nada lo verifica ante un derivado corrompido. Baja; ver C.2.
- La anonimización de una parte (estado ANONIMIZADA) bloquea TAMBIÉN los espejos y cobranzas nuevas (el chequeo precede a la rama ORIGINAL/ANULACION, 0092:283-296); `anonimizarParte` exige saldo 0 (0105:2), así que un cargo abierto neto 0 no la frena y un espejo posterior sería rechazado. Muy improbable. Baja, SOSPECHA de interacción no probada.
- `asiento_de_saldo` no mira el rol de la parte (CUSTOMER/PROVEEDOR) (0092:268-330): ver CC-1.

### Reglas ya conocidas que verifiqué en mis módulos (no son hallazgos nuevos)

- NOT VALID sin VALIDATE: `movimiento_de_dinero_rubro_obligatorio_ck` (0134:46-50). Es el único NOT VALID de las migraciones (`grep NOT VALID migraciones/*.sql` → solo 0134). Las filas viejas de GASTO_MENOR/OTRO quedan sin rubro (C.12 las cuenta).
- Brecha de `anularPago` (compras): `anularEgresoEnTx` solo anula con sesión ABIERTA; con la caja cerrada "hay que corregirla en caja" (egreso-por-origen.ts:241-247).

---

## B3. Stock, catálogo, producción, listas, comandas, salón

## (B) HALLAZGOS

Severidad máxima encontrada: media. Ninguno mueve dinero, mezcla empresas ni falsea comprobantes.

### STK-CAL-1 | stock | Control de lote por pantalla fija el modo y apaga la calidad | media | VERIFICADO

- Regla o capacidad: el dominio y la base soportan dos modos de control (`LOTE`, `LOTE_Y_VENCIMIENTO`), `con_calidad` y cuatro estados de calidad (`EN_CUARENTENA`, `EN_REVISION`, `LIBERADO`, `RECHAZADO`).
- Dónde se hace cumplir hoy: base (CHECK `control_de_lote_modo_ck`, triggers `calidad_de_lote_*`) y servidor (`controlarLote` acepta los dos modos, exige la perilla `calidad_de_lote`; `decidirCambioDeCalidad`). La pantalla «Controlar por lote» no deja elegir.
- Evidencia: src/composicion/lotes-escritura-web.ts:66-70 (`modo: "LOTE_Y_VENCIMIENTO", conCalidad: false` fijos); src/modulos/stock/casos-de-uso/lotes.ts:61-96; src/modulos/stock/dominio/calidad.ts:8; arquitectura/pantallas/funciones.json:1880-1885 (`stock.cambiarCalidadDeLote` SOLO_SERVIDOR, `legada`, vence 2027-02-26).
- Riesgo: un artículo no puede llevar lote sin vencimiento ni cuarentena/liberación de lotes desde ninguna pantalla; si un cliente de alimentos necesita calidad, solo se puede pidiéndolo a soporte con el servidor. Mismo patrón que PERCEP-1 (capacidad en dominio/base, un solo camino en pantalla).
- Arreglo propuesto: o bien la pantalla ofrece modo y calidad (y la pantalla de cambio de calidad), o se declara en las fichas que LOTE y calidad no se ofrecen todavía y se retiran de la lista de permitidos del servidor para que no haya capacidad fantasma.
- Detección mecánica: prueba que cruce los valores de `CALIDADES_DE_LOTE` y del modo con las constantes literales de `src/composicion/*-web.ts` (grep de `modo:`/`conCalidad:` con literal) y falle si un enumerado del dominio no tiene origen en un formulario; o extender `funciones-con-pantalla.test.ts` para que una función `SOLO_SERVIDOR` sin fecha de pantalla impida el modo asociado.

### COM-TKT-1 | comandas / ventas | Impresora de ticket y documento TICKET sin consumidor | media-baja | VERIFICADO

- Regla o capacidad: se puede registrar una impresora con uso `TICKET` y papel 58 u 80; el dominio/base de comandas admite el documento `TICKET` (`trabajo_imp_tipo_ck`) y `anchoDe(..., "TICKET")`.
- Dónde se hace cumplir hoy: el ticket del cliente que imprime «Imprimir ticket» (ventas) usa ancho 80 fijo: "ventas no conoce impresoras". La pantalla de comandas solo imprime COMANDA y ANULACION.
- Evidencia: src/modulos/ventas/consultas/documento-del-ticket.ts:17-18,33 (`ANCHO_POR_DEFECTO: PapelEnMm = 80`); src/composicion/cobrar-web.ts:360 ("el ancho queda en el de la consulta, 80 mm"); apps/web/ui/plantillas/salon/ImpresionDelDocumento.cliente.tsx:23 (`tipo: "COMANDA" | "ANULACION"`); src/modulos/comandas/dominio/impresion.ts:16-19; apps/web/ui/plantillas/salon/modelo-de-impresoras.ts:24-25.
- Riesgo: el gerente configura una impresora de tickets de 58 mm y el ticket sale igual en 80 mm; el trabajo de impresión TICKET (reintento, histórico) nunca existe. Sin dinero.
- Arreglo propuesto: que ventas pida el ancho a la impresora TICKET de la sucursal por un puerto (como `anchoDe`), o retirar el uso TICKET de la pantalla de impresoras hasta que se conecte.
- Detección mecánica: la regla de enumerados con pantalla (ver STK-CAL-1): `USOS_DE_IMPRESORA` incluye TICKET pero ningún lector de `impresora.uso = 'TICKET'` fuera de comandas.
- Nota de pantalla: `comandas.enviosDeCuenta` y `comandas.fichaDeEnvio` ya figuran como SOLO_SERVIDOR legados (funciones.json), no son nuevos.

### STK-COSTO-1 | stock | El costo promedio y su cantidad valorizada solo los garantiza el servidor | media | VERIFICADO

- Regla: `costo_de_articulo` es el estado del promedio móvil por (depósito, artículo) y `costo_de_renglon` el costo congelado de cada renglón; el stock valorizado y el costo de receta/orden salen de ahí.
- Dónde: servidor (`costearMovimiento`). La base solo exige FK al saldo, costo > 0 y cantidad_valorizada ≥ 0; el rol de la app puede hacer UPDATE (costo_unitario, cantidad_valorizada) sin ninguna relación con los renglones. No hay chequeo de que cada renglón tenga su fila de costo ni de que `cantidad_valorizada ≤ existencia`.
- Evidencia: migraciones/0031_stock_costos.sql:55-66,87-100,134-136 (GRANT UPDATE por columna); src/modulos/stock/casos-de-uso/costos.ts:120-222; migraciones/0053:27-33.
- Riesgo: una corrección manual de datos, una compensación o un bug dejan un promedio que no corresponde al libro y el stock valorizado y el costo de recetas (margen) quedan mal sin que ninguna restricción lo note. Afecta decisiones de precio, no mueve caja.
- Arreglo propuesto: no tocar la base; sumar una verificación periódica (ver consultas C-3, C-4, C-5) a `stock.verificarSaldos` (hoy SOLO_SERVIDOR sin pantalla, funciones.json) o una prueba de integración que recompute el promedio desde el libro.
- Detección mecánica: las consultas C-3 a C-5 de abajo; ninguna está implementada como test según lo que leí (no verifiqué el contenido completo de `verificarSaldos`).

### SAL-ANCLA-1 | salon / ventas | La cuenta de una mesa está atada a la mesa solo por convención del servidor | media | VERIFICADO (lo estructural); race SOSPECHA

- Regla: una cuenta con `ancla_tipo = 'salon.mesa'` apunta a una mesa existente, activa y de la misma sucursal; una mesa no se desactiva con cuenta abierta; `ocupacion_de_mesa.mesa_id` coincide con el ancla de la cuenta abierta.
- Dónde: servidor (`mesaDelAlcance`, `cuentaAbiertaPorAncla`). La base tiene el ancla opaca (CHECK de forma y UNIQUE por ancla abierta, sin FK a mesa ni trigger) y solo valida sucursal en `ocupacion_de_mesa`.
- Evidencia: migraciones/0028_ventas.sql:104-105,124,134; 0038_salon.sql:146-184 (el ancla se puede mover); src/modulos/salon/casos-de-uso/mesas.ts:234-250; src/modulos/salon/casos-de-uso/cuenta-de-mesa.ts:8; migraciones/0128:48-63 (el único trigger que cruza cuenta y mesa).
- Riesgo: un camino que no pase por el caso de uso de salón (por ejemplo un script de soporte) puede crear una cuenta anclada a una mesa de otra sucursal o inexistente, que no aparece en ningún plano y retiene la mesa «ocupada». SOSPECHA de carrera entre `desactivarMesa` y la apertura de una cuenta (no verifiqué si `desactivar` bloquea la mesa con `FOR UPDATE` antes de mirar la cuenta; `fijarActiva` va por versión).
- Arreglo propuesto: un trigger de cuenta_consumo que, si `ancla_tipo = 'salon.mesa'`, exija mesa de la misma empresa y sucursal y activa (solo al abrir o mover el ancla); o dejarlo y cubrirlo con la consulta C-9.
- Detección mecánica: C-9 y C-10.

### STK-NEG-1 | stock | El control de existencia negativa no alcanza ajustes ni anulaciones | baja (decisión documentada) | VERIFICADO

- Regla: nivel `stock.existencia_negativa` (PERMITIR, AVISAR, BLOQUEAR) por empresa/sucursal.
- Dónde: base y servidor, ambos solo para SALIDA y TRANSFERENCIA. Un AJUSTE con RESTA, la ANULACION de una ENTRADA (que resta) y el movimiento de conteo pueden dejar el saldo en negativo sin bloqueo, sin confirmación y sin auditar la excepción.
- Evidencia: migraciones/0030_stock.sql:701; src/modulos/stock/dominio/control.ts:48-50; src/modulos/stock/casos-de-uso/movimientos.ts:312-316 ("Un ajuste NUNCA se bloquea por existencia negativa"); anulaciones.ts:30.
- Riesgo: con nivel BLOQUEAR, anular una compra ya consumida o ajustar con resta deja el stock negativo; el nivel promete más de lo que impide. Está dicho en comentarios, pero la perilla no lo avisa.
- Arreglo propuesto: dejar constancia en la ficha de la perilla, o auditar la excepción también en ajustes y anulaciones (no bloquear).
- Detección mecánica: C-1 (saldo negativo) + C-2 (renglón negativo de clase no controlada) y la alarma del cierre (`stock.existencias_negativas` en aporte-al-cierre.ts:38).

### STK-ARB-1 | stock | Profundidad de recetas: la base solo mide hacia abajo | baja | VERIFICADO

- Regla: ≤5 niveles de receta dentro de receta, sin ciclos.
- Dónde: el trigger diferido baja desde el producto guardado; el servidor mide hacia arriba (quién usa esta receta) y la base no. Un guardado que respeta "5 hacia abajo" puede dejar a un producto padre en 7 niveles.
- Evidencia: migraciones/0032_lotes_y_recetas.sql:191-232 (`camino.nivel < 7`, `v_niveles > 5` solo sobre `v_producto`); migraciones/0116:141-170 (reescritura por ámbito); src/modulos/stock/casos-de-uso/arbol-de-recetas.ts:3-10.
- Riesgo: una venta o una orden del padre falla con `RECETA_DEMASIADO_ANIDADA` si algún escritor evita `guardarComposicion`. El camino normal está cubierto.
- Arreglo propuesto: ninguno urgente (documentado en el propio archivo); si se quiere defensa en profundidad, medir hacia arriba en el trigger.
- Detección mecánica: C-6.

### PRO-COSTO-1 | produccion | La base de la orden acepta costo 0; el resto del costeo ya no | baja | VERIFICADO

- Regla: costo nunca cero (dueño, 0053): "sin costo" es nulo.
- Dónde: servidor (cierra `SIN_COSTO` si el unitario redondea a 0); base de producción conserva `orden_costo_ck CHECK (costo_unitario >= 0)` porque 0053 solo tocó `costo_de_articulo` y `costo_de_renglon`.
- Evidencia: migraciones/0033_produccion.sql:83,117; migraciones/0053:27-33 (no nombra `orden_de_produccion`); cerrar-orden.ts:264-268.
- Riesgo: límites desalineados en dos capas; si un camino futuro guarda costo 0 en la orden, el producto nace con costo 0 DEFINITIVO.
- Arreglo propuesto: migración que lleve `orden_costo_ck` a `> 0`, con freno si hay filas en 0 (como 0053).
- Detección mecánica: C-7; o ampliar la prueba que compara los CHECK de costo.

### CAT-PUB-1 | catalogo | La RLS pública es más laxa que el lector de la carta | baja | VERIFICADO

- Regla: un producto oculto (en la empresa o en esa sucursal) no sale en la carta pública.
- Dónde: solo el lector (`ocultoPor` sobre `disponibilidad_de_producto`); la política `producto_publico_de_carta` exige activo, sección y clase VENDIBLE/REVENTA pero no mira la disponibilidad ni `falta_completar`.
- Evidencia: migraciones/0044_lectura_publica_de_carta.sql:81-85; src/modulos/catalogo/persistencia/lector-publico-de-carta.ts:198-224,299.
- Riesgo: bajo. El rol público solo lo usa el lector; el dato no es secreto (es la carta). Se vuelve problema si se agrega otro lector sin el filtro.
- Arreglo propuesto: sumar `NOT EXISTS (oculto)` a la política, o dejar nota en la ficha del lector.
- Detección mecánica: prueba de integración que lea con el rol público un producto oculto y espere cero filas.

### Observaciones sin nivel de hallazgo

- Aislamiento por sucursal: la RLS de todas las tablas de estos módulos es solo por empresa; la restricción por sucursal está en el servidor (alcance de la persona). Es el diseño general; lo muestreé en stock (12 consultas con `alcance`, escrituras con `exigirAlcanceDeSucursal`) y en catálogo (`exigirAlcanceTotal` para precio de empresa). No lo auditamos módulo por módulo en comandas/salón: ver (D).
- Stock valorizado: la pantalla muestra un depósito por vez (`existenciasValorizadas`) y deja fuera de la suma lo que no tiene costo (nunca cero). No hay consolidado por sucursal o empresa; no es un hallazgo (se ve en src/composicion/valorizado-web.ts:19-23,91-96), solo lo anoto para barrido 3.
- Deuda de pantalla ya declarada (no nueva): 28 funciones SOLO_SERVIDOR de estos módulos en funciones.json (stock.verificarSaldos, stock.existenciasNegativas, stock.libroDeArticulo, stock.retirarComposicion, stock.costoDeRenglon, catalogo.guardarGrupoDeOpciones, catalogo.preciosDelProducto, etc.), todas con `vence` entre 2027-01-29 y 2027-02-28.
- Alta rápida de producto: solo ofrece MATERIA_PRIMA, ELABORADO y REVENTA (modelo-de-alta-rapida.ts:17-19); INSUMO y VENDIBLE se dan de alta con la ficha completa. No es falla: la ficha lo cubre.
- Los enumerados siguientes sí tienen camino de entrada completo: uso del depósito (3 valores), motivos manuales de entrada/salida (`motivosManualesDe`), forma/tamaño de mesa (3×3), papel 58/80, clase del grupo de opciones (INCLUIDA/ADICIONAL/VARIANTE) y alícuota de producto.

---

## B4. Ventas, fiscal, clientes, portal

# (B) HALLAZGOS

Orden: por severidad. Los que están marcados «decisión del dueño» NO se recomiendan cambiar sin consultarle; se listan porque la cuenta no cierra por construcción.

---

### VFCP-1 — Ambiente fuera de la identidad y de la vigencia del comprobante (HOMOLOGACION contamina PRODUCCION)

- **Módulo:** fiscal + ventas.
- **Regla o capacidad:** «a lo sumo un comprobante vigente por origen/emisor/clase» y «un ticket está facturado si su comprobante vigente vale».
- **Dónde se hace cumplir hoy:** BASE con un índice que NO incluye `ambiente`; SERVIDOR con una lectura de vigencia que tampoco lo mira.
- **Evidencia:**
  - `migraciones/0009_facturacion.sql:280-281` (`comprobante_identidad_uk` = `empresa_id, origen_tipo, origen_id, emisor_id, clase`, sin `ambiente`).
  - `migraciones/0009_facturacion.sql:108` y `:111`: el punto de venta nace en HOMOLOGACION por defecto (D6, `:61-63`).
  - `src/modulos/fiscal/persistencia/lecturas-de-vigencia.ts:38-46` y `:72-80`: la lectura por id y por origen filtra por empresa/id/origen y no por ambiente.
  - `src/modulos/ventas/casos-de-uso/comprobante-vigente-del-ticket.ts:35-54`: «facturado» = el puntero vigente + la vigencia de fiscal; sin ambiente.
  - `migraciones/0009_facturacion.sql:604-612`: una nota solo puede asociarse a un comprobante del MISMO ambiente (`v_aso.ambiente <> NEW.ambiente`).
  - No hay ninguna mención a `HOMOLOGACION` en `src/modulos/ventas` ni en `src/composicion/facturacion*.ts` que bloquee emitir desde un ticket en homologación (grep sin resultados).
- **Riesgo y consecuencia:** un comercio que prueba «Emitir desde el ticket» en homologación (que es el ambiente por defecto) deja esos tickets con un comprobante AUTORIZADO de pruebas. Al pasar el punto de venta a PRODUCCION: (a) `TICKET_YA_FACTURADO` impide emitir la factura real; (b) la base impide acreditar el comprobante de homologación desde un punto de venta ya en producción (ambiente distinto); (c) el índice impide crear otro comprobante vigente para el mismo origen. Resultado: tickets que el sistema da por «facturados» sin factura real ARCA, y sin salida por pantalla. Es falsear el estado fiscal del ticket. Aplica de lleno al alta de clientes nuevos (restaurantes y el hotel dedicado).
- **Severidad:** **crítica** (falsea el estado fiscal; no mueve dinero directamente pero deja ventas sin comprobante real).
- **Arreglo propuesto (sin hacerlo):** (1) agregar `ambiente` al índice de identidad (migración: DROP/CREATE INDEX; es más ancho, toda fila existente lo cumple); (2) filtrar por `ambiente` del punto de venta vigente en `crearLecturaDelOrigen`/`vigencia`; o (3) como mínimo, que la consulta de «facturado» de ventas ignore comprobantes de HOMOLOGACION cuando el emisor opera en PRODUCCION. Decidir con el dueño qué pasa con los tickets de pruebas ya emitidos.
- **¿Cómo se detectaría mecánicamente?** Prueba de integración: emitir desde ticket con PV en HOMOLOGACION, cambiar a PRODUCCION, y afirmar que se puede emitir de nuevo. Regla de arquitectura: todo `UNIQUE INDEX` de `comprobante` debe contener `ambiente` (o figurar en lista exenta). Consulta C-4.
- **Estado:** VERIFICADO leyendo cada pieza; la secuencia completa (homologación → producción con tickets ya facturados) NO la reproduje (no hay DB). Hay que confirmar si el cambio HOMOLOGACION→PRODUCCION exige algo sobre comprobantes previos (`cambiarAmbienteDePuntoDeVenta`, `crear-y-editar-punto-de-venta.ts`; solo vi que frena con serie EN_CURSO, `0009:63-67`).

---

### VFCP-2 — El puntero ticket→comprobante no se cruza en la base (total, sucursal, receptor) y un ticket facturado puede pasar a ANULADO por SQL

- **Módulo:** ventas (+ fiscal).
- **Regla:** el comprobante que figura en `documento_de_ticket` es el del ticket (mismo total, misma sucursal, mismo origen); un ticket con comprobante vigente no se anula (se acredita con NC primero).
- **Dónde hoy:** SERVIDOR (`TOTAL_NO_COINCIDE`, `PUNTO_DE_VENTA_DE_OTRA_SUCURSAL`, `TICKET_CON_COMPROBANTE_VIGENTE`). BASE: solo FK compuesta al `comprobante` y que el ticket esté EMITIDO/COBRADO al insertar el puntero.
- **Evidencia:** `migraciones/0029_facturacion.sql:68-86` (FK `documento_comprobante_fkey`, sin cruce de importes ni sucursal) y `:92-120` (alta solo mira estado y ejemplar); `migraciones/0108_facturar_antes_de_cobrar.sql` (reemplaza `documento_validar_alta` sin sumar cruces); `migraciones/0028_ventas.sql:650-653` (COBRADO→ANULADO libre en la base); `src/modulos/fiscal/casos-de-uso/emitir-comprobante.ts:148-149,248-249`; `src/modulos/ventas/casos-de-uso/anular-ticket.ts:127-134`.
- **Riesgo:** un bug futuro o un script (la base es la última línea) puede dejar (a) un ticket facturado por un monto distinto o en otra sucursal, o (b) un ticket ANULADO cuya factura sigue vigente ante ARCA: el negocio informa una venta que su sistema dice anulada, con IVA que se declara y no se cobra. Hoy el camino de la aplicación lo cierra bien; no es explotable por un usuario normal.
- **Severidad:** alta (comprobante fiscal vs. venta; defensa en profundidad faltante).
- **Arreglo:** trigger en `documento_de_ticket` (alta): `comprobante.total = ticket_ejemplar.total`, `comprobante.sucursal_id = ticket.sucursal_id`, `origen_id` coherente. Para (b) la base de ventas no puede ver fiscal por diseño (J6 de 0026 / ADR-014): dejarlo como consulta de control periódica (C-5) y como invariante en el cierre del día.
- **Detección mecánica:** consultas C-3 y C-5; prueba de integración «anular ticket con documento vigente falla aunque se salte el caso de uso».
- **Estado:** VERIFICADO leyendo.

---

### VFCP-3 — El cobro de caja que sostiene una cobranza no tiene ningún vínculo en la base

- **Módulo:** ventas (+ caja).
- **Regla:** Σ de los cobros de caja de una cobranza = total del ticket; cada cobro es de esa cobranza, de la sucursal del ticket y de una sesión abierta.
- **Dónde hoy:** la base de ventas cuadra Σ `aplicacion_de_cobro.importe` = total del ejemplar (`0028:970-973`), pero `cobro_id`, `cuenta_de_cobro_id`, `caja_id` y `sesion_de_caja_id` son opacos, sin FK: «los valida el puerto en la transacción». El importe REAL del cobro vive en `movimiento_caja.importe` y no se compara con `aplicacion_de_cobro.importe` en ningún lado de la base.
- **Evidencia:** `migraciones/0028_ventas.sql:297,319-330`; `src/modulos/ventas/casos-de-uso/cobrar.ts:145` (`cuadrarCobros`) y `:180-212`.
- **Riesgo:** el ticket dice COBRADO por $X y la caja registró otro monto, o un cobro de otra sucursal/otro ticket. Es dinero: el cierre de caja y la conciliación dejarían de cuadrar sin que ninguna restricción lo impida.
- **Severidad:** alta (puede mover dinero; hoy cerrado por el servidor en una sola transacción).
- **Arreglo:** FK compuesta `aplicacion_de_cobro(cobro_id, empresa_id) → cobro(movimiento_id, empresa_id)` más un trigger diferido que compare `importe` con `movimiento_caja.importe`; ventas dependería de caja (ya lo hace: 0028 exige 0027). Alternativa: consulta de control (C-2) en el cierre.
- **Detección:** C-2. Prueba de integración que inserte directo en `aplicacion_de_cobro` un `cobro_id` inexistente.
- **Estado:** VERIFICADO leyendo (la ausencia de FK/trigger); no verifiqué `0027` línea por línea para confirmar que `cobro` no tiene un trigger que mire `aplicacion_de_cobro` (grep de `aplicacion_de_cobro` en `migraciones/` solo da 0028 y comentarios de 0091/0114).

---

### VFCP-4 — Nota de débito: existe en dominio, base y servidor, pero ninguna pantalla la emite (y el registro dice que sí)

- **Módulo:** fiscal.
- **Regla/capacidad:** `NOTA_DEBITO_A/B/C` (clase permitida en base y dominio).
- **Dónde hoy:** B + S la soportan. `funciones.json` marca `fiscal.emitirNotaDeDebito` como `CON_PANTALLA` en `/s/app/facturacion/comprobantes`.
- **Evidencia:** `apps/web/app/s/app/acciones-de-facturacion.ts:29` define `emitirNotaDeDebitoAccion`; `grep` de ese símbolo en todo `apps/` devuelve solo esa línea (ningún componente ni página la importa). `arquitectura/pantallas/funciones.json:1284`. La pantalla de «anular» arma solo NC (`pedido-de-anulacion.ts:23-30`, `modelo-de-anulacion.ts:41`).
- **Riesgo:** no se puede emitir un ajuste a favor del negocio (intereses, diferencias de precio) desde la app; peor, el registro dice que está resuelto: la regla de «alcanzabilidad/registro de funciones» tiene un hueco (CLAUDE.md lo admite: «No ve: que la `ruta` declarada de verdad llame a la función»). Además, una Server Action exportada y sin llamador es superficie sin uso.
- **Severidad:** media.
- **Arreglo:** decidir si ND entra (pantalla) o se declara `SOLO_SERVIDOR` con vencimiento y se quita la acción de `acciones-de-facturacion.ts`.
- **Detección:** nueva regla: cada `*Accion` exportada en `apps/web/app/s/app/acciones-*.ts` debe tener un importador en `apps/web` (grep estático); y para `CON_PANTALLA`, que la acción de esa función aparezca importada desde la `ruta` declarada.
- **Estado:** VERIFICADO leyendo.

---

### VFCP-5 — Emisión manual: la base y el servidor admiten servicios, IVA discriminado y descuento; la pantalla fija PRODUCTOS / IVA incluido / sin descuento

- **Módulo:** fiscal (y emisión desde ticket).
- **Evidencia:** B: `0009:158-168` (`concepto` y fechas de servicio), `:170` (`modo_de_precio`), `0009:305` (`descuento`). S: `src/composicion/entradas-de-facturacion.ts:72,94,96` (acepta `concepto`, `servicio`, `modoDePrecio`). P: `apps/web/ui/plantillas/facturacion/pedido-de-emision.ts:31-33` (tipos literales), `:72-80`. Emisión desde ticket: `emitir-factura-de-origen.ts:40,107` (`concepto: "PRODUCTOS"`).
- **Riesgo:** un negocio de servicios (el hotel, alquileres) no puede facturar servicios con período por la pantalla; si alguien llama a la API directo funciona (no hay hueco de seguridad, sí de capacidad). Tampoco se puede facturar una factura A con IVA discriminado en precio neto (algo habitual para clientes empresa).
- **Severidad:** media (capacidad; para el hotel puede ser bloqueante cuando haya reservas).
- **Arreglo:** decidir con el dueño qué se expone; es una decisión de aplicación (textos, campos, datos registrados), no de negocio.
- **Detección:** test que recorra `CONCEPTOS`, `MODOS_DE_PRECIO` y `CLASES` del dominio y exija una entrada de pantalla o una exención declarada con vencimiento.
- **Estado:** VERIFICADO leyendo.

---

### VFCP-6 — La letra del comprobante no está atada en la base a la condición de IVA del emisor ni del receptor

- **Módulo:** fiscal.
- **Regla:** RI emite A/B según el receptor; monotributo y exento emiten C; A solo a receptores que la admiten.
- **Dónde hoy:** SERVIDOR (`letraParaFactura`, `condicionAdmiteLetra`). BASE: solo `letra C ⇒ IVA incluido, iva=0` y que la foto de la condición del emisor coincida con los datos fiscales.
- **Evidencia:** `src/modulos/fiscal/dominio/letra-de-comprobante.ts:20-29`; `migraciones/0009_facturacion.sql:157,172,186` (no hay CHECK que cruce `tipo_comprobante` con `emisor_condicion_iva` / `receptor_condicion_iva`); `grep emisor_condicion_iva migraciones/` solo da 0009, 0016 y 0017 (comparación con datos fiscales).
- **Riesgo:** un bug o un script puede persistir una factura B de un monotributista, o una factura A a consumidor final; ARCA la rechaza (queda RECHAZADO, no es un comprobante falso en producción), pero consume número/cola y ensucia el libro.
- **Severidad:** media.
- **Arreglo:** CHECK `(emisor_condicion_iva = 'RESPONSABLE_INSCRIPTO') = (right(tipo_comprobante,1) IN ('A','B'))` es seguro y barato (monotributo/exento ⇒ C; la nota hereda la letra del asociado). El cruce con el receptor para A vs B requeriría una función SQL espejo (con prueba que compare con `CONDICIONES_QUE_ADMITEN_A`).
- **Detección:** C-6 (consulta); prueba espejo base↔dominio ya existente para otras listas: extender.
- **Estado:** VERIFICADO leyendo. Aclaración: el CHECK del emisor depende de que la nota «hereda» la letra del asociado también cuando el emisor cambió de condición (el dominio ya lo prevé: `nota-asociada.ts:25-27`); hay que revisarlo antes de crear el CHECK.

---

### VFCP-7 — Base verifica sumas pero no la aritmética del IVA por alícuota

- **Módulo:** fiscal.
- **Evidencia:** `0009:318-330` (`comprobante_alicuota`: `total = neto + iva`, `iva <= total`, exento/no gravado sin IVA) y `:741-806` (suma de filas = columnas del comprobante). No hay `iva = redondeo(neto × tasa)`.
- **Riesgo:** un neto/IVA repartido mal entre filas (que sigan sumando bien) llega a ARCA como AlicIva incorrecto, rechazo 10051/10048, o peor, se autoriza algo con IVA distinto del real. La regla sí está bien resuelta en el dominio (`calculo-de-renglones.ts`, con golden `calculo-de-renglones.golden.txt`).
- **Severidad:** media-baja (defensa en profundidad; el dominio está cubierto por golden y mutación).
- **Arreglo:** CHECK por fila en `comprobante_alicuota` que acote `iva` a `[neto×tasa − 0,005 ; neto×tasa + 0,005]` (la tasa sale del `alicuota` de la propia fila) — cuidado con el prorrateo por renglón (D4): hay que confirmar si el desglose agrega varios renglones redondeados.
- **Detección:** C-7.
- **Estado:** VERIFICADO leyendo la ausencia en la base; **SOSPECHA** de que el CHECK exacto sea viable sin romper el prorrateo (no lo leí en `calculo-de-renglones.ts` a fondo).

---

### VFCP-8 — Nota de crédito/débito sin tope contra el comprobante asociado (decisión del dueño D-11 / D-72)

- **Módulo:** fiscal.
- **Regla:** acumulado de NC ≤ total de la factura.
- **Dónde hoy:** NADIE bloquea (decisión): servidor sin tope, la pantalla avisa sin bloquear; la etiqueta pasa a TOTAL.
- **Evidencia:** `acreditacion.ts:11` («No hay tope … D-11»); `nota-asociada.ts:36-37` («es un control (ADR-008), no una regla»); `eleccion-de-anulacion.ts:17,148` (aviso D-72); trigger de alta solo verifica estado/letra/receptor (`0009:603-612`).
- **Riesgo:** dos NC del total contra una misma factura (doble clic con claves distintas, dos cajeros, una API) acreditan el doble: ARCA lo aprueba con observación 10237. Para el negocio es IVA a favor de menos y, si el ticket se devuelve por caja, doble devolución.
- **Severidad:** media (ya aceptada por el dueño como control, no como regla). Mencionada porque la cuenta «Σ NC ≤ factura» no cierra por construcción.
- **Arreglo:** ninguno sin consultar al dueño; si lo acepta, que sea un control en el cierre (C-8), no un bloqueo.
- **Detección:** C-8.
- **Estado:** VERIFICADO (la decisión está escrita en el código).

---

### VFCP-9 — Anular un ticket COBRADO deja el dinero en caja sin devolución exigida

- **Módulo:** ventas.
- **Regla:** anular una venta cobrada implica devolver o explicar el dinero.
- **Dónde hoy:** la base permite COBRADO→ANULADO (`0028:650-653`); el servidor «NO escribe en caja: el cobro no se anula y lo cobrado queda como diferencia a explicar en el cierre del día» (`anular-ticket.ts:54-55`); la devolución con medio es otro caso de uso (DM-2, hoja de devolver en `tickets-del-dia`). El cierre informa `anulaciones`.
- **Riesgo:** un cajero anula el ticket y se queda con el efectivo; el sistema solo lo muestra como diferencia. Es el patrón clásico de fraude de caja.
- **Severidad:** media-alta (dinero), mitigada por permiso `tickets.corregir` y el control informativo.
- **Arreglo:** decisión de negocio/aplicación del dueño: (a) exigir en la misma operación elegir «devolver ahora» o «dejar pendiente con motivo», o (b) elevar el control del cierre `anulaciones` de ticket cobrado a «pide reconocimiento» (hoy informa).
- **Detección:** C-9.
- **Estado:** VERIFICADO leyendo; la severidad del control del cierre la saqué de `aporte-al-cierre.ts` (cabecera: «anulaciones … informan»).

---

### VFCP-10 — Aislamiento por sucursal solo en el servidor (RLS mira solo la empresa)

- **Módulo:** ventas, fiscal (todos los de `empresa_id` + `sucursal_id`).
- **Evidencia:** políticas de ventas: `0028:1099` y siguientes usan solo `empresa_id = app_empresa_id()`; alcance: `exigirAlcance` (`comun.ts:73`), `ErrorDeAlcance` en `entradas-de-emision.ts:70`.
- **Riesgo:** un bug en un caso de uso que olvide `exigirAlcance` deja leer/escribir otra sucursal de la misma empresa (gerente de sucursal A viendo B). No cruza empresas. CLAUDE.md pide «sin sucursal elegida nunca se asume todas».
- **Severidad:** media.
- **Arreglo:** o RLS con `app_sucursales_permitidas()` (requiere contexto firmado con alcance), o regla de arquitectura que exija `exigirAlcance` en todo caso de uso con `sucursalId`.
- **Detección:** test de arquitectura sobre `casos-de-uso/*.ts`: todo archivo que lee `sucursalId` de la entrada debe llamar `exigirAlcance`. (Hoy verificado a mano en anular-ticket.ts, vender-a-cuenta.ts, emitir-comprobante-de-ticket.ts; no revisé los 20.)
- **Estado:** VERIFICADO la política; **SOSPECHA** de que todos los casos de uso lo llamen.

---

### VFCP-11 — Jornada cerrada: solo servidor (diseño J6), con dos excepciones deliberadas

- **Evidencia:** `0026:31` («la base NO sabe nada de los módulos que aportan controles»); servidor: `comun.ts:103-110`. Casos que NO miran la jornada: `anular-linea.ts:30-31`, `anular-cuenta.ts:19` (documentado: «es la salida de `cuentas_abiertas`»); `anular-ticket` mira la jornada «de hoy por reloj», no la del ticket (`anular-ticket.ts:49-52`).
- **Riesgo:** un caso de uso nuevo que olvide `exigirJornadaAbierta` escribe en un día ya cerrado y congelado. Para anular un ticket de un día cerrado: se registra la jornada en que se hace, bien; pero la facturación posterior (`emitir-comprobante-de-ticket`) tampoco la mira (por diseño: «pendientes de facturar»).
- **Severidad:** media-baja.
- **Arreglo:** regla de arquitectura «todo caso de uso de ventas que inserta en `cuenta_consumo`/`linea_cuenta`/`ticket` llama a `exigirJornadaAbierta`, o figura exento con motivo».
- **Estado:** VERIFICADO.

---

### VFCP-12 — Enumerados que dominio/base permiten y nada escribe o ninguna pantalla ofrece

- **Módulos:** ventas, fiscal, clientes.
- **Lista:**
  1. `ticket_ejemplar.tipo = 'CORRECCION'` y `ticket_correccion.tipo = 'CORRECCION'` (`0028:258,341`): no existe caso de uso `corregir*` (los únicos ejemplares nuevos son ANULACION: `anular-ticket.ts`; `grep "\"CORRECCION\"" src/modulos/ventas` solo da tipos de lectura).
  2. Orígenes de comprobante `PROPINA_DE_TICKET`, `CORRECCION_DE_TICKET`, `SUSCRIPCION` (`0029:51-53`, `comprobante-emitido.ts:63-69`): ninguno se emite; solo `MANUAL`, `EJEMPLAR_DE_TICKET`, `REEMISION_DE_TICKET`.
  3. `tipo_de_vinculo = 'AGENTE_DE'` (`0034:70`): la composición solo crea `CONTACTO` (`directorio-web.ts:326`); `grep AGENTE_DE` solo da dominio/tests. Su razón de ser («persona que consume por cuenta de una empresa y cuya cuenta paga la empresa») no tiene consumidor.
     3b. `parte.documento_tipo = 'ID_EXTRANJERO'` y empresa con ID_EXTRANJERO (`0034:84,134-135`): la pantalla no lo ofrece (`modelo-de-formulario-de-parte.ts:34-35`, «no tiene texto aprobado»); además `receptor-sugerido.ts` lo descarta como receptor. Un cliente extranjero sin CUIT no puede cargarse con su identificación.
  4. `cobranza_de_ticket.destino` y `cuenta_consumo.momento_de_stock` tienen un solo valor permitido (`0028:111,307`): reservados.
- **Riesgo:** bajo: son capacidades reservadas. El riesgo real es el registro que las da por hechas (ver VFCP-4) y código muerto que cuesta mantener.
- **Severidad:** baja.
- **Detección:** test que recorra cada lista cerrada de `TIPOS_*`/`ORIGENES_*` y exija un escritor (grep) o una exención con vencimiento.
- **Estado:** VERIFICADO (grep).

---

### VFCP-13 — Anonimizar una parte: sin pantalla, y la protección contra deuda es solo del servidor

- **Módulo:** clientes.
- **Regla:** derecho de supresión; no se anonimiza con saldo ≠ 0.
- **Dónde hoy:** B garantiza el estado final (sin datos personales, sin roles/vínculos/cargo activos: `0034:148-152,248-253`, `0105:18-31`). El impedimento «saldo» lo da una interfaz `ImpedimentosDeAnonimizacion` que la composición arma (`puertos-de-anonimizacion.ts:16`; hoy solo el libro de saldos). `CopiasDePartes` «hoy ninguno» (`:25`). `funciones.json:503` la declara `SOLO_SERVIDOR`.
- **Riesgo:** (a) el derecho de supresión no tiene camino de entrada: ningún gerente puede ejercerlo desde la app; (b) si el puerto se cablea mal, se anonimiza una parte con cuenta corriente habilitada, tickets a cuenta abiertos o NC pendientes; la base no lo ve (FK desde `ticket.cargado_a_parte_id` no lo impide: no cambia el id).
- **Severidad:** media (legal y de datos).
- **Arreglo:** decidir pantalla o exención con vencimiento; que el puerto de impedimentos incluya también `cuenta_del_cliente` HABILITADA con saldo y tickets EMITIDO cargados a la parte.
- **Detección:** C-11.
- **Estado:** VERIFICADO leyendo; no verifiqué qué impedimentos cablea hoy la composición real (grep sin resultado concluyente; ver D.4).

---

### VFCP-14 — Límite del documento del receptor: la base es más laxa que el dominio

- **Evidencia:** base: `receptor_documento_numero ~ '^[0-9]{1,11}$'` (`0009:221`, `0024:44`) y pasaporte `^[A-Z0-9]{6,9}$` con una cifra 1-9 (`0024:46-47`); dominio: DNI `^[1-9][0-9]{5,8}$` (`documento.ts:49-52`), pasaporte solo-dígitos «1 a 11 por compatibilidad» (comentario de `0024`, decidido).
- **Riesgo:** nulo hoy (el dominio filtra primero y es una decisión escrita). Es el caso «límite duplicado en dos capas que no coinciden» pedido en el brief.
- **Severidad:** baja.
- **Detección:** C-6b.
- **Estado:** VERIFICADO.

---

### VFCP-15 — El comprobante puede apuntar a datos fiscales confirmados pero no vigentes

- **Evidencia:** `0009:582` (`v_df.estado <> 'CONFIRMADA'` más coincidencia de la foto); `datos_fiscales` guarda versiones con `vigente_desde` (`0006:182-232`); el trigger no pide que sea la última confirmada ni que `vigente_desde <= now()`.
- **Riesgo:** emitir con la razón social o la condición de IVA de una versión anterior si el servidor elige mal; ARCA valida contra su padrón, así que el impacto es de coherencia, no de rechazo.
- **Severidad:** baja.
- **Estado:** VERIFICADO el trigger; **SOSPECHA** sobre el servidor (no leí cómo elige la versión vigente en `datos-fiscales-del-emisor.ts`).

---

### VFCP-16 — Portal: orden de tarjetas no único y zonas que pueden solaparse

- **Evidencia:** `0078:65` (solo `orden >= 0`), `0078:102` (una zona por sucursal), dominio `portal.ts:176`. Nada impide dos tarjetas con el mismo `orden` ni zonas superpuestas.
- **Riesgo:** cosmético (orden indefinido en la vidriera, áreas de clic tapadas). No mueve dinero ni cruza empresas.
- **Severidad:** baja.
- **Estado:** VERIFICADO.

---

### VFCP-17 — Tributos (percepciones/impuestos) no existen en la factura emitida

- **Evidencia:** `importes-para-arca.ts:16,30,45,60` («Sin tributos en la primera entrega, `ImpTrib` es cero»); `comprobante` no tiene columnas de tributos (`0009:175-186`).
- **Riesgo:** un emisor que es agente de percepción de IIBB (o debe discriminar otros impuestos) no puede facturar correctamente: es el espejo de PERCEP-1 (allá la carga de compras no clasificaba; acá la emisión no los soporta). El Libro IVA Ventas tampoco tendría la columna de percepciones.
- **Severidad:** media (alcance fiscal; hoy aceptado como primera entrega).
- **Estado:** VERIFICADO.

---

### VFCP-18 — Consumidor final: sin umbral de identificación

- **Evidencia:** `receptor.ts:43-48` (SIN_IDENTIFICAR permitido siempre); ninguna constante de monto en `src/modulos/fiscal`.
- **Riesgo:** ARCA exige identificar al consumidor final sobre un monto; el servidor no lo previene, lo rechaza ARCA después (RECHAZADO tras reservar número).
- **Severidad:** baja. **Estado:** SOSPECHA (no verifiqué el valor vigente de la norma ni si WSFE lo rechaza o lo observa; ver D.1).

---

### VFCP-19 — Acoples entre módulos que viven solo en la transacción del servidor

- **Ventas↔cuenta corriente:** `ticket.cargado_a_parte_id` solo tiene FK a `parte` (`0107`); que haya cargo en el libro y que la parte sea cliente con cuenta habilitada lo hace `cerrarCuentaEnTx`/`venderACuenta` (`vender-a-cuenta.ts:121-135`, `anular-ticket.ts:171-187`).
- **Ventas↔stock:** una salida por ejemplar original (UNIQUE en stock, `0030:246-247`), pero que exista cuando el ticket tiene líneas con `controla_stock` lo hace el servidor (`anular-ticket.ts:186-196`). Con el puerto de stock sin cablear, «ninguna línea controla stock» (`comun.ts:123`): si se despliega sin cablear, se vende sin descontar y nada lo marca.
- **Severidad:** media. **Detección:** C-10, C-12 (consultas de control periódicas); regla de composición que falle el arranque si falta un puerto obligatorio (ya es fail-closed para `cuentaCorriente`; no para `stock`).
- **Estado:** VERIFICADO leyendo las referencias; **SOSPECHA** de que la composición de producción cablee stock siempre.

---

### Lo que revisé y está BIEN (para no repetir trabajo)

- No hay `NOT VALID` ni `VALIDATE` pendientes en mis tablas (`grep -n "NOT VALID" migraciones/*.sql` solo da 0134).
- Dinero: sin `number` para importes en ventas/fiscal/clientes/portal (los `Number(...)` son contadores y números de ticket/serie).
- Nada se borra: `sin_borrado`/`solo_insercion` en toda tabla transaccional de ventas, fiscal y portal (`0028:978-1000`, `0078:166-177`).
- `comprobante` es inmutable salvo estado (`0009:621-630`); renglones y desglose solo-inserción y solo al nacer (`0009:812-830`).
- Idempotencia de emisión y de cobro: UNIQUE por `(empresa_id, clave)` y huella (`0028:313,353`; `0009:283`; `0029:84`).
- Anular cuenta/línea con motivo y sin borrar (CHECK `linea_anulada_ck`, `cuenta_resuelta_ck`).
- Parte: unicidad por documento, anonimización sin residuos, rol/vínculo por catálogo (`0034`).
- Portal: lectura pública acotada por columna y por política; sin recorrer códigos (`0078:250-288`).

---

## B5. Identidad, empresas, planes, plataforma

## (B) HALLAZGOS

### H1. Un administrador de plataforma puede terminar con membresía en una empresa de un cliente

- Módulo: identidad / plataforma.
- Regla: F5/P6: "un administrador de plataforma no puede tener ninguna membresía". P5: SOPORTE no puede acceder a datos de una empresa en marcha.
- Dónde se hace cumplir hoy: la base solo lo chequea al dar de alta o reactivar al admin (`admin_plataforma_membresias`, BEFORE INSERT OR UPDATE OF email, activo). El comentario de la migración dice que "el inverso (membresía o invitación nueva para el email de un administrador) lo chequea el código de los casos de uso". El código lo chequea solo en el alta del gerente y su reenvío. `invitarUsuario` (tipo USUARIO) no lo hace, y el rol de aplicación no puede leer `admin_plataforma` (0004:271 solo concede SELECT a `pedernal_plataforma`).
- Evidencia: migraciones/0004_plataforma.sql:44-48 (la promesa), :170-176 (advertencia), :189-210 (trigger, un solo sentido); src/plataforma/casos-de-uso/alta-nucleo.ts:165, src/plataforma/casos-de-uso/invitacion-del-alta.ts:142 (únicos usos de `esEmailDeAdminActivo`); src/modulos/identidad/casos-de-uso/invitar-usuario.ts (sin referencia a admins); src/modulos/identidad/dominio/invitacion.ts:304 (solo en la rama de alta).
- Riesgo: cualquier gerente o administrador de un cliente puede invitar, por error o a propósito, el email de un empleado de Pedernal; al aceptar queda con rol en esa empresa (y la misma persona entra a la consola). Mezcla de poderes de plataforma y de cliente, y el empleado accede a datos de una empresa en marcha, justo lo que P5 quiso evitar. La invariante además se rompe en silencio: nada la ve después.
- Severidad: alta (permisos y separación plataforma/cliente; no mueve dinero directamente).
- Arreglo propuesto: función SQL SECURITY DEFINER mínima `email_es_de_admin_activo(text)` concedida a `pedernal_app` y llamada desde `invitarUsuario`/`reenviar` y desde `aceptarInvitacion` (defensa en la aceptación), o trigger BEFORE INSERT en `membresia` que lo verifique con esa función (sin exponer `admin_plataforma`).
- Detección mecánica: consulta C-12 (abajo) debe devolver 0 filas; prueba de integración con invitación USUARIO a un email de admin activo.
- Estado: VERIFICADO leyendo (ausencia del chequeo). La consecuencia completa (qué ve ese usuario en la consola) es SOSPECHA.

### H2. Un rol propio con acciones de usuarios o de sucursales opera fuera de su alcance y puede escalar a ADMINISTRADOR

- Módulo: identidad y empresas.
- Regla: "el operador solo trabaja en sus sucursales" (alcance, integridad decidida por el servidor) y mínimo privilegio con roles propios (los roles propios son datos de cada empresa; solo hay pisos para 25 acciones).
- Dónde se hace cumplir hoy: el alcance lo resuelve `sucursalesDelActor`: GERENTE y ADMINISTRADOR = TODAS, cualquier otro rol (incluye PROPIO) = asignadas. Pero ningún caso de uso de identidad ni de empresas consulta ese alcance. La base tampoco (sin sucursal en el contexto ni en ninguna RLS).
  - `editarSucursal` (`sucursales.editar`): nombre, hora de corte y contacto de CUALQUIER sucursal de la empresa.
  - `listarSucursales`/`fichaDeSucursal` (`sucursales.ver`): todas las sucursales.
  - `asignarSucursales` (`usuarios.asignar_sucursales`): asigna cualquier sucursal a cualquiera, incluso a sí mismo.
  - `invitarUsuario` (`usuarios.invitar`): invita con rol ADMINISTRADOR (alcance TODAS, plantilla con costos, anulaciones de otros, etc.) y con cualquier sucursal. Solo GERENTE es "no invitable".
    Ninguna de estas acciones tiene piso `SOLO_GERENTE` (lista de pisos: 0094:`piso_de_plataforma`). Un gerente puede armar un rol propio "Encargado de personal" con `usuarios.invitar` y esa persona se invita un ADMINISTRADOR.
- Evidencia: src/adaptadores/postgres/autorizacion.ts:296 (alcance), src/modulos/empresas/casos-de-uso/editar-sucursal.ts:110-117 (solo guard y `opera`, ni una referencia a alcance), src/modulos/identidad/casos-de-uso/asignar-sucursales.ts (sin alcance), src/modulos/identidad/dominio/invitacion.ts:48-49 (solo excluye GERENTE), src/capacidades/permisos/permisos-de-administracion.ts:5-19 (acciones y roles por defecto), grep `sucursalesDelActor|exigirSucursal|alcance` en src/modulos/identidad y src/modulos/empresas: ninguno salvo `sucursales-elegibles.ts` y `personas-para-mostrar.ts` (comentario).
- Riesgo: una persona limitada a la sucursal A cambia el nombre o la hora de corte de la B (la hora de corte rige la fecha de negocio de caja/ventas/stock de las sesiones futuras: sesgo de cierres), o se da a sí misma más sucursales, o se crea un ADMINISTRADOR con acceso total. Hoy el gerente puede evitarlo no delegando esas acciones, pero la UI de roles las ofrece sin aviso (la lista sale de `accionesParaElegir`).
- Severidad: alta (permisos y aislamiento por sucursal). Matiz: requiere que el gerente delegue esas acciones en un rol propio; con los 3 roles base no hay brecha.
- Arreglo propuesto: (a) piso `SOLO_GERENTE` o un nuevo tipo de piso para `usuarios.invitar`, `usuarios.asignar_sucursales`, `sucursales.editar`; o (b) que `invitarUsuario` rechace roles de más permisos que los del invitador y que `asignarSucursales`/`editarSucursal` apliquen `exigirSucursal` cuando el actor no es GERENTE/ADMINISTRADOR.
- Detección mecánica: prueba de arquitectura que cruce acciones del catálogo que reciben `sucursalId` (o `sucursales` en la entrada) con llamadas a `exigirSucursal` o con pisos; y prueba de integración con un rol propio de alcance {A} que edita la sucursal B.
- Estado: VERIFICADO leyendo (falta de alcance y de piso). Que un gerente real lo configure así es SOSPECHA de uso.

### H3. La gerencia de una empresa no tiene camino de reemplazo (traspaso sin entrada)

- Módulo: identidad (traspaso_gerencia), plataforma.
- Capacidad: dominio y base soportan el traspaso por gerente (origen GERENTE) y por plataforma (origen PLATAFORMA, con `saliente_persona_id` que se completa al aceptar), con estados PROPUESTO/ACEPTADO/RECHAZADO/CANCELADO.
- Dónde se hace cumplir hoy: los casos de uso existen (`proponerTraspaso`, `aceptarTraspaso`, `rechazarTraspaso`, `cancelarTraspaso`, `traspasoEnCurso`) pero los 5 figuran SOLO_SERVIDOR "legada": ninguna pantalla ni script. El origen PLATAFORMA no tiene caso de uso en `src/plataforma/` (grep `traspaso` en src/plataforma: sin resultados). Mientras tanto el gerente "no se apaga, se traspasa" (trigger) y 8 grupos de acciones son solo-gerente (roles, sucursales desactivar/reactivar, certificados ARCA, puntos de venta, datos fiscales, partes.anonimizar...).
- Evidencia: arquitectura/pantallas/funciones.json:1394 (aceptarTraspaso), :1456 (proponerTraspaso); src/modulos/identidad/dominio/traspaso.ts:19 (`OrigenDeTraspaso` incluye PLATAFORMA); migraciones/0005_administracion.sql:180-232 (tabla y CHECKs); migraciones/0094:`piso_de_plataforma` (acciones solo-gerente).
- Riesgo: si el gerente se va, pierde el acceso o cambia el dueño del negocio, nadie puede pasar la gerencia: la empresa queda sin quien pueda tocar datos fiscales, certificados, puntos de venta, roles y sucursales. La única salida hoy es intervenir la base por un workflow del dueño (las sesiones no escriben en producción). Pasa justamente con el cliente dedicado que ya está en producción.
- Severidad: alta (continuidad operativa y fiscal; no falsea comprobantes pero puede frenar su emisión si vence algo que solo el gerente gestiona).
- Arreglo propuesto: pantalla de "Traspasar gerencia" (web) y un caso de plataforma que proponga el traspaso con origen PLATAFORMA (el CHECK y el trigger ya lo contemplan); o declarar y construir un workflow del dueño para eso.
- Detección mecánica: ya existe la regla (registro de funciones) pero cuenta como deuda con vencimiento 2027-02-26; conviene subirla de prioridad (vence >2 meses).
- Estado: VERIFICADO leyendo.

### H4. Una persona apagada con ROL PROPIO no se puede reactivar

- Módulo: identidad.
- Regla: reactivar = invitación nueva con el mismo rol; la base no deja reactivar con otro rol (0097 y `invitacion_empresa_rol_ck` excluye PROPIO).
- Dónde se hace cumplir hoy: `reactivarUsuario` devuelve `ROL_NO_INVITABLE` si el rol es PROPIO, con el comentario "el gerente la pasa antes a un rol base". Pero asignar un rol base a una membresía apagada no es posible: la política `membresia_app_asignar_rol` exige `activo` y el UPDATE del repositorio no filtra por `activo`, de modo que la fila queda fuera de la política (0 filas) y el caso devuelve `MEMBRESIA_NO_ENCONTRADA`; `decidirAsignacionDeRol` tampoco mira `activo`.
- Evidencia: src/composicion/usuarios-desactivar-y-reactivar-web.ts:55-57; migraciones/0097_roles_propios_de_la_empresa.sql:140-143 (política con `activo`) y :63+ (trigger: solo cambia rol si `NEW.activo = OLD.activo` y gerente activo); src/modulos/identidad/persistencia/repositorio-de-personas-y-membresias.ts:299-308 (`asignarRol` sin `activo`); src/modulos/identidad/dominio/asignacion-de-rol.ts:19-38 (sin chequeo de `activo`). Además `rol_de_empresa_validar_archivado` solo mira personas ACTIVAS (0097:148-165), así que se puede archivar un rol que sigue apuntado por apagadas.
- Riesgo: un empleado con rol propio que se desactiva no puede volver a la empresa con el mismo email; el gerente ve el error genérico (por diseño "interfaz sobria") y no entiende por qué. Rodeo real: ninguno sin SQL.
- Severidad: media.
- Arreglo propuesto: permitir `asignarRol` sobre membresías apagadas (política y trigger) o permitir invitar con PROPIO (columna en `invitacion_empresa` + CHECK + política).
- Detección mecánica: prueba de integración: desactivar persona con rol propio y reactivar; o consulta C-9.
- Estado: SOSPECHA fuerte (cadena de 4 archivos leída; no ejecutada, y puede haber una prueba que cubra un camino que no vi).

### H5. Suspensión y baja de empresas, tenants y personas existen en dominio y base, pero no tienen entrada utilizable

- Módulo: empresas / tenants / plataforma.
- Capacidad: `empresa.estado` admite SUSPENDED y DELETING; `tenant.estado` admite SUSPENDED con motivo; `persona.activo_global` apaga a una persona en todos los tenants; `empresa_operable` y los guards ya las respetan.
- Dónde se hace cumplir hoy: los casos de uso existen, pero `suspenderEmpresa`, `reactivarEmpresa`, `suspenderTenant`, `reactivarTenant` y `reactivarPersona` son SOLO_SERVIDOR legada sin pantalla ni script; `suspenderPersona` figura CON_PANTALLA pero ver H6. Ningún caso de uso produce el estado DELETING ni CANCELLED desde ACTIVE (CANCELLED solo desde PROVISIONING, por `cancelarAlta`).
- Evidencia: arquitectura/pantallas/funciones.json:1672 (reactivarPersona), :1706 (suspenderEmpresa), :1717 (suspenderTenant), :1713 (suspenderPersona); src/modulos/empresas/dominio/empresa.ts:38-39; src/contexto/estados.ts; `grep -rn "DELETING" src` solo lecturas y mapeos.
- Riesgo de negocio: no hay palanca para cortar a un cliente que no paga o se da de baja (se enteran por SQL del dueño). Si se suspendiera una persona por error, no hay forma de reactivarla desde la consola (asimetría suspender/reactivar).
- Severidad: media (operación comercial); sube a alta si algún proceso manual ya depende de esto.
- Arreglo propuesto: decidir con el dueño si la consola necesita estas pantallas o un workflow como los 5 existentes de `cliente-hdn`.
- Detección mecánica: ya la cubre el registro de funciones (deuda con vencimiento 2027-02-26).
- Estado: VERIFICADO leyendo.

### H6. El registro de funciones marca CON_PANTALLA a funciones de plataforma que ninguna página de apps/plataforma invoca

- Módulo: plataforma / apps/plataforma.
- Regla (CLAUDE.md "Registro de funciones", regla b): `CON_PANTALLA` apunta a una página que exista; "No ve: que la ruta declarada de verdad llame a la función".
- Dónde se hace cumplir hoy: solo existencia de la ruta. Contado en apps/: `ajustarPerilla`, `suspenderPersona`, `cancelarAlta`, `revocarInvitacionDelAlta`, `reenviarInvitacionDelAlta`, `cancelarAltasVencidas`, `registrarReferenciaDeError`, `explicarPorQue`, `buscarReferencia`: 0 referencias (grep en `apps/`); varias se usan solo desde `src/composicion/plataforma.ts` y `scripts/` (por los workflows). Todas con ruta `plataforma:/`, la portada.
- Evidencia: arquitectura/pantallas/funciones.json:1509 (ajustarPerilla), :1529 (cancelarAlta), :1713 (suspenderPersona); `grep -rln "<nombre>" apps --include=*.ts --include=*.tsx` = 0 para cada una; llamadas de `apps/plataforma/servidor/*.ts` son solo 20 casos (activarDominio ... verificarDominio).
- Riesgo: el registro da una falsa sensación de cobertura (la plataforma "puede" suspender personas o ajustar perillas desde la consola, y no puede). Una función "con pantalla" nunca pasa por la regla de recorrido de pantalla.
- Severidad: media (calidad del control; el efecto de negocio es el de H5 y el de las perillas por workflow).
- Arreglo propuesto: que el chequeo cruce además que `apps/<app>` importe o referencie la función (o el helper que la envuelve); marcar las 9 como `SOLO_SERVIDOR` con motivo "por workflow" mientras tanto.
- Detección mecánica: ampliar `test/arquitectura/funciones-con-pantalla.test.ts` con "la página de la ruta o algo alcanzable desde ella nombra la función", violación inyectada.
- Estado: VERIFICADO leyendo (conteo por grep).

### H7. Un módulo desconocido en un plan o en `modulo_de_empresa` hace fallar la carga de permisos de todo el tenant

- Módulo: planes / contexto de autorización.
- Regla: lo que el catálogo de código no conoce no otorga nada.
- Dónde se hace cumplir hoy: la base solo valida la FORMA de la clave de módulo; el servidor, al cargar el actor, lanza `RangeError` si un módulo activado o del plan no está en `CATALOGO_DE_MODULOS`. Es "fail closed", pero para TODAS las empresas que usen ese plan y para toda petición (no solo la del módulo roto). A diferencia de las perillas (una perilla que el catálogo ya no conoce se ignora, derechos-de-uso.ts:21) y de las acciones (se filtran, autorizacion.ts:72).
- Evidencia: src/adaptadores/postgres/lecturas-de-permisos.ts:21-31; src/adaptadores/postgres/autorizacion.ts:256-257 (llamadas a `validarNombresDeModulo`); migraciones/0007_marcas_y_planes.sql:327-340 y :435,555 (solo regex).
- Riesgo: retirar o renombrar un módulo del catálogo en un despliegue sin migrar antes los planes publicados (son inmutables) deja a todos los clientes de ese plan sin acceso. Una versión de plan publicada no se puede corregir; hay que publicar otra y migrar los tenants.
- Severidad: media (disponibilidad de todo un plan; no filtra datos).
- Arreglo propuesto: que un módulo desconocido se ignore como las perillas (o se vea en solo lectura) y se avise por log/consola; o una prueba de arquitectura que falle si un módulo aparece en un plan sembrado y no en el catálogo.
- Detección mecánica: consulta C-10 sobre `version_de_plan.modulos` y `modulo_de_empresa.modulo` contra la lista de módulos del código (hay que pasarla como parámetro).
- Estado: SOSPECHA (el escenario depende de un retiro futuro de módulos; la lectura que lanza es VERIFICADA).

### H8. Brecha menor: la aceptación de invitación no revalida que la sucursal siga activa

- Módulo: identidad.
- La política de alta por la aceptación (`asignacion_sucursal_invitado_alta` y `_reactivar`) exige que la sucursal esté en `invitacion_sucursal` pero no que siga activa (a diferencia de las de 0005, que sí lo piden). El caso de uso podría compensarlo; no lo verifiqué.
- Evidencia: migraciones/0002_identidad.sql:491-500; migraciones/0005_administracion.sql:550-576.
- Riesgo: asignación activa a una sucursal cerrada entre la invitación y la aceptación. Efecto práctico nulo (alcance = asignación activa Y sucursal activa, autorizacion.ts) pero la fila queda inconsistente con "asignar solo a activas".
- Severidad: baja. Estado: SOSPECHA.

### Notas sin severidad (verificado que está bien o es decisión de diseño)

- N1. `persona` solo tiene email (sin nombre): decidido por el dueño (src/modulos/identidad/consultas/personas-para-mostrar.ts:15-20). Los informes muestran correo.
- N2. Pisos: las 25 acciones `["GERENTE"]` del código coinciden con los 25 `SOLO_GERENTE` de 0094/0097 (diferencia vacía en ambos sentidos, calculada con grep sobre `src/capacidades/permisos/permisos-de-*.ts` y las migraciones). No cubre listas multilínea (no encontré ninguna).
- N3. Restricciones que el código nombra y migración no crea: ninguna (45 nombres cruzados contra migraciones/, el único "faltante" `dominio_pkey` es el nombre automático de la PK).
- N4. NOT VALID: solo `movimiento_de_dinero_rubro_obligatorio_ck` (0134), fuera de mi grupo y ya conocida.
- N5. `membresia_tenant` (rol PROPIETARIO, acceso de grupo) y el contexto de GRUPO no tienen escritor ni puerta: `grep insertInto("membresia_tenant")` vacío; `grupo.listarEmpresasDelGrupo` SOLO_SERVIDOR legada. Capacidad sin camino de entrada, declarada, severidad baja.
- N6. No existe una perilla de tope de sucursales por empresa (`CATALOGO_DE_PERILLAS`, src/capacidades/planes/perillas.ts:51-190): `crearSucursal` no tiene límite comercial. Pregunta para el dueño si debe haberlo (no lo afirmo como hallazgo).
- N7. `plantilla_de_rol`/`version_de_plantilla`/`piso_de_plataforma` no tienen pantalla ni caso de uso de plataforma: las gestiona el sincronizador (código manda). Coherente con "código es la fuente".
- N8. Aceptar invitación compara el email autenticado en el servidor; la base solo compara el email de la persona con el de la invitación (el usuario autenticado no es legible por el rol app en `autenticacion.user`). Por diseño.

---

## B6. Base (transversal)

## (1) Inventario de restricciones NOT VALID y VALIDATE

Resultado: hay UNA sola restricción NOT VALID en las 113 migraciones, y ninguna migración hace VALIDATE.

| Restricción                                                                                                                                 | Tabla                  | Archivo:línea                                                                                       | Se valida después                                                     |
| ------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- | --------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `movimiento_de_dinero_rubro_obligatorio_ck` (CHECK: `categoria IS NULL OR categoria NOT IN ('GASTO_MENOR','OTRO') OR rubro_id IS NOT NULL`) | `movimiento_de_dinero` | migraciones/0134_salida_de_dinero_con_rubro_y_sucursal.sql:48-50 (comentario de diseño en :8 y :46) | No. `grep -i 'validate constraint' migraciones/*.sql` da 0 resultados |

Grep completo (`grep -niE 'not valid|validate constraint' migraciones/*.sql`): 3 líneas, las tres de 0134 (:8, :46, :50). El brief decía "NOT VALID sin VALIDATE (rubro_obligatorio_ck de 0134 y otras)": en las migraciones NO hay "otras". Lo confirmé también en la base aplicada (consulta abajo): una sola fila.

Consulta para detectarlas mecánicamente (la base de datos real, cualquier ambiente):

```sql
select conrelid::regclass as tabla, conname, contype, pg_get_constraintdef(oid) as definicion
from pg_constraint
where not convalidated;           -- cubre CHECK y FK (contype c / f); los UNIQUE/PK nunca son NOT VALID
```

Resultado en el esquema aplicado: `movimiento_de_dinero | movimiento_de_dinero_rubro_obligatorio_ck | c`.

CHECKs agregados con otro patrón (pedido del brief): busqué `DROP CONSTRAINT` + `ADD CONSTRAINT` (los 26 que hay, p. ej. 0053 `costo_de_articulo_costo_ck`, 0103 `pago_medio_ck`, 0111 `cp_asociado_ck`, 0114 `movimiento_de_dinero_devolucion_ck`, 0129 `cp_nivel_ck`). Todos se re-agregan SIN `NOT VALID`, o sea Postgres revalida toda la tabla al aplicarlos; no hay debilitamientos silenciosos por ese camino. `convalidated` en la base aplicada: el resto es `true`.

Estado de la NOT VALID: es una decisión explícita y documentada (comentario de 0134: "NO se hace VALIDATE ... no se hace nunca sin una decisión del dueño") y tiene prueba que fija `convalidated:false` (test/integracion/caja-salida-con-rubro-migracion.test.ts:155 y :179). Pero NO figura en `arquitectura/deuda/registro.json` ni en `arquitectura/deuda/relajaciones-de-pruebas.json` (`grep -rn "rubro_obligatorio\|NOT VALID" arquitectura/` = 0). Es una excepción sin vencimiento ni contador, justo lo que el CLAUDE.md pide evitar con las deudas ("deuda con vencimiento"). Ver H-BASE-01.

Efecto real de una NOT VALID: rige para INSERT y UPDATE de filas nuevas; no mira las viejas. Como `movimiento_de_dinero` es solo inserción (trigger `movimiento_de_dinero_solo_insercion`), el UPDATE no aplica. Las filas viejas con GASTO_MENOR/OTRO sin rubro siguen ahí y los informes por rubro las tienen que tratar como "sin rubro" (consulta I9 en la sección C).

---

## (2) Barridos sobre la base (VERIFICADO en la base aplicada salvo aclaración)

Esquema aplicado: 202 tablas en `public`.

| Chequeo                                                                                                | Resultado                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tablas sin RLS                                                                                         | solo `migracion` (la tabla de control del ejecutor; el rol app solo tiene `SELECT(nombre)`, migraciones/0013:52-53)                                                                                                                                                                                                                                                                                                                                |
| Tablas con RLS pero sin FORCE                                                                          | solo `contexto_clave` (migraciones/0001_base.sql:144-150: `ENABLE` sin `FORCE`; tabla de claves internas, la lee solo la función `contexto_firmado` que es SECURITY DEFINER del dueño). Es deliberado y sin riesgo de aislamiento, pero rompe la regla "todas FORCE"                                                                                                                                                                               |
| Tablas con `empresa_id` sin FK a `empresa`                                                             | 0                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Tablas con `empresa_id` sin ninguna policy                                                             | 0                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Policies del rol `pedernal_app` sobre tablas con `empresa_id` cuya expresión no usa `app_empresa_id()` | solo las de flujo de invitación (`asignacion_sucursal_invitado_*`, `auditoria_empresa_invitado_alta`, `invitacion_empresa_invitado_leer`, `invitacion_sucursal_invitado_leer`, `membresia_*`), todas atadas al token de invitación vía `invitacion_aceptada_en(...)`. Sin `USING (true)` para el rol app salvo tablas de catálogo (`clase_de_asiento`, `motivo_de_diferencia`, `motivo_de_movimiento`: globales por diseño)                        |
| `empresa_id` nullable                                                                                  | 4 tablas: `trabajo`, `referencia_de_error`, `auditoria_acceso_grupo`, `ajuste_de_perilla` (los 4 con FK a `empresa`; son registros de plataforma/grupo, no datos de negocio). `trabajo` evita duplicados con `UNIQUE NULLS NOT DISTINCT (empresa_id, clave_idempotencia)`                                                                                                                                                                          |
| FK que cruzan empresa (hijo y padre con `empresa_id`, FK sin `empresa_id` en la clave)                 | 0. Todas las FK entre tablas de empresa son compuestas con `empresa_id`: un id de otra empresa no entra                                                                                                                                                                                                                                                                                                                                            |
| Tablas SIN columna `empresa_id`                                                                        | 34 de 202 (168 la tienen) (tenant/plataforma/catálogos globales: `tenant`, `persona`, `plan`, `marca`, `dominio`, `invitacion`, etc.), todas con RLS                                                                                                                                                                                                                                                                                               |
| Columnas `numeric` sin escala / `float` / `real` / `double`                                            | 0. Distribución de escala en `numeric`: 1→1, 2→74, 4→63, 6→19                                                                                                                                                                                                                                                                                                                                                                                      |
| Columnas de dinero con tipo no `numeric`                                                               | ninguna (los `integer` son contadores)                                                                                                                                                                                                                                                                                                                                                                                                             |
| Todas las tablas con `moneda`                                                                          | `CHECK (moneda = 'ARS')` en las 25 que la llevan; las tablas hijas (líneas, tributos, alícuotas, medios de pago) no tienen moneda y la heredan de la cabecera: no se puede mezclar moneda por línea                                                                                                                                                                                                                                                |
| Columnas `numeric` sin ningún CHECK que las mencione                                                   | 16 (lista abajo): ninguna es un importe de hecho; son diferencias firmadas legítimas (`arqueo_caja.diferencia/esperado`, `conciliacion_*.diferencia/registrado/correcciones`, `saldo_de_parte.saldo`, `saldo_de_parte_por_centro_de_costo.saldo`) y tolerancias de conciliación (`diferencia_de_compra.tolerancia_de_*`, `cantidad_de_diferencia`, `importe_de_diferencia`, `tolerancia_aplicada_de_conciliacion.*`) sin tope ni signo (H-BASE-05) |
| UPDATE/DELETE/TRUNCATE al rol `pedernal_app`                                                           | 0 `DELETE`, 0 `TRUNCATE`, 0 `UPDATE` a nivel tabla. Solo `UPDATE` por columna (`column_privileges`: 89 tablas). El único `DELETE` de toda la base es `limite_de_captacion` para `pedernal_captacion` (contador de rate-limit, migraciones/0008_captacion.sql:470)                                                                                                                                                                                  |
| INSERT solo por columna                                                                                | también por columna: el rol app no tiene `INSERT` a nivel tabla en ninguna                                                                                                                                                                                                                                                                                                                                                                         |
| SECURITY DEFINER                                                                                       | una sola función: `contexto_firmado`, sin `EXECUTE` para PUBLIC                                                                                                                                                                                                                                                                                                                                                                                    |
| Funciones sin `search_path` fijado                                                                     | 0 fuera de las de la extensión pgcrypto (303 funciones propias, todas lo fijan)                                                                                                                                                                                                                                                                                                                                                                    |
| Tablas de hecho y su patrón de corrección                                                              | 77 tablas con `*_solo_insercion` o `*_sin_borrado`; ver (2.2)                                                                                                                                                                                                                                                                                                                                                                                      |

### 2.1 Idempotencia (UNIQUE)

Las tablas de hecho con mutación de datos de negocio tienen `UNIQUE (empresa_id, clave_idempotencia|clave)`: `movimiento_de_stock`, `movimiento_caja`, `movimiento_de_dinero`, `comprobante_de_proveedor`, `pago_de_comprobante`, `pago_a_proveedor`, `asiento_de_saldo`, `imputacion_de_saldo`, `cobranza_de_ticket` (`clave`) y `trabajo`. Las que no tienen columna de clave se protegen con identidad natural única, no con clave de idempotencia: `cobro` (`cobro_origen_uk (empresa_id, origen_tipo, origen_id, origen_orden)`), `ticket` (`ticket_cuenta_uk (empresa_id, cuenta_id)`), `comprobante` fiscal de ventas (`comprobante_identidad_uk (empresa_id, origen_tipo, origen_id, emisor_id, clase) WHERE estado no RECHAZADO/DESCARTADO`, y `comprobante_numero_uk`, `comprobante_en_vuelo_uk`), `arqueo_caja` (`arqueo_caja_uk`), `orden_de_produccion` (`numero`), `lote` (`lote_identidad_uk`), `diferencia_de_compra` (`diferencia_unica_uk`). No encontré una tabla de hecho sin ninguna de las dos formas, salvo las ya señaladas como "solo hijas" (líneas, tributos, alícuotas) que heredan la cabecera.

`anula_a` único (anulación a lo sumo una vez por original): `UNIQUE (empresa_id, anula_a)` existe en `asiento_de_saldo`, `conciliacion`, `movimiento_caja`, `movimiento_de_stock`, `pago_a_proveedor`, `retencion_de_pago`. No lo tienen `comprobante_de_proveedor` ni `pago_de_comprobante` porque anulan por cambio de estado (2.2) y `reemplaza_a_id` tiene `cp_reemplazo_vigente_uk`.

### 2.2 Dos modelos de anulación en el mismo módulo (compras)

`pago_a_proveedor` y `retencion_de_pago` se anulan por registro nuevo (espejo con `anula_a`, `UNIQUE`, `*_solo_insercion`). En cambio `comprobante_de_proveedor`, `pago_de_comprobante`, `recepcion`, `devolucion_a_proveedor` y `orden_de_compra` se anulan con `UPDATE (estado, anulado_por, anulado_en, motivo_de_anulacion)` (grants migraciones/0037_compras.sql:694, :705, :714). Lo contiene el trigger `compras_solo_cambia_estado(...)` (0037:595 y siguientes) que deja cambiar solo esas columnas, y la CHECK `cp_anulacion_ck`/`pago_anulacion_ck` ata estado ↔ quién/cuándo/motivo. Es un patrón válido ("estado de anulación") y deja rastro, pero NO es "anulación por registro nuevo": el hecho original se muta. Para pagos, lo asimétrico es que `pago_de_comprobante` (viejo) y `pago_a_proveedor` (nuevo, 0133) conviven con dos modelos. Es el terreno de la brecha ya conocida de `anularPago` (no la cuento de nuevo).

---

## (3) Enumerados de la base vs. dominio

Método: extraje los 189 CHECKs con `ARRAY[...]` de `pg_constraint` y los comparé con cada `export const X = [...] as const` de `src/` (no tests). Script en /tmp/pgt/en2.py (no está en el repo). 145 CHECKs son `col = ANY(ARRAY[...])` simples; de esos, la gran mayoría (82) tienen un array idéntico en `src/`.

Pares exactos que me interesaban, VERIFICADOS iguales: `tributo_tipo_ck` (7 valores) ↔ `TIPOS_DE_TRIBUTO` (src/modulos/compras/dominio/comprobante.ts:138-146); `importe_por_alicuota_alicuota_ck` y `linea_de_comprobante_alicuota_ck` (0, 2.5, 5, 10.5, 21, 27, EXENTO, NO_GRAVADO) ↔ alícuotas de compra; `movimiento_de_dinero_categoria_ck` (6) ↔ categorías de caja; `retencion_de_pago_tipo_ck`; `cp_tipo_ck` (9 tipos A/B/C) ↔ tipos del dominio; `cp_nivel_ck` (5) ↔ niveles.

Divergencias detectadas (11). Las 11 son subconjunto/superconjunto deliberado o falso par (mi comparador toma el array más parecido), no un desacuerdo real salvo donde digo lo contrario:

| Base                                           | Dominio más parecido                                         | Diferencia                                                            | Veredicto                                                                                                                                     |
| ---------------------------------------------- | ------------------------------------------------------------ | --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `plan.estado`                                  | `ESTADOS_DE_DOMINIO` (marcas)                                | dominio tiene `PENDIENTE_VERIFICACION`, `VERIFICADO`                  | falso par (otro enum)                                                                                                                         |
| `comprobante.receptor_documento_tipo`          | `TIPOS_DE_DOCUMENTO_DE_IDENTIDAD`                            | base agrega `SIN_IDENTIFICAR`                                         | deliberado (consumidor final)                                                                                                                 |
| `datos_fiscales.iibb_condicion`                | `CONDICIONES_DE_IIBB`                                        | base agrega `NO_CONTRIBUYENTE` (0021)                                 | deliberado                                                                                                                                    |
| `linea_cuenta.origen_del_precio`               | `ALCANCES_DE_PRECIO`                                         | base agrega `ABIERTO`                                                 | deliberado (precio abierto)                                                                                                                   |
| `ficha_de_compra_del_proveedor.letra_esperada` | `VARIANTES_DE_PORTAL`                                        | falso par; base: A/B/C                                                | sin hallazgo                                                                                                                                  |
| `diferencia_de_compra.estado`                  | `ESTADOS_DE_CUENTA`                                          | falso par                                                             | sin hallazgo                                                                                                                                  |
| `diferencia_de_compra.resolucion`              | `RESOLUCIONES_MANUALES` (compras/dominio/diferencias.ts:236) | base agrega `DENTRO_DE_TOLERANCIA` (resolución automática, no manual) | deliberado                                                                                                                                    |
| `carta_publica.modelo`                         | `MODELOS_ELEGIBLES_EN_LA_PANTALLA`                           | base agrega `CUADRICULA`                                              | el dominio ofrece un subconjunto en la pantalla; la base admite uno que la pantalla no elige (capacidad sin camino de entrada: ver H-BASE-06) |
| `membresia.rol`                                | `ROLES_DE_EMPRESA`                                           | base agrega `PROPIO` (roles propios, 0097)                            | deliberado                                                                                                                                    |
| `pago_de_comprobante.medio`                    | `TIPOS_DE_MEDIO` (caja/estados.ts:22)                        | base agrega `COMPUESTO` (0103: pago compuesto)                        | deliberado; ver nota                                                                                                                          |
| `comprobante_de_proveedor.nivel`               | `NIVELES_DE_COMPRA`                                          | base agrega `GASTO` (0129)                                            | deliberado                                                                                                                                    |

Nota `pago_medio_ck`: 0103:46 hace `DROP CONSTRAINT pago_medio_ck` y se vuelve a crear con `COMPUESTO`; el desglose real vive en `medio_de_un_pago` (CHECK sin `COMPUESTO`, 0103:35) y `medio_de_pago_a_proveedor`. Que `COMPUESTO` exista en un solo nivel (cabecera) y no en las líneas es consistente.

52 CHECKs no tienen par `as const` en `src/`: los enumerados están como uniones de string (`type X = "A" | "B"`) o inline, que mi comparador no ve. Eso es, en sí, un hallazgo de proceso (H-BASE-07): no hay una única fuente de cada enumerado entre base y dominio; el espejo de la base solo existe donde alguien escribió una prueba. Los 52 son: `instalacion.modo`, `tenant.estado`, `empresa.estado`, `trabajo.estado`, `invitacion.tipo/estado`, `traspaso_gerencia.estado`, `datos_fiscales.estado`, `regla_emisor.estado`, `punto_de_venta.estado`, `serie_comprobante.estado`, `auditoria_acceso_grupo.resultado`, `marca.estado`, `version_de_plan/version_de_marca.estado`, `plan_de_tenant.origen`, `limite_de_captacion.ventana`, `comprobante.clase`, `unidad_de_medida.dimension`, `grupo_de_elecciones.clase`, `control_de_jornada_cerrada.severidad`, `linea_cuenta_opcion.clase`, `ticket_ejemplar.tipo`, `ticket_correccion.tipo`, `costo_de_renglon.estado`, `control_de_lote.modo`, `orden_de_produccion.costo_estado`, `pedido_de_ficha.objeto/estado`, `oferta_de_proveedor/linea_de_recepcion/correccion_de_compra.precio_por_tipo`, `comprobante_de_proveedor.estado/naturaleza`, `conciliacion.acto`, `pago_de_comprobante.estado`, `linea_copiada.modo`, `motivo_de_diferencia.sentido`, `carta_publica.estado`, `recepcion.estado`, `orden_de_compra.cierre_motivo`, `diferencia_de_compra.tipo`, `diferencia_de_compra.origen_del_precio_de_referencia`, `seccion_de_carta.orden_de_renglones`, `devolucion_a_proveedor.estado`, `condiciones_de_cambio_de_plan.sentido`, `clase_de_asiento.signo`, `asiento_de_saldo.naturaleza`, `cuenta_de_imagen_declarada.estado`, `cuenta_del_cliente.estado`, `servicio_de_sucursal.estado`, `pago_a_proveedor.tipo`. Para los de dinero (`comprobante_de_proveedor.estado`, `pago_de_comprobante.estado`, `asiento_de_saldo.naturaleza`, `pago_a_proveedor.tipo`, `cuenta_del_cliente.estado`) leí los tipos de dominio y coinciden (compras/dominio/niveles.ts:78, recepcion-separada.ts:104, exportacion/datos.ts:17,34; cuenta_corriente/dominio/condiciones.ts:20); el resto SOSPECHA de que coinciden.

Columnas de la base que ningún código no-test menciona: solo 16, todas de `solicitud_de_alta` (captación). Ver H-BASE-06.

---

## (B) Hallazgos

### H-BASE-01 | Base | NOT VALID sin vencimiento ni registro de deuda

- Regla: "rubro obligatorio para las dos categorías de gasto" solo para filas nuevas.
- Dónde se hace cumplir hoy: base (CHECK NOT VALID, filas nuevas), servidor y pantalla. Las filas viejas, no.
- Evidencia: migraciones/0134_salida_de_dinero_con_rubro_y_sucursal.sql:46-50; prueba que la congela: test/integracion/caja-salida-con-rubro-migracion.test.ts:155-179; ausencia en `arquitectura/deuda/registro.json` y `relajaciones-de-pruebas.json`.
- Riesgo: el CLAUDE.md pide que toda excepción sea "deuda con vencimiento y contador"; esta no lo es. No hay recordatorio de revisión y la "decisión del dueño" que la desbloquearía no figura en el registro de decisiones. Impacto de negocio: el gasto por rubro (informe) suma filas "sin rubro" de antes de 0134 y las nuevas sin que nada obligue a decidir qué hacer con las viejas; queda para siempre como "pendiente".
- Severidad: baja (el control del dinero está intacto; es de gobernanza).
- Arreglo propuesto: asentar una entrada en `registro.json` (tipo `restriccion-no-validada`, vence ≤ 90 días, con la consulta I9 como cuenta) o una decisión DEC explícita del dueño que la declare permanente.
- Detección mecánica: la consulta `select ... from pg_constraint where not convalidated` más una prueba de arquitectura que falle si aparece una NOT VALID cuyo nombre no esté en el registro de deuda (hoy ninguna prueba lo compara; test/integracion/caja-salida-con-rubro-migracion.test.ts solo fija el estado de esa restricción).
- Estado: VERIFICADO leyendo.

### H-BASE-02 | Compras | La base no ata la cabecera del comprobante a su detalle

- Regla: `tributos_total = sum(tributo_de_comprobante.importe)`, `neto_gravado` e `iva` = suma de `importe_por_alicuota` (Libro IVA Compras).
- Dónde se hace cumplir hoy: SERVIDOR únicamente (`compras/dominio/comprobante.ts:322-382` calcula todo una vez y lo persiste). La base solo verifica `cp_total_ck` (cabecera = suma de sus propias columnas, migraciones/0037:309), y que el hijo entre en la transacción de su cabecera (`compras_hija_en_la_transaccion_de_su_cabecera`, 0037:526-539) sin mirar importes. Ningún trigger ni función de la base nombra `tributo_de_comprobante` ni `importe_por_alicuota`.
- Evidencia: migraciones/0037_compras.sql:309, :526-539, :615-618, :636-638; consulta `select proname from pg_proc where pronamespace='public'::regnamespace and prosrc ~* 'tributo_de_comprobante|importe_por_alicuota'` = 0 filas.
- Riesgo: un bug del adaptador (o un cambio futuro de `tributosDeLaPantalla`, ver PERCEP-1) podría guardar una cabecera con `tributos_total` que no coincide con sus tributos o IVA distinto del desglose por alícuota. El total cuadra con la cabecera pero el Libro IVA Compras (que lee el desglose) o el crédito fiscal (`credito_fiscal_computable`) no cuadran con el total del comprobante: se pierde crédito fiscal o se declara de más sin que nada falle.
- Severidad: media (alta si el Libro IVA se alimenta del detalle y el total de la cabecera).
- Arreglo propuesto: un CONSTRAINT TRIGGER diferido `AFTER INSERT` en `comprobante_de_proveedor` (o en los hijos) que compare sumas, como ya se hizo con `imputacion_de_comprobante_cuadre` (0129:233); y `credito_fiscal_computable <= iva`.
- Detección mecánica: consulta I4 (sección C) sobre producción (solo lectura).
- Estado: VERIFICADO leyendo (la ausencia en la base la verifiqué en la base aplicada).

### H-BASE-03 | Stock/costos | `costo_de_articulo` es la única tabla derivada sin guardia en la base

- Regla: el costo promedio por (depósito, artículo) se calcula de los movimientos de entrada (`costo_de_renglon` guarda el historial).
- Dónde se hace cumplir hoy: SERVIDOR (UPDATE directo en `stock/persistencia/costos.ts:187`). El rol app tiene `UPDATE (costo_unitario, cantidad_valorizada)` por columna (0031:128) y la policy `costo_de_articulo_app_cambiar` solo exige empresa (0031:143-145). Las demás tablas derivadas (`saldo_de_stock`, `saldo_de_lote`, `saldo_de_parte`, `saldo_de_asiento`, `saldo_de_imputacion`, `saldo_de_linea_*`) sí tienen un trigger "solo por disparadores/movimientos". Esta tiene `sin_borrado` y `sin_truncate`, nada más; solo CHECK de rango (`costo_unitario > 0`, `cantidad_valorizada >= 0`).
- Evidencia: migraciones/0031_stock_costos.sql:55-68, :111-113, :127-128, :143-145; src/modulos/stock/persistencia/costos.ts:187; triggers `costo_de_articulo` en base aplicada = solo `costo_de_articulo_sin_borrado`/`_sin_truncate`.
- Riesgo: el costo unitario alimenta el stock valorizado y el costo de ventas; cualquier camino de servidor que haga UPDATE sin pasar por el cálculo (o un bug) lo cambia sin historial en esa tabla, y nada detecta que `cantidad_valorizada` supere la existencia (consulta I15).
- Severidad: media (costos; no mueve cobros).
- Arreglo propuesto: guardia como la de `saldo_de_stock_solo_por_movimientos` (solo desde el disparador/caso de uso con una marca de sesión), o historial append-only del cambio.
- Detección mecánica: I15 (sección C) y una prueba de arquitectura que exija que toda tabla con `UPDATE` por columna para `pedernal_app` y nombre `saldo_*|costo_*` tenga un trigger `*_solo_por_*`.
- Estado: VERIFICADO leyendo y en base; que no haya otro camino de servidor que lo actualice, SOSPECHA (solo miré costos.ts).

### H-BASE-04 | Compras | Dos modelos de anulación conviviendo; el hecho original se muta

- Regla: "anulación sin borrar, por registro nuevo" (reglas transversales del repo).
- Dónde se hace cumplir hoy: base para `pago_a_proveedor` y `retencion_de_pago` (espejo, `UNIQUE (empresa_id, anula_a)`, `*_solo_insercion`); para `comprobante_de_proveedor`, `pago_de_comprobante`, `recepcion`, `devolucion_a_proveedor` y `orden_de_compra`, la anulación es un UPDATE de estado y datos de anulación (acotado por `compras_solo_cambia_estado`).
- Evidencia: migraciones/0037_compras.sql:594-607 (triggers `*_estado`), :694, :705, :714 (grants), `cp_anulacion_ck` y `pago_anulacion_ck` en la base aplicada.
- Riesgo: el cambio de estado no deja un "hecho nuevo" auditable con su propia clave de idempotencia ni su propia fila; reintentar la anulación depende de que el caso de uso sea idempotente por estado. Es la raíz de la brecha ya conocida de `anularPago`.
- Severidad: media (ya conocida; la cito por completitud del mapa transversal, no como hallazgo nuevo).
- Arreglo propuesto: unificar hacia el espejo (ADR de decisión del dueño); no tocar mientras tanto.
- Detección mecánica: consulta de grants `UPDATE (estado, anulad...)` en tablas con `clave_idempotencia`.
- Estado: VERIFICADO leyendo.

### H-BASE-05 | Compras/Conciliación | Tolerancias e importes de diferencia sin signo ni tope

- Regla: `diferencia_de_compra.tolerancia_de_importe/_cantidad/_precio`, `importe_de_diferencia`, `cantidad_de_diferencia` y `tolerancia_aplicada_de_conciliacion.*` son `numeric` sin CHECK que las mencione (de las 16 columnas sin CHECK, estas 8 son de configuración o conciliación).
- Dónde se hace cumplir hoy: SERVIDOR (dominio de diferencias). Las de `tolerancia_de_compras` sí tienen CHECK.
- Evidencia: consulta "numeric sin CHECK" (sección 2); migraciones/0067_compras_diferencias.sql.
- Riesgo: una tolerancia negativa o gigantesca (por error o bug) hace que toda diferencia "esté dentro de tolerancia" y se resuelva sola (`DENTRO_DE_TOLERANCIA`), ocultando diferencias de precio o cantidad en la conciliación de tres vías.
- Severidad: baja a media.
- Arreglo propuesto: CHECK `>= 0` y tope razonable, igual que `tolerancia_de_compras`.
- Detección mecánica: la consulta "numeric sin CHECK" de la sección C (I0).
- Estado: VERIFICADO (existencia de las columnas y ausencia de CHECK en la base aplicada); que `tolerancia_de_compras` (origen del valor copiado) tenga CHECK lo vi en la base, no lo conecté con el dominio: SOSPECHA sobre el riesgo real.

### H-BASE-06 | Captación / Catálogo | Capacidad en la base sin camino de entrada

- `solicitud_de_alta`: 16 columnas que ningún código no-test menciona (`nombre_contacto`, `nombre_negocio`, `id_de_medicion`, `nota_interna`, `finalidad`, `version_de_terminos`, `version_de_privacidad`, `medicion_consentida`, `version_de_aviso_de_medicion`, `numero_de_envios`, `ultimo_envio_en`, `verificada_en`, `decidida_por`, `decidida_en`, `motivo_de_rechazo`, `empresa_creada_id`). La tabla, las funciones (`app_captacion`, `solicitud_validar_cambio`, `limite_validar_cambio`) y las pruebas existen (migraciones/0008_captacion.sql, test/integracion/captacion-*.test.ts) pero no hay adaptador ni caso de uso (el único uso no-test es la constante `ENTIDAD_DE_AUDITORIA` en src/plataforma/captacion/dominio/auditoria.ts:12). Es la única tabla con cero acceso desde código de aplicación (más `instalacion`, que es global y la lee el motor, no el código TS: `grep` sin resultados).
- `carta_publica.modelo` admite `CUADRICULA` que `MODELOS_ELEGIBLES_EN_LA_PANTALLA` no ofrece (capacidades/experiencia/vidriera/modelos.ts:27).
- Severidad: baja (no mueve dinero; riesgo de "hecho" sin pantalla, la regla b del repo).
- Estado: VERIFICADO leyendo/grep.

### H-BASE-07 | Transversal | No hay fuente única de los enumerados entre base y dominio

- 52 de 145 CHECKs de enumerado no tienen array `as const` de `src/` contra el que comparar (sección 3), y la comparación base↔dominio solo existe donde alguien escribió una prueba puntual (p. ej. el catálogo de columnas de `compras-persistencia.test.ts` que cita `compras/persistencia/esquema.ts`). Esto es lo que dejó pasar PERCEP-1 (dominio y base de acuerdo, pantalla no) como patrón: los 7 tipos coinciden en base y dominio, nada obliga a que la entrada los ofrezca.
- Severidad: media (sistémico; baja por caso).
- Arreglo propuesto: una prueba de integración genérica que lea todos los CHECKs `= ANY(ARRAY[...])` de la base y exija que cada uno figure en un `as const` exportado (o en una lista de exentos con motivo), con presupuesto que solo baja, como las otras reglas del repo.
- Detección mecánica: el script de la sección 3 (python, no versionado) como base.
- Estado: VERIFICADO.

### H-BASE-08 | Ejecutor de migraciones | Huecos de numeración y migración "retrasada"

- Hay huecos de numeración: 0020, 0035, 0039-0040, 0059-0062, 0068-0074, 0076, 0082, 0087, 0099-0101 (113 migraciones, rango 0001-0134). El ejecutor aplica en orden de lectura de archivos y solo rechaza "dos migraciones con el mismo número" y "migración registrada cuyo archivo ya no existe" (src/adaptadores/postgres/migraciones.ts:207, :246-250); NO rechaza un archivo nuevo con número menor que el último aplicado (si lo agregan, se aplica al final en producción pero antes en una base nueva: esquema distinto entre ambientes).
- Severidad: baja.
- Arreglo propuesto: que `aplicarMigraciones` falle si hay un archivo sin registrar con número menor que el máximo registrado.
- Detección mecánica: prueba unitaria del ejecutor con ese caso.
- Estado: SOSPECHA (leí el bucle de `migraciones.ts:253-277`; no lo ejecuté).

### H-BASE-09 | Base | `contexto_clave` con RLS pero sin FORCE

- migraciones/0001_base.sql:144-150: `ENABLE ROW LEVEL SECURITY` sin `FORCE`. Único caso en 202 tablas. El dueño de la tabla (postgres) la lee sin política; es lo deseado para `contexto_firmado` (SECURITY DEFINER del dueño). Ningún rol de aplicación tiene grant sobre ella.
- Severidad: baja (informativo; lo dejo porque rompe la uniformidad que una prueba podría exigir).
- Estado: VERIFICADO en base.

---

## B7. Pantallas contra servidor

## (B) HALLAZGOS

Nota: no repito PERCEP-1 ni PERIODO-1b; PERCEP-1 aparece solo como contexto en PAN-02.

### PAN-01 | Compras | Alícuotas 0 %, 2,5 % y 5 % sin camino de entrada (factura, nota y gasto)

- **Dónde se hace cumplir hoy:** dominio, zod y base aceptan 8; la pantalla ofrece 5 (`21, 10.5, 27, EXENTO, NO_GRAVADO`) y la precarga en `21`. La lista de notas y de gastos reutiliza la de la factura.
- **Evidencia:** modelo-de-factura.ts:21-22; comprobante.ts:82-91; 0037:339; compras/notas/modelo-de-pedido-de-nota.ts:9; la ficha dice "lista cerrada del dominio" en registro-de-compras-factura-y-pago.ts:213-218. Los textos `catalogo.alicuota.5`, `.2_5` y `.0` ya existen (catalogo-catalogo.ts:94-96), así que no falta vocabulario.
- **Riesgo:** una factura A con renglón al 5 % o 2,5 % (o gravado al 0 %) se carga con otra alícuota o no se carga. Quien carga elige 10,5 o 21 para que cierre el total: IVA y crédito fiscal computable erróneos en el Libro IVA Compras.
- **Severidad:** media (alta si el cliente compra insumos con esas alícuotas; no puede mover dinero hacia afuera pero falsea crédito fiscal).
- **Arreglo propuesto:** ofrecer las 8 (o declarar por escrito cuáles se excluyen); que la prueba exija igualdad con `ALICUOTAS_DE_COMPRA` o una lista de exclusiones explícita con motivo.
- **Detección mecánica:** prueba que compare `ALICUOTAS_PARA_ELEGIR` con `ALICUOTAS_DE_COMPRA` (hoy solo exige inclusión). Generalizable: toda lista "para elegir" de la UI debe igualar o declarar exclusiones.
- **Estado:** VERIFICADO leyendo.

### PAN-02 | Compras | Columnas de tributo y tipos sin camino de entrada, y notas sin tributos

- **Dónde:** `tributosDeLaPantalla` solo arma `{tipo: PERCEPCION_SIN_CLASIFICAR, importe}`. `descripcion`, `base_imponible` y `alicuota` de `tributo_de_comprobante` quedan siempre NULL; `OTRO_TRIBUTO` (que exige descripción por `tributo_descripcion_otro_ck`) es inalcanzable. La nota del proveedor ni siquiera tiene campo de percepciones (`formaDeNota` sin tributos; `notas-de-credito.ts:193` guarda `c.tributosTotal` del cálculo sin tributos).
- **Evidencia:** factura.ts:164-169; 0037:351-360; entradas-de-notas.ts:36-53; registro-de-compras-factura-y-pago.ts:228-241 (percepciones: consumidores solo factura y gasto).
- **Riesgo:** el Libro IVA Digital pide percepciones por tipo (IVA, IIBB, municipal, impuesto interno); todo queda "sin clasificar" y una NC que revierte percepciones no puede reflejarlas. Extiende PERCEP-1.
- **Severidad:** alta (comprobante/IVA; no mueve dinero directo).
- **Arreglo:** campo por tipo de tributo (o lista de tributos) en el borde y en la pantalla; para `OTRO_TRIBUTO` pedir descripción; permitir tributos en notas.
- **Detección:** prueba de "capacidad sin entrada": cada columna con CHECK que el dominio admite debe tener un campo en `entradas-de-*.ts` o figurar como excepción.
- **Estado:** VERIFICADO leyendo (la parte de notas con tributos: nota sin campo es VERIFICADO; que el proveedor emita NC con percepciones es supuesto de negocio).

### PAN-03 | Fiscal | La emisión nunca produce SERVICIOS ni IVA discriminado ni descuento

- **Dónde:** el borde y el dominio soportan `concepto` (3), `servicio {desde,hasta,vencimientoDePago}`, `modoDePrecio` (2) y `descuento`; las dos pantallas (manual y desde ticket) mandan siempre `PRODUCTOS`, `servicio: null`, `IVA_INCLUIDO`, `descuento: null`.
- **Evidencia:** pedido-de-emision.ts:72-80; emitir-factura-de-origen.ts:40,107; entradas-de-facturacion.ts:75-96; comprobante-nuevo.ts:39. No hay ninguna aparición de `SERVICIOS` ni `IVA_DISCRIMINADO` en `apps/` salvo la hoja de impresión (modelo-de-la-hoja.ts:97-100,290).
- **Riesgo:** el cliente real de esta base es un hotel (CLAUDE.md, Hoteles del Neuquen): el alojamiento y los servicios facturados como PRODUCTOS quedan con concepto inexacto ante ARCA (sin período de servicio). Una factura A a un responsable inscripto que necesita IVA discriminado sale con IVA incluido. Decisión documentada (D-85), pero la consecuencia fiscal para un hotel no figura.
- **Severidad:** alta (comprobante fiscal con concepto inexacto) para un hotel; media para gastronomía. SOSPECHA en cuanto al efecto fiscal real: depende de lo que el contador del cliente tolere.
- **Arreglo:** confirmar con el dueño (negocio: ¿factura de servicios?); si sí, habilitar concepto/fechas de servicio; si no, dejar la restricción declarada en `relajaciones` o ficha.
- **Detección:** misma prueba de "capacidad sin entrada" sobre enums del borde fiscal.
- **Estado:** VERIFICADO leyendo (los hechos); efecto fiscal: SOSPECHA.

### PAN-04 | Compras / Informes | La exportación de compras no incluye gastos, facturas separadas ni notas, y filtra por fecha del comprobante (no por período de IVA)

- **Dónde:** la consulta parte de `recepcion` con `nivel in (COMPRA_SIMPLE, CON_COMPROBANTE)` y confirmada; un gasto no tiene recepción (`naturaleza='GASTO'`), la factura de N3/N4 (`RECEPCION_SEPARADA`/`TRES_VIAS`) tampoco entra; las notas tampoco. El filtro de fechas usa `coalesce(cv.fecha_del_comprobante, r.fecha_negocio)`. El período de IVA (`periodo`, 0129) no aparece en ninguna de las 31 columnas de Cabecera.
- **Evidencia:** repositorio-de-exportacion-de-compras.ts:90-115; recepciones.ts:17; armar-hojas.ts:29-60 (no hay `periodo`, `rubro`, imputación ni IVA por alícuota ni tributo por tipo, solo `iva` y `tributos` totales); `grep periodo` en esa carpeta solo da `limites.ts`.
- **Riesgo:** quien arma el Libro IVA Compras o el gasto por rubro/sucursal/mes desde esta hoja pierde: todos los gastos con IVA/percepciones, facturas separadas, notas de crédito/débito, y sitúa en el mes equivocado lo que se cargó con PERIODO-1 (el período era el dato que se agregó justamente para eso). Crédito fiscal omitido o en mes errado.
- **Severidad:** alta (informe fiscal incompleto; no mueve dinero).
- **Arreglo:** exportar desde `comprobante_de_proveedor` (por `periodo` o primer día del mes de la fecha) y sumar columnas período, rubro, imputación, IVA por alícuota; las notas con `signo`.
- **Detección:** prueba de integración que cargue uno de cada nivel/naturaleza y exija presencia en la hoja; invariante C-6 abajo.
- **Estado:** VERIFICADO leyendo (la consulta y las columnas); que "Libro IVA" sea el uso real de la hoja: SOSPECHA (el dueño la llama exportación de compras).

### PAN-05 | Compras | El importe a pagar sale de `total_segun_factura`, y ninguna capa lo liga a `total_calculado`

- **Dónde:** la base obliga `total_calculado = neto+no gravado+exento+IVA+tributos` (`cp_total_ck`) pero `total_segun_factura` es independiente. El servidor solo AVISA (tolerancia de 1 centavo) y carga igual; el pago, el saldo y la exportación usan `totalSegunFactura`.
- **Evidencia:** 0037:309; comprobante.ts:233-239,308; registrar-compra-apoyo.ts:167; pagos.ts:112,166; armar-hojas.ts:123-131 (saldo desde `total_segun_factura`).
- **Riesgo:** un error de tipeo en "Total según la factura" (decisión D-64: no frena) hace que se pague, se reporte el saldo del proveedor y se concilie contra un número distinto del IVA y el crédito fiscal asentados. Mueve dinero. Es una decisión documentada del dueño (aviso, no bloqueo), pero sin tope.
- **Severidad:** media (decisión conocida; riesgo real porque es el importe del pago).
- **Arreglo:** o tope configurable de diferencia con confirmación explícita, o que el pago se ofrezca sobre el total calculado con el total del papel como dato de contraste; mínimo: registrar la diferencia como dato consultable.
- **Detección:** invariante C-3.
- **Estado:** VERIFICADO leyendo.

### PAN-06 | Compras | `condicionIva` del proveedor aceptado por el borde pero sin campo en las pantallas de factura y gasto

- **Evidencia:** entradas-de-comprar.ts:135 y entradas-de-gastos.ts:40 (opcional); registrar-compra-apoyo.ts:149 (si llega, completa la parte); `facturaParaElServidor` y `modelo-de-nuevo-gasto.ts:141` mandan solo el CUIT (`pideCuit`).
- **Riesgo:** la primera factura crea el CUIT del proveedor sin su condición. `letraEsperadaDesdeCondicion(null)` es `null` y el aviso "LETRA_NO_ESPERADA" nunca salta en un proveedor nuevo. Ver `ficha.ts:33-36`. Hay entrada alternativa en el Directorio (todas las 11 condiciones), por eso baja.
- **Severidad:** baja.
- **Arreglo:** campo condicional junto al CUIT, o quitar el campo del borde (código muerto) y avisar en la ficha.
- **Detección:** campo del borde sin consumidor en pantalla.
- **Estado:** VERIFICADO leyendo.

### PAN-07 | Compras | Órdenes de compra: solo `cerrarOrden` lleva a CERRADA y no tiene pantalla

- **Dónde:** la base permite `PEDIDA → CERRADA`; nada cierra automáticamente al recibir todo; el caso de uso no está en ninguna pantalla (DEC-COM-018 "Cerrar con saldo" no construido).
- **Evidencia:** 0066:18,156,179; funciones.json:740-745; ordenes-de-estado.ts:120-140.
- **Riesgo:** una orden parcialmente recibida (el proveedor no manda el resto) queda PEDIDA para siempre y sigue contando como pendiente de recibir en listas y en el saldo por línea (`saldo_de_linea_de_orden`).
- **Severidad:** media.
- **Arreglo:** pantalla "Cerrar con saldo" o cierre automático cuando el saldo de todas las líneas llega a 0.
- **Detección:** consulta C-5.
- **Estado:** VERIFICADO leyendo; el efecto sobre las listas, SOSPECHA.

### PAN-08 | Compras | Diferencias de conciliación se registran y no hay dónde verlas ni resolverlas; tolerancias sin pantalla

- **Dónde:** `conciliarFactura` en N4 registra `diferencia_de_compra` (con tolerancia por empresa); `listarDiferencias`, `resolverDiferencia`, `configurarTolerancias`, `obtenerTolerancias` figuran SOLO_SERVIDOR legadas.
- **Evidencia:** conciliar-factura.ts:158-184; diferencias.ts:236-245 (resoluciones manuales); funciones.json:776,891,1057.
- **Riesgo:** diferencias de precio o cantidad que quedan "abiertas" y nadie las ve (diferencias entre lo pedido, recibido y facturado = dinero pagado de más).
- **Severidad:** media.
- **Arreglo:** pantalla de diferencias o, si no se construye, no registrarlas en silencio.
- **Estado:** VERIFICADO leyendo (que se registran y que no hay pantalla); el volumen en producción: SOSPECHA.

### PAN-09 | Compras | Anticipos y retenciones: se registran por pantalla pero no se pueden aplicar/deshacer/completar

- **Dónde:** `registrarAnticipoAProveedor` y `declararPagoACuenta` tienen pantalla; `aplicarAnticipoAFactura`, `deshacerAplicacionDeAnticipo`, `completarDatosDeRetencion`, `anticiposSinFacturaAplicada`, `retencionesConDatosIncompletos` no (tramo CP-2c, vence 2027-02-28).
- **Evidencia:** funciones.json:730,747,835 y entradas `anticipos...`, `retenciones...`; aplicar-anticipo.ts:64.
- **Riesgo:** dinero entregado a un proveedor queda como saldo a favor sin aplicar a una factura; es el dinero registrado, pero sin camino para imputarlo.
- **Severidad:** media (documentado como tramo siguiente, con fecha de vencimiento).
- **Estado:** VERIFICADO leyendo; SOSPECHA de que la imputación automática no cubra el caso (no abrí `declararPagoACuenta`).

### PAN-10 | Compras | `compras.anularFactura` (factura separada N3/N4) sin pantalla

- Anular una factura ya registrada solo se puede por reemplazo (`reemplazarFactura`, con pantalla) o por anular la compra; la factura separada que fue pagada o conciliada no tiene "Anular" propio. Evidencia: funciones.json:691; anular-factura.ts:24; declaraciones.ts:237.
- **Severidad:** baja/media. **Estado:** VERIFICADO (no hay pantalla); impacto SOSPECHA.

### PAN-11 | Stock | Calidad de lote (cuarentena/revisión/rechazo) sin entrada

- Los 4 estados y `cambiarCalidadDeLote` existen en dominio y base; la pantalla "Controlar" lo hace "sin calidad" y ningún lugar de `apps/` cambia la calidad. Los depósitos de CUARENTENA/RECHAZO sí se pueden crear (uso de depósito), pero un lote nunca queda "EN_CUARENTENA".
- **Evidencia:** calidad.ts:8-22; lotes-escritura-web.ts:18,49; funciones.json:1880; stock/depositos/modelo-de-depositos.ts:16-17.
- **Riesgo:** control de calidad inexistente aunque la base lo modele; `calidadHabilita` se evalúa siempre sobre `null`.
- **Severidad:** baja. **Estado:** VERIFICADO.

### PAN-12 | Plataforma / Identidad / Clientes | Capacidades sensibles sin pantalla (asimetrías)

- Plataforma: `suspenderPersona` TIENE pantalla pero `reactivarPersona` NO (no hay forma de revertir desde la consola); `suspenderEmpresa`, `reactivarEmpresa`, `suspenderTenant`, `reactivarTenant` sin pantalla. Evidencia: funciones.json:1672,1706,1717; grep `reactivarPersona` en `apps/` sin resultados.
- Clientes: `anonimizarParte` (pedido del titular) sin pantalla. Evidencia: funciones.json:503.
- Identidad: el ciclo completo de traspaso de titularidad (`proponer/aceptar/cancelar/rechazar/traspasoEnCurso`) sin pantalla.
- Empresas: `desactivarSucursal`/`reactivarSucursal` sin pantalla.
- **Riesgo:** una persona suspendida por error solo se reactiva con SQL (y la regla de CLAUDE.md prohíbe escribir en producción desde sesiones); derecho de anonimización dependiente de intervención manual.
- **Severidad:** media (suspendida sin reactivar: alta operativa). **Estado:** VERIFICADO.

### PAN-13 | Compras | Tipos de comprobante del proveedor acotados a A/B/C, sin M, E, tique ni "otros"

- **Dónde:** dominio, base y pantalla coinciden en 9 tipos (A/B/C × factura, ND, NC). Es una limitación de las TRES capas, no un desfase.
- **Riesgo:** una factura M, un tique o un documento equivalente (frecuentes en gastos chicos y en proveedores monotributo/exterior) no se puede cargar con su tipo real; se la carga como C. El Libro IVA exige el código de comprobante de ARCA.
- **Severidad:** baja/media. **Estado:** VERIFICADO (lista de 3 capas); impacto fiscal SOSPECHA.

### PAN-14 | Ventas / Fiscal | Sin pantalla ni consumidor para operaciones de cuenta abierta

- `ventas.abrirCuenta`, `agregarLinea`, `anularLinea`, `anularCuenta`, `cerrarCuenta` figuran SOLO_SERVIDOR "sin pantalla ni consumidor en apps ni en la composición". El salón vende por `salon.*`. Si de verdad nadie las llama, son código de dinero (anular cuenta/línea) sin ejecución por usuarios; si las llama otro módulo, el registro está mal.
- **Evidencia:** funciones.json:2143,2150 y siguientes; declaraciones.ts:43.
- **Severidad:** baja. **Estado:** SOSPECHA (no seguí la composición de `src/modulos/salon`).

### PAN-15 | Datos | Campos fiscales de emisión fuera del registro de datos

- `PasosDeEmision.tsx` (descripción de renglón, alícuota y punto de venta) y `FormularioDePuntoDeVenta.cliente.tsx` (3 campos) usan `dato="pendiente"`: sin ficha ni propósito ni consumidores; son deuda con presupuesto. Total declarado: 52 pendientes y 42 crudos en 37 archivos.
- **Evidencia:** PasosDeEmision.tsx:130,158,235; FormularioDePuntoDeVenta.cliente.tsx:139,190,208; arquitectura/deuda/campos-sin-dato.json (conteo: 37 archivos, 52 pendientes, 42 crudos, 5 dinámicos).
- **Riesgo:** los límites de esos campos (largo de descripción de factura, alícuota) no están en una primitiva única. **Severidad:** baja. **Estado:** VERIFICADO.

### PAN-16 | Límites duplicados (sin desfase hoy)

- 9999 de cantidad por línea en 3 sitios (base 0028:154, dominio cantidad-de-linea.ts:8, pantalla modelo-de-venta-rapida.ts:21) y `inicio_actividades >= 0001-01-01` en la base frente a "entre 1900 y hoy" en el dominio (0006:195 vs datos-fiscales.ts:254-255): la base es más laxa que el servidor. Sin desfase, por eso baja. **Estado:** VERIFICADO.

### Sin hallazgo (verificado coherente)

- Medios de pago, tipos de retención, categorías de salida de caja y monedas están alineados en las 3 capas. La ventana de fecha del pago, la retención y el inicio de actividades está en servidor y pantalla (`maximo={hoy}` es solo ayuda). Reparto por sucursal suma 100 en la base (trigger diferido). Todo cambio entra por server actions (`apps/web/servidor`), no hay `route.ts` de escritura salvo auth, sesión, salud y cron (`find apps/web/app/api`).

---

# ANEXO C. Invariantes-consulta (barrido 4, solo lectura, NO corridas contra datos)

## C1. Compras

## C. INVARIANTES-CONSULTA (solo lectura; correr por empresa con RLS o filtrando `empresa_id`)

Leyenda: [BASE] = la base ya impide la violación (consulta redundante, útil como control de migraciones); [NO] = la base no la impide (consulta con valor real). Todas devuelven filas violadoras; vacío = OK.

**C1. Aislamiento (todo [BASE]: NOT NULL + FK compuestas + RLS)**

```sql
-- hijas con empresa distinta a la cabecera (imposible por FK compuesta)
SELECT l.empresa_id, l.comprobante_id FROM linea_de_comprobante l
  JOIN comprobante_de_proveedor c ON c.id = l.comprobante_id AND c.empresa_id <> l.empresa_id;
SELECT i.* FROM imputacion_de_comprobante i
  JOIN sucursal s ON s.id = i.sucursal_id AND s.empresa_id <> i.empresa_id;
```

**C2. Comprobante: cabecera vs hijas**

```sql
-- a) total calculado = componentes  [BASE: cp_total_ck]
SELECT id FROM comprobante_de_proveedor
 WHERE total_calculado <> neto_gravado + no_gravado + exento + iva + tributos_total;

-- b) líneas = cabecera (facturas y gastos; las notas no tienen líneas)  [NO]
SELECT c.id FROM comprobante_de_proveedor c
  JOIN LATERAL (SELECT sum(neto_de_linea) n, sum(iva_de_linea) i FROM linea_de_comprobante l
                 WHERE l.empresa_id=c.empresa_id AND l.comprobante_id=c.id) x ON true
 WHERE x.n IS NOT NULL
   AND (x.n <> c.neto_gravado + c.no_gravado + c.exento OR x.i <> c.iva);

-- c) importes por alícuota = cabecera (solo letra A; en B/C no se guardan filas)  [NO]
SELECT c.id FROM comprobante_de_proveedor c
  JOIN LATERAL (SELECT sum(iva) iva, sum(neto) FILTER (WHERE alicuota NOT IN ('EXENTO','NO_GRAVADO')) gravado,
                       coalesce(sum(neto) FILTER (WHERE alicuota='NO_GRAVADO'),0) ng,
                       coalesce(sum(neto) FILTER (WHERE alicuota='EXENTO'),0) ex
                  FROM importe_por_alicuota a WHERE a.empresa_id=c.empresa_id AND a.comprobante_id=c.id) x ON true
 WHERE c.tipo LIKE '%\_A' AND (coalesce(x.iva,0) <> c.iva OR coalesce(x.gravado,0) <> c.neto_gravado
        OR x.ng <> c.no_gravado OR x.ex <> c.exento);

-- d) tributos = cabecera  [NO]
SELECT c.id FROM comprobante_de_proveedor c
 WHERE c.tributos_total <> coalesce((SELECT sum(importe) FROM tributo_de_comprobante t
        WHERE t.empresa_id=c.empresa_id AND t.comprobante_id=c.id),0);

-- e) crédito fiscal: 0 o IVA; solo Factura A; notas = 0 (COM-03)  [NO]
SELECT id, tipo, iva, credito_fiscal_computable FROM comprobante_de_proveedor
 WHERE credito_fiscal_computable NOT IN (0, iva)
    OR (credito_fiscal_computable > 0 AND tipo <> 'FACTURA_A');
SELECT count(*) FROM comprobante_de_proveedor            -- notas con IVA y crédito 0
 WHERE clase IN ('NOTA_DE_CREDITO','NOTA_DE_DEBITO') AND iva > 0 AND credito_fiscal_computable = 0;

-- f) total del papel vs calculado (COM-02)  [NO]
SELECT id, total_calculado, total_segun_factura, total_segun_factura-total_calculado AS dif
  FROM comprobante_de_proveedor
 WHERE estado='REGISTRADO' AND abs(total_segun_factura-total_calculado) > 0.01 ORDER BY abs(dif) DESC;

-- g) B/C sin alícuota por línea (conocido)  [NO]
SELECT c.id FROM comprobante_de_proveedor c
  JOIN linea_de_comprobante l ON l.empresa_id=c.empresa_id AND l.comprobante_id=c.id
 WHERE c.tipo LIKE '%\_B' OR c.tipo LIKE '%\_C' GROUP BY c.id HAVING bool_or(l.alicuota IS NOT NULL);

-- h) gasto sin CUIT, comprobante sin CUIT  [BASE para gasto (cp_gasto_completo_ck); NO para mercadería]
SELECT id, naturaleza FROM comprobante_de_proveedor WHERE tipo IS NOT NULL AND proveedor_cuit IS NULL;
```

**C3. Fechas y período (COM-06) [NO, salvo la forma de `periodo`]**

```sql
SELECT id FROM comprobante_de_proveedor WHERE periodo <> date_trunc('month',periodo)::date;      -- [BASE cp_periodo_ck]
SELECT id, fecha_del_comprobante, periodo FROM comprobante_de_proveedor
 WHERE periodo < date_trunc('month', fecha_del_comprobante)::date;                                -- [NO]
SELECT id, fecha_del_comprobante, fecha_negocio FROM comprobante_de_proveedor
 WHERE fecha_del_comprobante > fecha_negocio + 1 OR fecha_del_comprobante < date '2000-01-01';   -- [NO]
SELECT id FROM comprobante_de_proveedor WHERE naturaleza='GASTO' AND periodo IS NULL;             -- [NO] (el código siempre lo setea)
-- mes de IVA efectivo a usar en el Libro:
--   coalesce(periodo, date_trunc('month', fecha_del_comprobante)::date)
```

**C4. Gastos: imputación, rubros, libro**

```sql
-- a) Σ porcentajes = 100,00 (original y por ajuste)  [BASE: triggers diferidos]
SELECT comprobante_id FROM imputacion_de_comprobante GROUP BY empresa_id, comprobante_id HAVING sum(porcentaje) <> 100.00;
SELECT comprobante_id, ajuste_numero FROM imputacion_de_ajuste GROUP BY empresa_id, comprobante_id, ajuste_numero HAVING sum(porcentaje) <> 100.00;
-- b) gasto coherente  [BASE: compras_gasto_coherente]
SELECT c.id FROM comprobante_de_proveedor c WHERE c.naturaleza='GASTO'
  AND (NOT EXISTS (SELECT 1 FROM imputacion_de_comprobante i WHERE i.empresa_id=c.empresa_id AND i.comprobante_id=c.id)
    OR EXISTS (SELECT 1 FROM linea_de_comprobante l WHERE l.empresa_id=c.empresa_id AND l.comprobante_id=c.id AND l.concepto_id IS NULL));
-- c) rubro inactivo en renglón NUEVO  [BASE: trigger]; renglón con rubro en mercadería [BASE]
-- d) imputación vigente vs distribución del cargo (COM-09): sin ajuste deben tener las mismas sucursales  [NO]
SELECT c.id FROM comprobante_de_proveedor c
 JOIN asiento_de_saldo a ON a.empresa_id=c.empresa_id AND a.origen_tipo='compras.factura' AND a.origen_id=c.id AND a.anula_a IS NULL
 WHERE c.naturaleza='GASTO' AND NOT EXISTS (SELECT 1 FROM ajuste_de_imputacion j WHERE j.empresa_id=c.empresa_id AND j.comprobante_id=c.id)
   AND (SELECT array_agg(sucursal_id ORDER BY sucursal_id) FROM imputacion_de_comprobante i WHERE i.empresa_id=c.empresa_id AND i.comprobante_id=c.id)
    IS DISTINCT FROM (SELECT array_agg(sucursal_id ORDER BY sucursal_id) FROM distribucion_de_asiento d WHERE d.empresa_id=a.empresa_id AND d.asiento_id=a.id);
-- (con ajuste vigente la divergencia es esperada: listarlas aparte)
```

**C5. Dinero: libro, pagos, caja**

```sql
-- a) cada factura/gasto REGISTRADO tiene su cargo por el total del papel; ANULADO tiene espejo  [BASE parcial: origen único; presencia: NO]
SELECT c.id, c.estado FROM comprobante_de_proveedor c
 LEFT JOIN asiento_de_saldo a ON a.empresa_id=c.empresa_id AND a.origen_tipo='compras.factura' AND a.origen_id=c.id AND a.anula_a IS NULL
 WHERE c.clase='FACTURA' AND (a.id IS NULL OR a.importe <> c.total_segun_factura
    OR (c.estado='ANULADO') <> EXISTS (SELECT 1 FROM asiento_de_saldo m WHERE m.empresa_id=a.empresa_id AND m.anula_a=a.id));
-- (facturas anteriores al libro 0092 aparecen con a.id IS NULL: filtrar por fecha de alta)
-- b) pagos vigentes de factura ↔ asiento de pago (negativo) y no anulado; anulados con espejo  [NO]
SELECT p.id FROM pago_de_comprobante p
 LEFT JOIN asiento_de_saldo a ON a.empresa_id=p.empresa_id AND a.origen_tipo='compras.pago' AND a.origen_id=p.id AND a.anula_a IS NULL
 WHERE a.id IS NULL OR -a.importe <> p.importe
    OR (p.estado='ANULADO') <> EXISTS (SELECT 1 FROM asiento_de_saldo m WHERE m.empresa_id=a.empresa_id AND m.anula_a=a.id);
-- c) Σ medios = importe  [BASE: trigger diferido]
SELECT p.id FROM pago_de_comprobante p WHERE p.importe <> (SELECT coalesce(sum(m.importe),0) FROM medio_de_un_pago m WHERE m.empresa_id=p.empresa_id AND m.pago_id=p.id);
-- d) un solo pago vigente por factura [BASE: pago_vigente_uk]; factura ANULADA con pago vigente [NO en base]
SELECT c.id, p.id FROM comprobante_de_proveedor c JOIN pago_de_comprobante p
  ON p.empresa_id=c.empresa_id AND p.comprobante_id=c.id AND p.estado='VIGENTE' WHERE c.estado='ANULADO';
-- e) pago al neto: importe = total − NC vigentes al momento (puede diferir si la NC es posterior: informativo)  [NO]
SELECT p.id, p.importe, c.total_segun_factura - coalesce(n.t,0) AS neto_hoy
  FROM pago_de_comprobante p JOIN comprobante_de_proveedor c ON c.id=p.comprobante_id AND c.empresa_id=p.empresa_id
  LEFT JOIN LATERAL (SELECT sum(total_segun_factura) t FROM comprobante_de_proveedor x WHERE x.empresa_id=c.empresa_id
         AND x.comprobante_asociado_id=c.id AND x.clase='NOTA_DE_CREDITO' AND x.estado<>'ANULADO') n ON true
 WHERE p.estado='VIGENTE' AND p.importe <> c.total_segun_factura - coalesce(n.t,0);
-- f) efectivo ↔ caja: cada pago vigente con medio EFECTIVO tiene su egreso, anulado ⇒ anulación  [NO: solo la clave los une] (COM-11)
SELECT p.id, m.importe FROM pago_de_comprobante p JOIN medio_de_un_pago m ON m.empresa_id=p.empresa_id AND m.pago_id=p.id AND m.medio='EFECTIVO'
 LEFT JOIN movimiento_caja e ON e.empresa_id=p.empresa_id AND e.clase='EGRESO_MANUAL' AND e.clave_idempotencia='egreso_pago_a_proveedor_'||p.id::text
 WHERE p.estado='VIGENTE' AND (e.id IS NULL OR -e.importe <> m.importe);
SELECT p.id FROM pago_a_proveedor p JOIN medio_de_pago_a_proveedor m ON m.empresa_id=p.empresa_id AND m.pago_id=p.id AND m.medio='EFECTIVO'
 LEFT JOIN movimiento_caja e ON e.empresa_id=p.empresa_id AND e.clase='EGRESO_MANUAL' AND e.clave_idempotencia='egreso_pago_a_proveedor_'||p.id::text
 WHERE p.anula_a IS NULL AND (e.id IS NULL OR -e.importe <> m.importe);   -- caja_id↔efectivo es [BASE] en pago a cuenta
-- g) saldo del proveedor = Σ asientos A_PAGAR  [BASE: trigger asiento_de_saldo_aplicar]; control de migraciones:
SELECT s.parte_id FROM saldo_de_parte s WHERE s.sentido='A_PAGAR'
  AND s.saldo <> (SELECT coalesce(sum(a.importe),0) FROM asiento_de_saldo a WHERE a.empresa_id=s.empresa_id AND a.parte_id=s.parte_id AND a.sentido=s.sentido AND a.moneda=s.moneda);
-- h) Σ distribución = importe del asiento  [BASE: trigger diferido]
SELECT a.id FROM asiento_de_saldo a WHERE a.importe <> (SELECT coalesce(sum(d.importe),0) FROM distribucion_de_asiento d WHERE d.empresa_id=a.empresa_id AND d.asiento_id=a.id);
-- i) anticipos sin aplicar (COM-14): saldo a favor atrapado
SELECT a.parte_id, a.id, s.tope - s.importe_imputado AS sin_aplicar FROM asiento_de_saldo a JOIN saldo_de_asiento s ON s.empresa_id=a.empresa_id AND s.asiento_id=a.id
 WHERE a.clase='CREDITO_A_FAVOR' AND a.naturaleza='ORIGINAL' AND NOT s.anulado AND s.importe_imputado < s.tope;
-- j) espejo único por pago/retención/asiento  [BASE: *_anula_uk]
SELECT anula_a FROM pago_a_proveedor WHERE anula_a IS NOT NULL GROUP BY empresa_id, anula_a HAVING count(*)>1;
```

**C6. Notas, reemplazo, duplicados**

```sql
-- Σ NC no anuladas ≤ total de la factura  [BASE: trigger]
SELECT f.id FROM comprobante_de_proveedor f JOIN comprobante_de_proveedor n ON n.empresa_id=f.empresa_id AND n.comprobante_asociado_id=f.id
 AND n.clase='NOTA_DE_CREDITO' AND n.estado<>'ANULADO' GROUP BY f.empresa_id, f.id, f.total_segun_factura HAVING sum(n.total_segun_factura) > f.total_segun_factura;
-- letra de la nota ≠ letra de la factura; nota anterior a la factura (COM-10)  [NO]
SELECT n.id, n.tipo, f.tipo, n.fecha_del_comprobante, f.fecha_del_comprobante FROM comprobante_de_proveedor n JOIN comprobante_de_proveedor f ON f.id=n.comprobante_asociado_id AND f.empresa_id=n.empresa_id
 WHERE right(n.tipo,1) <> right(f.tipo,1) OR n.fecha_del_comprobante < f.fecha_del_comprobante;
-- factura ANULADA con notas vigentes  [BASE: compras_factura_con_notas]
-- mismo CUIT+tipo+pv+número cargado dos veces (por proveedor distinto)  [BASE casi: parte_documento_uk; el CUIT del comprobante es una copia]
SELECT proveedor_cuit, tipo, punto_de_venta, numero, count(*) FROM comprobante_de_proveedor WHERE estado<>'ANULADO' AND tipo IS NOT NULL AND proveedor_cuit IS NOT NULL
 GROUP BY 1,2,3,4 HAVING count(*)>1;
```

**C7. Stock y recepciones (cruzan con stock; N1/N2 inmediatas)**

```sql
-- cantidad de la línea = renglón del movimiento  [NO]
SELECT l.recepcion_id, l.numero, l.cantidad_en_stock, r.cantidad
  FROM linea_de_recepcion l JOIN recepcion rc ON rc.id=l.recepcion_id AND rc.empresa_id=l.empresa_id AND rc.estado='CONFIRMADA'
  JOIN articulo_de_stock a ON a.empresa_id=l.empresa_id AND a.producto_id=l.producto_id
  LEFT JOIN renglon_de_movimiento r ON r.empresa_id=l.empresa_id AND r.movimiento_id=l.movimiento_id AND r.articulo_id=a.id AND r.deposito_id=l.deposito_id
 WHERE l.movimiento_id IS NOT NULL AND (r.movimiento_id IS NULL OR r.cantidad <> l.cantidad_en_stock);
-- saldos de conciliación = Σ asignaciones  [BASE: trigger]
SELECT s.recepcion_id, s.numero FROM saldo_de_linea_de_recepcion s
 WHERE s.cantidad_asignada <> (SELECT coalesce(sum(a.cantidad),0) FROM asignacion_de_conciliacion a WHERE a.empresa_id=s.empresa_id AND a.recepcion_id=s.recepcion_id AND a.linea_de_recepcion=s.numero);
-- devuelto ≤ recibido, recibido contra orden ≤ pedido  [BASE: triggers 0084, 0066]
-- recepción N1/N2 anulada sin movimiento espejo en stock: consulta en el módulo de stock (movimiento_de_stock.anula_a)
```

**C8. Rubros y gasto de caja (COM-18)**

```sql
SELECT id, categoria FROM movimiento_de_dinero WHERE categoria IN ('GASTO_MENOR','OTRO') AND rubro_id IS NULL;   -- filas viejas: la restricción NOT VALID no las revisa
SELECT empresa_id FROM empresa e WHERE NOT EXISTS (SELECT 1 FROM rubro_de_gasto r WHERE r.empresa_id=e.id AND r.activo);  -- empresa sin rubros (conocido)
```

**C9. Estado de cuenta (Σ cargos − pagos − notas = saldo)**: ver C5-g (el libro lo garantiza); el estado de cuenta debe leerse siempre de `saldo_de_parte`/`asiento_de_saldo`, no de `comprobante_de_proveedor`.

---

## C2. Caja, cierre, cuenta corriente, saldos

## (C) INVARIANTES-CONSULTA (solo lectura, SQL, no ejecutadas)

Nombres verificados en migraciones (0026, 0027, 0028, 0091, 0092, 0106, 0107, 0114, 0134). Todas devuelven FILAS QUE VIOLAN (vacío = sano). Se corren con rol que vea todas las empresas (la RLS filtra por `app_empresa_id()`: correr por empresa o con rol de mantenimiento). "Base impide" = el SQL es redundante salvo corrupción por fuera de los disparadores (dueño de la base sin BYPASSRLS, `ALTER TABLE ... DISABLE TRIGGER`, restauración).

```sql
-- C.1 saldo_de_parte = Σ asiento_de_saldo (por parte, sentido, moneda). BASE IMPIDE (trigger asiento_de_saldo_aplicar + guardia de profundidad).
SELECT coalesce(s.empresa_id, a.empresa_id) AS empresa_id, coalesce(s.parte_id, a.parte_id) AS parte_id,
       coalesce(s.sentido, a.sentido) AS sentido, s.saldo AS saldo_guardado, coalesce(a.suma, 0) AS suma_de_asientos
  FROM saldo_de_parte s
  FULL JOIN (SELECT empresa_id, parte_id, sentido, moneda, sum(importe) AS suma
               FROM asiento_de_saldo GROUP BY 1, 2, 3, 4) a
    ON a.empresa_id = s.empresa_id AND a.parte_id = s.parte_id AND a.sentido = s.sentido AND a.moneda = s.moneda
 WHERE s.saldo IS DISTINCT FROM coalesce(a.suma, 0);

-- C.2 Σ por centro de costo = saldo_de_parte. NO HAY CHECK PROPIO (vale por construcción; ver SAL-3). Útil como auditoría.
SELECT p.empresa_id, p.parte_id, p.sentido, p.saldo, coalesce(c.suma, 0) AS suma_por_centro
  FROM saldo_de_parte p
  LEFT JOIN (SELECT empresa_id, parte_id, sentido, moneda, sum(saldo) AS suma
               FROM saldo_de_parte_por_centro_de_costo GROUP BY 1, 2, 3, 4) c
    ON c.empresa_id = p.empresa_id AND c.parte_id = p.parte_id AND c.sentido = p.sentido AND c.moneda = p.moneda
 WHERE p.saldo <> coalesce(c.suma, 0);

-- C.3 Σ distribución de cada asiento = su importe, y existe al menos una fila. BASE IMPIDE (trigger diferido).
SELECT a.empresa_id, a.id AS asiento_id, a.importe, coalesce(sum(d.importe), 0) AS suma_distribucion
  FROM asiento_de_saldo a LEFT JOIN distribucion_de_asiento d ON d.asiento_id = a.id AND d.empresa_id = a.empresa_id
 GROUP BY a.empresa_id, a.id, a.importe
HAVING coalesce(sum(d.importe), 0) <> a.importe;

-- C.4 importe_imputado de cada asiento = Σ de sus imputaciones (como saldante o saldado) y respeta el tope. BASE IMPIDE parcialmente (CHECK tope/no negativo; la igualdad con las filas de imputación la mantiene el trigger).
SELECT s.empresa_id, s.asiento_id, s.tope, s.importe_imputado,
       coalesce((SELECT sum(i.importe) FROM imputacion_de_saldo i
                  WHERE i.empresa_id = s.empresa_id AND (i.saldante_id = s.asiento_id OR i.saldado_id = s.asiento_id)), 0) AS suma_imputaciones
  FROM saldo_de_asiento s
 WHERE s.importe_imputado IS DISTINCT FROM
       coalesce((SELECT sum(i.importe) FROM imputacion_de_saldo i
                  WHERE i.empresa_id = s.empresa_id AND (i.saldante_id = s.asiento_id OR i.saldado_id = s.asiento_id)), 0);

-- C.5 Anulación: un original anulado a lo sumo una vez y con importe opuesto; todo asiento ORIGINAL tiene su saldo_de_asiento. BASE IMPIDE (UNIQUE anula_uk + trigger).
SELECT m.empresa_id, m.id FROM asiento_de_saldo m JOIN asiento_de_saldo o ON o.id = m.anula_a AND o.empresa_id = m.empresa_id
 WHERE m.importe <> -o.importe OR m.parte_id <> o.parte_id OR m.sentido <> o.sentido OR m.clase <> o.clase;
SELECT a.empresa_id, a.id FROM asiento_de_saldo a
  LEFT JOIN saldo_de_asiento s ON s.asiento_id = a.id AND s.empresa_id = a.empresa_id
 WHERE a.naturaleza = 'ORIGINAL' AND s.asiento_id IS NULL;
-- y un original anulado marcado anulado:
SELECT s.empresa_id, s.asiento_id FROM saldo_de_asiento s
 WHERE s.anulado <> EXISTS (SELECT 1 FROM asiento_de_saldo m WHERE m.anula_a = s.asiento_id AND m.empresa_id = s.empresa_id);

-- C.6 (CC-1) Cargo de venta a cuenta sin ficha HABILITADA, o a una parte sin rol CUSTOMER activo. LA BASE NO LO IMPIDE.
SELECT a.empresa_id, a.id AS asiento_id, a.parte_id, a.importe
  FROM asiento_de_saldo a
  LEFT JOIN cuenta_del_cliente c ON c.empresa_id = a.empresa_id AND c.parte_id = a.parte_id
 WHERE a.clase = 'CARGO_DE_VENTA_A_CUENTA' AND a.naturaleza = 'ORIGINAL'
   AND (c.id IS NULL
        OR NOT EXISTS (SELECT 1 FROM parte_rol r WHERE r.empresa_id = a.empresa_id AND r.parte_id = a.parte_id
                         AND r.rol = 'CUSTOMER' AND r.activo));
-- (estado = SUSPENDIDA HOY no es violación: se suspendió después del cargo. Para el "antes", cruzar con auditoría.)

-- C.6b Ticket cargado a cuenta ⇔ asiento de cargo (cruce ventas/libro, J6: la base no lo ve). LA BASE NO LO IMPIDE.
SELECT t.empresa_id, t.id AS ticket_id, t.total
  FROM ticket t
  LEFT JOIN asiento_de_saldo a ON a.empresa_id = t.empresa_id AND a.origen_tipo = 'ventas.ticket' AND a.origen_id = t.id
                              AND a.origen_orden = 1 AND a.anula_a IS NULL
 WHERE t.cargado_a_parte_id IS NOT NULL AND t.estado IN ('EMITIDO', 'COBRADO')
   AND (a.id IS NULL OR a.importe <> t.total OR a.parte_id <> t.cargado_a_parte_id);
-- Ticket ANULADO con cargo no espejado:
SELECT t.empresa_id, t.id FROM ticket t
  JOIN asiento_de_saldo a ON a.empresa_id = t.empresa_id AND a.origen_tipo = 'ventas.ticket' AND a.origen_id = t.id AND a.anula_a IS NULL
 WHERE t.estado = 'ANULADO'
   AND NOT EXISTS (SELECT 1 FROM asiento_de_saldo m WHERE m.empresa_id = a.empresa_id AND m.anula_a = a.id);
-- Cobranza de ticket a cuenta ⇔ asiento COBRANZA (CC-3):
SELECT c.empresa_id, c.id AS cobranza_id, c.ticket_id
  FROM cobranza_de_ticket c JOIN ticket t ON t.id = c.ticket_id AND t.empresa_id = c.empresa_id
  LEFT JOIN asiento_de_saldo a ON a.empresa_id = c.empresa_id AND a.origen_tipo = 'ventas.cobranza_de_ticket' AND a.origen_id = c.id AND a.anula_a IS NULL
 WHERE t.cargado_a_parte_id IS NOT NULL AND a.id IS NULL;

-- C.7 (CAJ-6) Sesión de caja sin FONDO_INICIAL. LA BASE NO LO IMPIDE.
SELECT s.empresa_id, s.id AS sesion_id, s.fecha_negocio
  FROM sesion_caja s
 WHERE NOT EXISTS (SELECT 1 FROM movimiento_caja m WHERE m.empresa_id = s.empresa_id AND m.sesion_id = s.id AND m.clase = 'FONDO_INICIAL');

-- C.8 (CIE-1) Jornada CERRADA con sesiones de caja sin cerrar. LA BASE NO LO IMPIDE.
SELECT j.empresa_id, j.sucursal_id, j.fecha_negocio, s.id AS sesion_id, s.estado
  FROM jornada_de_sucursal j
  JOIN caja c ON c.empresa_id = j.empresa_id AND c.sucursal_id = j.sucursal_id
  JOIN sesion_caja s ON s.empresa_id = c.empresa_id AND s.caja_id = c.id AND s.fecha_negocio = j.fecha_negocio
 WHERE j.estado = 'CERRADA' AND s.estado <> 'CERRADA';

-- C.9 (CIE-1) Jornada CERRADA con sesiones y sin foto de caja. LA BASE NO LO IMPIDE.
SELECT j.empresa_id, j.sucursal_id, j.fecha_negocio
  FROM jornada_de_sucursal j
 WHERE j.estado = 'CERRADA'
   AND EXISTS (SELECT 1 FROM sesion_caja s JOIN caja c ON c.id = s.caja_id AND c.empresa_id = s.empresa_id
                WHERE s.empresa_id = j.empresa_id AND c.sucursal_id = j.sucursal_id AND s.fecha_negocio = j.fecha_negocio)
   AND NOT EXISTS (SELECT 1 FROM cierre_de_caja_de_jornada k
                    WHERE k.empresa_id = j.empresa_id AND k.sucursal_id = j.sucursal_id AND k.fecha_negocio = j.fecha_negocio);
-- Jornada CERRADA sin ninguna fila de control (puede ser legítimo si ningún módulo aportó): informativa.
SELECT j.empresa_id, j.sucursal_id, j.fecha_negocio FROM jornada_de_sucursal j
 WHERE j.estado = 'CERRADA' AND NOT EXISTS (SELECT 1 FROM control_de_jornada_cerrada c
        WHERE c.empresa_id = j.empresa_id AND c.sucursal_id = j.sucursal_id AND c.fecha_negocio = j.fecha_negocio);

-- C.10 (CC-3) Fecha de negocio del asiento de cargo distinta de la del ticket. LA BASE NO LO IMPIDE (por diseño).
SELECT a.empresa_id, a.id AS asiento_id, a.fecha_negocio AS fecha_libro, t.fecha_negocio AS fecha_ticket
  FROM asiento_de_saldo a JOIN ticket t ON t.id = a.origen_id AND t.empresa_id = a.empresa_id
 WHERE a.origen_tipo = 'ventas.ticket' AND a.anula_a IS NULL AND a.fecha_negocio <> t.fecha_negocio;

-- C.11 Caja diaria: Σ movimiento_caja por sesión y (medio, cuenta) = arqueo_caja.esperado de las sesiones CERRADAS, y ningún movimiento posterior al cierre.
-- BASE IMPIDE (sesion_caja_verificar_cierre + movimiento_caja_validar_alta + solo inserción). Redundante salvo corrupción.
SELECT a.empresa_id, a.sesion_id, a.medio_de_pago_id, a.cuenta_de_cobro_id, a.esperado, coalesce(r.suma, 0) AS suma_real
  FROM arqueo_caja a
  JOIN sesion_caja s ON s.id = a.sesion_id AND s.empresa_id = a.empresa_id AND s.estado = 'CERRADA'
  LEFT JOIN (SELECT empresa_id, sesion_id, medio_de_pago_id, cuenta_de_cobro_id, sum(importe) AS suma
               FROM movimiento_caja GROUP BY 1, 2, 3, 4) r
    ON r.empresa_id = a.empresa_id AND r.sesion_id = a.sesion_id AND r.medio_de_pago_id = a.medio_de_pago_id
   AND r.cuenta_de_cobro_id IS NOT DISTINCT FROM a.cuenta_de_cobro_id
 WHERE a.esperado <> coalesce(r.suma, 0);
SELECT m.empresa_id, m.id FROM movimiento_caja m JOIN sesion_caja s ON s.id = m.sesion_id AND s.empresa_id = m.empresa_id
 WHERE s.estado = 'CERRADA' AND m.registrado_en > s.cerrada_en AND m.clase <> 'FONDO_INICIAL';
-- Efectivo contado = Σ billetes + monedas (BASE IMPIDE):
SELECT a.empresa_id, a.sesion_id FROM arqueo_caja a JOIN medio_de_pago me ON me.id = a.medio_de_pago_id AND me.empresa_id = a.empresa_id AND me.tipo = 'EFECTIVO'
 WHERE a.contado IS DISTINCT FROM coalesce((SELECT sum(b.denominacion::numeric * b.cantidad) FROM arqueo_billete b WHERE b.empresa_id = a.empresa_id AND b.sesion_id = a.sesion_id), 0) + coalesce(a.contado_monedas, 0);

-- C.11b Anulaciones: UNIQUE anula_a y espejo exacto. BASE IMPIDE (movimiento_caja_anula_uk + trigger).
SELECT m.empresa_id, m.id FROM movimiento_caja m JOIN movimiento_caja o ON o.id = m.anula_a AND o.empresa_id = m.empresa_id
 WHERE m.importe <> -o.importe OR m.sesion_id <> o.sesion_id OR m.medio_de_pago_id <> o.medio_de_pago_id
    OR m.cuenta_de_cobro_id IS DISTINCT FROM o.cuenta_de_cobro_id;
-- Todo COBRO tiene su fila en cobro (BASE IMPIDE, trigger diferido) y todo EGRESO_MANUAL no efectivo su salida (BASE IMPIDE):
SELECT m.empresa_id, m.id FROM movimiento_caja m LEFT JOIN cobro c ON c.movimiento_id = m.id AND c.empresa_id = m.empresa_id WHERE m.clase = 'COBRO' AND c.movimiento_id IS NULL;
SELECT m.empresa_id, m.id FROM movimiento_caja m JOIN medio_de_pago d ON d.id = m.medio_de_pago_id AND d.empresa_id = m.empresa_id AND d.tipo <> 'EFECTIVO'
 WHERE m.clase = 'EGRESO_MANUAL' AND NOT EXISTS (SELECT 1 FROM movimiento_de_dinero a WHERE a.empresa_id = m.empresa_id AND a.movimiento_id = m.id AND a.sentido = 'SALIDA');

-- C.12 (CAJ-4) Salidas GASTO_MENOR/OTRO sin rubro (filas viejas por el NOT VALID de 0134) y gasto imputado NETO de anulaciones.
SELECT d.empresa_id, d.id, d.categoria, d.importe FROM movimiento_de_dinero d
 WHERE d.sentido = 'SALIDA' AND d.categoria IN ('GASTO_MENOR', 'OTRO') AND d.rubro_id IS NULL;
-- La base de cualquier informe de gasto por rubro y sucursal tiene que ser esta (egreso no anulado; sucursal = coalesce):
SELECT d.empresa_id, coalesce(d.sucursal_imputada_id, d.sucursal_id) AS sucursal, d.rubro_id,
       date_trunc('month', s.fecha_negocio) AS mes, sum(d.importe) AS gasto
  FROM movimiento_de_dinero d
  JOIN movimiento_caja e ON e.id = d.movimiento_id AND e.empresa_id = d.empresa_id
  JOIN sesion_caja s ON s.id = e.sesion_id AND s.empresa_id = e.empresa_id
 WHERE d.sentido = 'SALIDA' AND d.rubro_id IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM movimiento_caja a WHERE a.empresa_id = d.empresa_id AND a.anula_a = d.movimiento_id AND a.clase = 'ANULACION')
 GROUP BY 1, 2, 3, 4;

-- C.13 Devoluciones no superan lo cobrado de la entrada (BASE IMPIDE por movimiento_de_dinero_devolvible):
SELECT e.empresa_id, e.id, movimiento_de_dinero_devolvible(e.empresa_id, e.id) AS devolvible
  FROM movimiento_de_dinero e WHERE e.sentido = 'ENTRADA' AND movimiento_de_dinero_devolvible(e.empresa_id, e.id) < 0;

-- C.14 (CAJ-5) Sucursal imputada inactiva o distinta de la empresa del acto (la FK compuesta impide lo segundo). LA BASE NO IMPIDE lo primero:
SELECT d.empresa_id, d.id, d.sucursal_imputada_id FROM movimiento_de_dinero d JOIN sucursal su ON su.id = d.sucursal_imputada_id AND su.empresa_id = d.empresa_id WHERE NOT su.activa;

-- C.15 Ninguna fila sin empresa: todas las tablas de mis módulos declaran empresa_id NOT NULL (BASE IMPIDE). Verificación estructural, no de filas:
SELECT table_name FROM information_schema.columns
 WHERE table_schema = 'public' AND column_name = 'empresa_id' AND is_nullable = 'YES';
-- Tablas con dato de empresa sin la columna (excepción conocida: valor_de_lista y clase_de_asiento son GLOBALES):
SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
 WHERE n.nspname = 'public' AND c.relkind = 'r' AND NOT EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attname = 'empresa_id' AND NOT a.attisdropped);

-- C.16 Jornadas y sesiones: sello coherente (BASE IMPIDE). Jornada con una sesión de otra fecha no existe por trigger; solo se deja por completitud:
SELECT s.empresa_id, s.id FROM sesion_caja s
  LEFT JOIN caja c ON c.id = s.caja_id AND c.empresa_id = s.empresa_id
  LEFT JOIN jornada_de_sucursal j ON j.empresa_id = s.empresa_id AND j.sucursal_id = c.sucursal_id AND j.fecha_negocio = s.fecha_negocio
 WHERE j.fecha_negocio IS NULL;

-- C.17 Constraints NOT VALID pendientes (conocido, solo 0134):
SELECT conrelid::regclass AS tabla, conname FROM pg_constraint WHERE NOT convalidated;

-- C.18 Cuenta corriente: ficha única por cliente y estado coherente (BASE IMPIDE: UNIQUE + CHECK suspension_ck):
SELECT empresa_id, parte_id, count(*) FROM cuenta_del_cliente GROUP BY 1, 2 HAVING count(*) > 1;
```

---

## C3. Stock y afines

## (C) INVARIANTES-CONSULTA (barrido 4; solo lectura; no corridas)

Convención: cada consulta devuelve filas solo si hay violación. «Base lo impide» = la consulta es redundante.

C-1 (stock = suma de renglones; el trigger lo garantiza, la consulta lo comprueba por si hubo UPDATE directo del dueño de la base):

```sql
SELECT s.empresa_id, s.deposito_id, s.articulo_id, s.existencia, coalesce(r.suma,0) AS por_renglones
FROM saldo_de_stock s
LEFT JOIN (SELECT empresa_id, deposito_id, articulo_id, sum(cantidad) suma
           FROM renglon_de_movimiento GROUP BY 1,2,3) r USING (empresa_id, deposito_id, articulo_id)
WHERE s.existencia <> coalesce(r.suma,0);
```

Base: la impide con triggers (solo por libro); redundante salvo manipulación del dueño.

C-2 (negativos por fuera del control, ver STK-NEG-1):

```sql
SELECT m.empresa_id, m.clase, m.motivo, r.deposito_id, r.articulo_id, r.cantidad, s.existencia
FROM renglon_de_movimiento r
JOIN movimiento_de_stock m ON m.id=r.movimiento_id AND m.empresa_id=r.empresa_id
JOIN saldo_de_stock s USING (empresa_id, deposito_id, articulo_id)
WHERE s.existencia < 0 AND m.clase IN ('AJUSTE','ANULACION','AJUSTE_POR_CONTEO') AND r.cantidad < 0;
```

Base: no la impide (por diseño).

C-3 (costo: cada renglón con costo):

```sql
SELECT r.empresa_id, r.movimiento_id, r.numero
FROM renglon_de_movimiento r
LEFT JOIN costo_de_renglon c ON c.empresa_id=r.empresa_id AND c.movimiento_id=r.movimiento_id AND c.numero=r.numero
WHERE c.numero IS NULL;
```

Base: no la impide. Atención: los movimientos anteriores a 0031 nacen sin fila ("sin dato"); acotar por fecha o por `registrado_en`.

C-4 (promedio: unidades valorizadas no exceden la existencia):

```sql
SELECT c.empresa_id, c.deposito_id, c.articulo_id, c.cantidad_valorizada, s.existencia
FROM costo_de_articulo c JOIN saldo_de_stock s USING (empresa_id, deposito_id, articulo_id)
WHERE c.cantidad_valorizada > greatest(s.existencia, 0);
```

Base: no la impide.

C-5 (costo congelado de una anulación = costo del renglón original):

```sql
SELECT a.empresa_id, a.id AS anulacion_id, cr.numero
FROM movimiento_de_stock a
JOIN renglon_de_movimiento ra ON ra.movimiento_id=a.id AND ra.empresa_id=a.empresa_id
JOIN renglon_de_movimiento ro ON ro.movimiento_id=a.anula_a AND ro.empresa_id=a.empresa_id
     AND ro.deposito_id=ra.deposito_id AND ro.articulo_id=ra.articulo_id AND ro.composicion_id IS NOT DISTINCT FROM ra.composicion_id
JOIN costo_de_renglon cr  ON cr.empresa_id=ra.empresa_id AND cr.movimiento_id=ra.movimiento_id AND cr.numero=ra.numero
JOIN costo_de_renglon cro ON cro.empresa_id=ro.empresa_id AND cro.movimiento_id=ro.movimiento_id AND cro.numero=ro.numero
WHERE a.clase='ANULACION' AND (cr.estado, cr.costo_unitario) IS DISTINCT FROM (cro.estado, cro.costo_unitario);
```

Base: no la impide.

C-6 (anulación única y espejo; solo comprobación):

```sql
SELECT empresa_id, anula_a, count(*) FROM movimiento_de_stock WHERE anula_a IS NOT NULL GROUP BY 1,2 HAVING count(*) > 1;
```

Base: UNIQUE (empresa_id, anula_a) lo impide (redundante).

C-6b (profundidad de receta hacia arriba): requiere CTE recursivo sobre `componente_de_composicion.compuesto_id` desde cada composición vigente (mayor `numero` por producto y `sucursal_id`); filtrar los que pasan de 5 niveles contando el propio producto. Base: no lo impide hacia arriba.

C-7 (producción: costo cero o orden cerrada sin movimientos):

```sql
SELECT empresa_id, id FROM orden_de_produccion WHERE costo_estado='DEFINITIVO' AND costo_unitario = 0;
SELECT o.empresa_id, o.id FROM orden_de_produccion o
WHERE o.estado='CERRADA' AND (o.movimiento_de_consumo_id IS NULL OR o.movimiento_de_producto_id IS NULL);
```

Base: lo segundo sí (trigger `orden_cierre_sin_consumo/producto`); lo primero no.

C-8 (lote: suma de lotes = saldo; el trigger diferido lo garantiza):

```sql
SELECT s.empresa_id, s.deposito_id, s.articulo_id, s.existencia, l.suma
FROM saldo_de_stock s
JOIN (SELECT empresa_id, deposito_id, articulo_id, sum(existencia) suma FROM saldo_de_lote GROUP BY 1,2,3) l
 USING (empresa_id, deposito_id, articulo_id)
WHERE s.existencia <> l.suma;
```

Base: la impide para artículos con control; redundante.

C-9 (salón: cuenta de mesa abierta sin mesa válida):

```sql
SELECT c.empresa_id, c.id, c.ancla_id
FROM cuenta_consumo c
LEFT JOIN mesa m ON m.id=c.ancla_id AND m.empresa_id=c.empresa_id
WHERE c.estado='ABIERTA' AND c.ancla_tipo='salon.mesa'
  AND (m.id IS NULL OR NOT m.activa OR m.sucursal_id <> c.sucursal_id);
```

Base: no la impide.

C-10 (ocupación coincide con el ancla de la cuenta abierta):

```sql
SELECT o.empresa_id, o.cuenta_id, o.mesa_id, c.ancla_id
FROM ocupacion_de_mesa o JOIN cuenta_consumo c ON c.id=o.cuenta_id AND c.empresa_id=o.empresa_id
WHERE c.estado='ABIERTA' AND c.ancla_tipo='salon.mesa' AND c.ancla_id <> o.mesa_id;
```

Base: no la impide.

C-11 (división: partes y cuentas hijas; el trigger diferido lo garantiza):

```sql
SELECT d.empresa_id, d.id, d.partes, count(p.*) AS hijas
FROM division_de_cuenta d LEFT JOIN parte_de_division p ON p.division_id=d.id AND p.empresa_id=d.empresa_id
GROUP BY 1,2,3 HAVING count(p.*) <> d.partes;
```

Base: la impide (redundante).

C-12 (venta a stock: toda salida por venta tiene su ejemplar; el origen es opaco):

```sql
SELECT m.empresa_id, m.id, m.origen_id
FROM movimiento_de_stock m
LEFT JOIN ticket_ejemplar e ON e.id=m.origen_id AND e.empresa_id=m.empresa_id
WHERE m.origen_tipo='EJEMPLAR_DE_TICKET' AND m.clase='SALIDA' AND e.id IS NULL;
```

Base: no la impide (sin FK en `origen_id`).

C-13 (línea de ticket con control de stock sin salida; solo informativa, depende de qué marca `controla_stock` y de si el ticket está COBRADO):

```sql
SELECT l.empresa_id, el.ejemplar_id, el.linea_cuenta_id
FROM ejemplar_linea el
JOIN linea_cuenta l ON l.id=el.linea_cuenta_id AND l.empresa_id=el.empresa_id
JOIN ticket_ejemplar e ON e.id=el.ejemplar_id AND e.empresa_id=el.empresa_id AND e.tipo='ORIGINAL'
WHERE l.controla_stock
  AND NOT EXISTS (SELECT 1 FROM movimiento_de_stock m WHERE m.empresa_id=e.empresa_id AND m.origen_tipo='EJEMPLAR_DE_TICKET'
                  AND m.origen_id=e.id AND m.clase='SALIDA');
```

Base: no la impide (SOSPECHA de relevancia; ver D).

C-14 (comandas: números de envío sin huecos y una anulación por línea):

```sql
SELECT empresa_id, cuenta_id, count(*) n, max(numero) mx FROM envio_de_comanda GROUP BY 1,2 HAVING count(*) <> max(numero);
```

Base: la impide (trigger `contador_sin_huecos`).

C-15 (catálogo: nada sin empresa, precio sin IVA incluido):

```sql
SELECT 'producto' t, id FROM producto WHERE empresa_id IS NULL
UNION ALL SELECT 'precio_de_venta', id FROM precio_de_venta WHERE empresa_id IS NULL OR NOT iva_incluido;
```

Base: la impide (NOT NULL y CHECK); redundante.

C-16 (producto que se vende sin precio vigente; informe de carga):

```sql
SELECT p.empresa_id, p.id, p.nombre
FROM producto p
WHERE p.se_vende AND p.activo
  AND NOT EXISTS (SELECT 1 FROM precio_de_venta v WHERE v.empresa_id=p.empresa_id AND v.producto_id=p.id AND v.opcion_id IS NULL AND v.precio IS NOT NULL);
```

Base: no la impide; el precio de un producto con variante vive en la opción (ajustar).

C-17 (listas: valores fijos y activos):

```sql
SELECT lista, count(*) FROM valor_de_lista WHERE fija GROUP BY lista HAVING count(*) <> 1;
SELECT id FROM valor_de_lista WHERE fija AND NOT activo;
```

Base: la impide (índice único parcial y `valor_de_lista_fija_ck`).

---

## C4. Ventas y fiscal

# (C) INVARIANTES-CONSULTA (solo lectura; no las corrí)

Todas devuelven FILAS QUE VIOLAN: lo esperado es 0 filas. Se corren como `pedernal_dueno`/con BYPASSRLS, o por empresa fijando el contexto. Nombres de tablas/columnas verificados contra las migraciones citadas. Marca «redundante» si la base ya impide la violación.

```sql
-- C-1  Total de la cuenta = Σ líneas vigentes.   [REDUNDANTE: trigger diferido cuenta_total_cuadra, 0028:415 / 0038:80]
SELECT c.empresa_id, c.id, c.total_provisorio, l.t AS esperado
  FROM cuenta_consumo c
  LEFT JOIN (SELECT empresa_id, cuenta_id, round(sum(coalesce(importe_fijo, precio_unitario * cantidad)), 2) AS t
               FROM linea_cuenta WHERE estado = 'VIGENTE' GROUP BY 1, 2) l
         ON l.empresa_id = c.empresa_id AND l.cuenta_id = c.id
 WHERE c.total_provisorio IS DISTINCT FROM coalesce(l.t, 0);

-- C-1b Ticket = cuenta = ejemplar original = Σ grupos = Σ renglones.   [REDUNDANTE: ticket_validar_alta 0028:603-607 + ejemplar_cuadra]
SELECT t.empresa_id, t.id
  FROM ticket t
  JOIN ticket_ejemplar e ON e.empresa_id = t.empresa_id AND e.ticket_id = t.id AND e.numero_de_ejemplar = 1
  JOIN cuenta_consumo c ON c.empresa_id = t.empresa_id AND c.id = t.cuenta_id
 WHERE t.total <> e.total OR t.total <> c.total_provisorio
    OR e.total <> (SELECT coalesce(sum(g.total), 0) FROM ejemplar_grupo g WHERE g.empresa_id = e.empresa_id AND g.ejemplar_id = e.id)
    OR e.total <> (SELECT coalesce(sum(l.importe), 0) FROM ejemplar_linea l WHERE l.empresa_id = e.empresa_id AND l.ejemplar_id = e.id);

-- C-1c Números de ticket sin huecos por sucursal.   [REDUNDANTE: numerador_sin_huecos 0028:569]
SELECT n.empresa_id, n.sucursal_id, n.ultimo, count(t.id) AS tickets
  FROM numerador_ticket n
  LEFT JOIN ticket t ON t.empresa_id = n.empresa_id AND t.sucursal_id = n.sucursal_id
 GROUP BY n.empresa_id, n.sucursal_id, n.ultimo
HAVING count(t.id) <> n.ultimo OR coalesce(max(t.numero), 0) <> n.ultimo;

-- C-2  VFCP-3: cobros de caja vs aplicaciones vs total del ticket.   [NO redundante: no hay FK ni trigger entre ventas y caja]
--   a) aplicación sin cobro real, o con importe distinto, o cobro de otro origen
SELECT a.empresa_id, a.cobranza_id, a.orden, a.cobro_id, a.importe AS aplicado, m.importe AS en_caja,
       c.origen_tipo, c.origen_id
  FROM aplicacion_de_cobro a
  LEFT JOIN cobro c ON c.empresa_id = a.empresa_id AND c.movimiento_id = a.cobro_id
  LEFT JOIN movimiento_caja m ON m.empresa_id = c.empresa_id AND m.id = c.movimiento_id
 WHERE c.movimiento_id IS NULL
    OR m.importe <> a.importe
    OR c.origen_tipo <> 'ventas.cobranza_de_ticket'
    OR c.origen_id <> a.cobranza_id;
--   b) cobranza cuyos cobros de caja (netos de anulaciones) no suman el total cobrado
SELECT b.empresa_id, b.id AS cobranza_id, t.numero, e.total,
       coalesce(sum(m.importe), 0) AS cobrado_en_caja
  FROM cobranza_de_ticket b
  JOIN ticket t ON t.empresa_id = b.empresa_id AND t.id = b.ticket_id
  JOIN ticket_ejemplar e ON e.empresa_id = b.empresa_id AND e.id = b.ejemplar_id
  LEFT JOIN cobro c ON c.empresa_id = b.empresa_id AND c.origen_tipo = 'ventas.cobranza_de_ticket' AND c.origen_id = b.id
  LEFT JOIN movimiento_caja m ON m.empresa_id = c.empresa_id AND m.id = c.movimiento_id
 WHERE t.estado = 'COBRADO'
 GROUP BY b.empresa_id, b.id, t.numero, e.total
HAVING coalesce(sum(m.importe), 0) <> e.total;
--   c) el cobro es de la sucursal del ticket
SELECT a.empresa_id, a.cobranza_id, t.sucursal_id AS sucursal_ticket, k.sucursal_id AS sucursal_caja
  FROM aplicacion_de_cobro a
  JOIN cobranza_de_ticket b ON b.empresa_id = a.empresa_id AND b.id = a.cobranza_id
  JOIN ticket t ON t.empresa_id = b.empresa_id AND t.id = b.ticket_id
  JOIN movimiento_caja m ON m.empresa_id = a.empresa_id AND m.id = a.cobro_id
  JOIN sesion_caja s ON s.empresa_id = m.empresa_id AND s.id = m.sesion_id
  JOIN caja k ON k.empresa_id = s.empresa_id AND k.id = s.caja_id
 WHERE k.sucursal_id <> t.sucursal_id;

-- C-3  VFCP-2: el comprobante del puntero es del ticket.   [NO redundante]
SELECT d.empresa_id, d.ticket_id, d.comprobante_id,
       e.total AS total_ticket, c.total AS total_comprobante,
       t.sucursal_id AS suc_ticket, c.sucursal_id AS suc_comprobante, c.estado
  FROM documento_de_ticket d
  JOIN ticket t ON t.empresa_id = d.empresa_id AND t.id = d.ticket_id
  JOIN ticket_ejemplar e ON e.empresa_id = d.empresa_id AND e.id = d.ejemplar_id
  JOIN comprobante c ON c.empresa_id = d.empresa_id AND c.id = d.comprobante_id
 WHERE d.vigente
   AND (c.total <> e.total OR c.sucursal_id <> t.sucursal_id
        OR c.origen_tipo NOT IN ('EJEMPLAR_DE_TICKET', 'REEMISION_DE_TICKET')
        OR c.clase <> 'FACTURA');

-- C-4  VFCP-1: tickets facturados en HOMOLOGACION (ambiente de pruebas) que cuentan como facturados.   [NO redundante]
SELECT d.empresa_id, d.ticket_id, c.id AS comprobante_id, c.ambiente, c.estado, p.ambiente AS ambiente_actual_del_pv
  FROM documento_de_ticket d
  JOIN comprobante c ON c.empresa_id = d.empresa_id AND c.id = d.comprobante_id
  JOIN punto_de_venta p ON p.empresa_id = c.empresa_id AND p.id = c.punto_de_venta_id
 WHERE d.vigente AND c.ambiente = 'HOMOLOGACION' AND c.estado IN ('AUTORIZADO','PENDIENTE','EN_VALIDACION','INCIERTO')
   AND p.ambiente = 'PRODUCCION';

-- C-5  VFCP-2: ticket ANULADO cuya factura sigue vigente (no acreditada por completo).   [NO redundante]
SELECT t.empresa_id, t.id AS ticket_id, t.numero, d.comprobante_id, c.estado, c.total,
       coalesce((SELECT sum(n.total) FROM comprobante n
                  WHERE n.empresa_id = c.empresa_id AND n.comprobante_asociado_id = c.id
                    AND n.clase = 'NOTA_CREDITO' AND n.estado = 'AUTORIZADO'), 0) AS acreditado
  FROM ticket t
  JOIN documento_de_ticket d ON d.empresa_id = t.empresa_id AND d.ticket_id = t.id AND d.vigente
  JOIN comprobante c ON c.empresa_id = d.empresa_id AND c.id = d.comprobante_id
 WHERE t.estado = 'ANULADO' AND c.estado NOT IN ('RECHAZADO', 'DESCARTADO')
   AND coalesce((SELECT sum(n.total) FROM comprobante n
                  WHERE n.empresa_id = c.empresa_id AND n.comprobante_asociado_id = c.id
                    AND n.clase = 'NOTA_CREDITO' AND n.estado = 'AUTORIZADO'), 0) < c.total;

-- C-6  VFCP-6: letra vs condición del emisor / del receptor.   [NO redundante]
SELECT id, empresa_id, tipo_comprobante, emisor_condicion_iva, receptor_condicion_iva
  FROM comprobante
 WHERE clase = 'FACTURA'
   AND ((emisor_condicion_iva = 'RESPONSABLE_INSCRIPTO') <> (right(tipo_comprobante, 1) IN ('A', 'B'))
        OR (right(tipo_comprobante, 1) = 'A'
            AND receptor_condicion_iva NOT IN ('RESPONSABLE_INSCRIPTO', 'MONOTRIBUTO',
                                               'MONOTRIBUTISTA_SOCIAL', 'MONOTRIBUTO_TRABAJADOR_INDEPENDIENTE_PROMOVIDO')));
-- C-6b VFCP-14: documento del receptor fuera de la regla del dominio (DNI 6-9 sin ceros; pasaporte solo dígitos 6-9)
SELECT id, empresa_id, receptor_documento_tipo, receptor_documento_numero
  FROM comprobante
 WHERE (receptor_documento_tipo = 'DNI' AND receptor_documento_numero !~ '^[1-9][0-9]{5,8}$')
    OR (receptor_documento_tipo = 'PASAPORTE' AND receptor_documento_numero !~ '^[0-9A-Z]{6,9}$');

-- C-7  VFCP-7: IVA por alícuota = neto × tasa (tolerancia de un centavo por redondeo).   [NO redundante]
SELECT a.empresa_id, a.comprobante_id, a.alicuota, a.neto, a.iva
  FROM comprobante_alicuota a
 WHERE a.alicuota NOT IN ('EXENTO', 'NO_GRAVADO')
   AND abs(a.iva - round(a.neto * a.alicuota::numeric / 100, 2)) > 0.01;

-- C-7b Total = neto + IVA + exento + no gravado; renglones = total; desglose = columnas.   [REDUNDANTE: 0009:180 y comprobante_cuadra]
SELECT c.empresa_id, c.id FROM comprobante c
 WHERE c.total <> c.neto_gravado + c.iva + c.exento + c.no_gravado
    OR c.total <> (SELECT coalesce(sum(l.importe), 0) FROM comprobante_linea l WHERE l.empresa_id = c.empresa_id AND l.comprobante_id = c.id);

-- C-8  VFCP-8: acreditado de NC por encima de la factura (control, no regla).   [NO redundante: decisión D-11]
SELECT f.empresa_id, f.id AS factura_id, f.total, sum(n.total) AS acreditado
  FROM comprobante f
  JOIN comprobante n ON n.empresa_id = f.empresa_id AND n.comprobante_asociado_id = f.id
                    AND n.clase = 'NOTA_CREDITO' AND n.estado IN ('AUTORIZADO', 'PENDIENTE', 'EN_VALIDACION', 'INCIERTO')
 GROUP BY f.empresa_id, f.id, f.total
HAVING sum(n.total) > f.total;

-- C-9  VFCP-9: tickets ANULADOS con cobro en caja sin devolución que lo compense.   [NO redundante]
SELECT t.empresa_id, t.id AS ticket_id, t.numero, t.fecha_negocio, b.id AS cobranza_id,
       cobrado.neto AS cobrado_neto, coalesce(dev.devuelto, 0) AS devuelto
  FROM ticket t
  JOIN cobranza_de_ticket b ON b.empresa_id = t.empresa_id AND b.ticket_id = t.id
  CROSS JOIN LATERAL (SELECT coalesce(sum(m.importe), 0) AS neto
                        FROM cobro c JOIN movimiento_caja m ON m.empresa_id = c.empresa_id AND m.id = c.movimiento_id
                       WHERE c.empresa_id = b.empresa_id AND c.origen_tipo = 'ventas.cobranza_de_ticket' AND c.origen_id = b.id) cobrado
  LEFT JOIN LATERAL (SELECT sum(d.importe) AS devuelto
                       FROM movimiento_de_dinero d
                      WHERE d.empresa_id = b.empresa_id AND d.devuelve_origen_tipo = 'ventas.cobranza_de_ticket'
                        AND d.devuelve_origen_id = b.id
                        AND NOT EXISTS (SELECT 1 FROM movimiento_caja a WHERE a.empresa_id = d.empresa_id
                                           AND a.anula_a = d.movimiento_id AND a.clase = 'ANULACION')) dev ON true
 WHERE t.estado = 'ANULADO' AND cobrado.neto > coalesce(dev.devuelto, 0);

-- C-10 VFCP-19: ticket cargado a una parte sin su cargo en el libro / parte que no es cliente activo.
--      (el nombre exacto de las tablas del libro está en el módulo cuenta_corriente / saldos_de_partes: NO verificado; completar allí)
SELECT t.empresa_id, t.id AS ticket_id, t.cargado_a_parte_id, p.estado, r.activo AS es_cliente
  FROM ticket t
  JOIN parte p ON p.empresa_id = t.empresa_id AND p.id = t.cargado_a_parte_id
  LEFT JOIN parte_rol r ON r.empresa_id = p.empresa_id AND r.parte_id = p.id AND r.rol = 'CUSTOMER'
 WHERE t.cargado_a_parte_id IS NOT NULL AND (p.estado <> 'ACTIVA' OR r.activo IS NOT TRUE);

-- C-11 VFCP-13: parte anonimizada con cuenta habilitada o ticket a cuenta emitido/sin saldar.
SELECT p.empresa_id, p.id, 'cuenta_del_cliente' AS motivo
  FROM parte p JOIN cuenta_del_cliente c ON c.empresa_id = p.empresa_id AND c.parte_id = p.id
 WHERE p.estado = 'ANONIMIZADA' AND c.estado = 'HABILITADA'
UNION ALL
SELECT p.empresa_id, p.id, 'ticket_a_cuenta'
  FROM parte p JOIN ticket t ON t.empresa_id = p.empresa_id AND t.cargado_a_parte_id = p.id AND t.estado = 'EMITIDO'
 WHERE p.estado = 'ANONIMIZADA';

-- C-12 VFCP-19: ticket vigente con líneas que controlan stock sin su salida de stock (ni anulación si está ANULADO).
SELECT t.empresa_id, t.id AS ticket_id, t.numero, t.estado
  FROM ticket t
  JOIN ticket_ejemplar e ON e.empresa_id = t.empresa_id AND e.ticket_id = t.id AND e.numero_de_ejemplar = 1
 WHERE t.estado <> 'CORTESIA'
   AND EXISTS (SELECT 1 FROM ejemplar_linea el JOIN linea_cuenta l ON l.empresa_id = el.empresa_id AND l.id = el.linea_cuenta_id
                WHERE el.empresa_id = e.empresa_id AND el.ejemplar_id = e.id AND l.controla_stock)
   AND NOT EXISTS (SELECT 1 FROM movimiento_de_stock s
                    WHERE s.empresa_id = t.empresa_id AND s.clase = 'SALIDA'
                      AND s.origen_tipo = 'EJEMPLAR_DE_TICKET' AND s.origen_id = e.id);

-- C-13 Una anulación por ejemplar y UNIQUE de anula_a / un ticket ANULADO tiene su ejemplar ANULACION y su registro.   [REDUNDANTE en parte: 0028:666-669 y 0028:352-354]
SELECT t.empresa_id, t.id FROM ticket t
 WHERE t.estado = 'ANULADO'
   AND (NOT EXISTS (SELECT 1 FROM ticket_ejemplar e WHERE e.empresa_id = t.empresa_id AND e.ticket_id = t.id AND e.tipo = 'ANULACION')
     OR NOT EXISTS (SELECT 1 FROM ticket_correccion k WHERE k.empresa_id = t.empresa_id AND k.ticket_id = t.id AND k.tipo = 'ANULACION'));

-- C-14 Series de comprobantes: último número consistente con lo autorizado (puede saltar hacia adelante tras BLOQUEADA→LIBRE).   [parcial: comprobante_verificar_serie 0009:700+]
SELECT s.empresa_id, s.punto_de_venta_id, s.tipo_comprobante, s.ambiente, s.ultimo_numero, max(c.numero) AS maximo_autorizado
  FROM serie_comprobante s
  LEFT JOIN comprobante c ON c.empresa_id = s.empresa_id AND c.punto_de_venta_id = s.punto_de_venta_id
                         AND c.tipo_comprobante = s.tipo_comprobante AND c.ambiente = s.ambiente AND c.numero IS NOT NULL
 GROUP BY 1, 2, 3, 4, 5
HAVING s.ultimo_numero < coalesce(max(c.numero), 0);
-- huecos de numeración autorizada (esperado: ninguno salvo saltos documentados por BLOQUEADA→LIBRE)
SELECT c.empresa_id, c.punto_de_venta_id, c.tipo_comprobante, c.ambiente, c.numero
  FROM comprobante c
 WHERE c.numero IS NOT NULL AND c.numero > 1
   AND NOT EXISTS (SELECT 1 FROM comprobante p WHERE p.empresa_id = c.empresa_id AND p.punto_de_venta_id = c.punto_de_venta_id
                      AND p.tipo_comprobante = c.tipo_comprobante AND p.ambiente = c.ambiente AND p.numero = c.numero - 1);

-- C-15 UNIQUE de anulación: dos NC totales sobre la misma factura, sin importe parcial (para revisar a mano).   [NO redundante]
SELECT n.empresa_id, n.comprobante_asociado_id, count(*) AS notas, sum(n.total) AS acreditado
  FROM comprobante n WHERE n.clase = 'NOTA_CREDITO' AND n.estado = 'AUTORIZADO'
 GROUP BY 1, 2 HAVING count(*) > 1;

-- C-16 Fila sin empresa / sucursal ajena en tablas con ambas columnas (esperado 0: NOT NULL + FK compuesta).   [REDUNDANTE]
SELECT 'ticket' AS tabla, t.id FROM ticket t LEFT JOIN sucursal s ON s.id = t.sucursal_id AND s.empresa_id = t.empresa_id WHERE s.id IS NULL
UNION ALL
SELECT 'comprobante', c.id FROM comprobante c
  LEFT JOIN punto_de_venta p ON p.id = c.punto_de_venta_id AND p.empresa_id = c.empresa_id
 WHERE c.sucursal_id IS NULL OR p.id IS NULL;     -- 0016: NOT NULL emulado con trigger diferido

-- C-17 Receptor del comprobante vs parte (sin FK por ADR-014): parte inexistente o de otra empresa.
SELECT c.empresa_id, c.id, c.receptor_parte_id
  FROM comprobante c LEFT JOIN parte p ON p.id = c.receptor_parte_id AND p.empresa_id = c.empresa_id
 WHERE c.receptor_parte_id IS NOT NULL AND p.id IS NULL;

-- C-18 Portal: tarjetas con el mismo orden / zonas solapadas (cosmético).
SELECT empresa_id, portal_id, orden, count(*) FROM portal_tarjeta GROUP BY 1, 2, 3 HAVING count(*) > 1;
SELECT a.empresa_id, a.portal_id, a.sucursal_id, b.sucursal_id AS con
  FROM portal_zona a JOIN portal_zona b ON b.empresa_id = a.empresa_id AND b.portal_id = a.portal_id AND b.id > a.id
 WHERE a.x < b.x + b.ancho AND b.x < a.x + a.ancho AND a.y < b.y + b.alto AND b.y < a.y + a.alto;

-- C-19 Clientes: documento duplicado entre partes de una empresa.   [REDUNDANTE: parte_documento_uk 0034:154]
SELECT empresa_id, documento_normalizado, count(*) FROM parte WHERE documento_normalizado IS NOT NULL GROUP BY 1, 2 HAVING count(*) > 1;
```

Nota C-6: la lista de condiciones que admiten letra A (`RESPONSABLE_INSCRIPTO`, `MONOTRIBUTO`, `MONOTRIBUTISTA_SOCIAL`, `MONOTRIBUTO_TRABAJADOR_INDEPENDIENTE_PROMOVIDO`) la saqué del comentario de `letra-de-comprobante.ts:13-15`; confirmar contra `CONDICIONES_QUE_ADMITEN_A` en `condicion-iva-receptor.ts` antes de usarla como regla.

---

## C5. Identidad, empresas, planes

## (C) Invariantes-consulta (solo lectura, no corridas)

Todas contra tablas y columnas verificadas en migraciones/. Se corren con un rol que evade RLS (dueño); un resultado distinto de 0 filas es violación, salvo que se indique. "Redundante" = la base ya lo impide para filas nuevas, la consulta sirve para datos viejos o para cambios hechos por el dueño.

```sql
-- C-1 Un solo gerente activo por empresa, y al menos uno en empresas activas.
--     (a) redundante: membresia_gerente_uk (0002:189). (b) NO la impone la base.
SELECT e.id FROM empresa e
 WHERE e.estado = 'ACTIVE'
   AND NOT EXISTS (SELECT 1 FROM membresia m WHERE m.empresa_id = e.id AND m.rol = 'GERENTE' AND m.activo);

-- C-2 Rol y rol_propio_id coherentes y del mismo empresa (redundante: membresia_rol_propio_ck + fkey, 0097).
SELECT m.empresa_id, m.persona_id FROM membresia m
  LEFT JOIN rol_de_empresa r ON r.id = m.rol_propio_id AND r.empresa_id = m.empresa_id
 WHERE (m.rol = 'PROPIO') <> (m.rol_propio_id IS NOT NULL) OR (m.rol_propio_id IS NOT NULL AND r.id IS NULL);

-- C-3 Membresías activas apuntando a un rol propio archivado (NO lo impide la base: ver H4).
SELECT m.empresa_id, m.persona_id, m.activo, r.id AS rol_id
  FROM membresia m JOIN rol_de_empresa r ON r.id = m.rol_propio_id AND r.empresa_id = m.empresa_id
 WHERE NOT r.activo;                       -- activo = true es grave; false = el caso de H4

-- C-4 Asignaciones de sucursal activas de personas con membresía apagada (la base no las apaga en cascada).
SELECT a.empresa_id, a.persona_id, a.sucursal_id
  FROM asignacion_sucursal a JOIN membresia m USING (empresa_id, persona_id)
 WHERE a.activa AND NOT m.activo;
-- (desactivarUsuario las apaga por caso de uso; esto detecta datos viejos o cambios manuales).

-- C-5 Empresas activas sin ninguna sucursal activa (redundante: trigger de 0005:147-174).
SELECT e.id FROM empresa e WHERE e.estado = 'ACTIVE'
   AND NOT EXISTS (SELECT 1 FROM sucursal s WHERE s.empresa_id = e.id AND s.activa);

-- C-6 Empresa de un tenant distinto del de su plan o ajuste (ajuste con empresa de otro tenant: trigger 0007:903; redundante).
SELECT a.id FROM ajuste_de_perilla a JOIN empresa e ON e.id = a.empresa_id WHERE e.tenant_id <> a.tenant_id;

-- C-7 Tenants sin plan asignado: los módulos no obligatorios quedan en solo lectura (no es violación de la base).
SELECT t.id FROM tenant t WHERE NOT EXISTS (SELECT 1 FROM plan_de_tenant p WHERE p.tenant_id = t.id);

-- C-8 Dominios ACTIVOS cuyo dueño-empresa pertenece a un tenant de otra marca (redundante: dominio_validar_alta fija marca_id).
SELECT d.id FROM dominio d
  JOIN empresa e ON e.id = d.duenio_empresa_id JOIN tenant t ON t.id = e.tenant_id
 WHERE d.marca_id <> t.marca_id;

-- C-9 Personas apagadas con rol PROPIO: candidatos a quedar sin camino de reactivación (H4).
SELECT m.empresa_id, m.persona_id, p.email
  FROM membresia m JOIN persona p ON p.id = m.persona_id
 WHERE NOT m.activo AND m.rol = 'PROPIO';

-- C-10 Módulos de planes y de empresas que el catálogo de código no conoce (H7). :modulos = lista de claves de CATALOGO_DE_MODULOS.
SELECT 'plan' AS donde, v.id::text, x AS modulo FROM version_de_plan v, unnest(v.modulos) AS x WHERE x <> ALL (:modulos::text[])
UNION ALL
SELECT 'empresa', m.empresa_id::text, m.modulo FROM modulo_de_empresa m WHERE m.activo AND m.modulo <> ALL (:modulos::text[]);

-- C-11 Perillas de planes y ajustes cuya clave no está en el catálogo de código o cuyo tipo no coincide. :perillas = claves de CATALOGO_DE_PERILLAS.
SELECT v.id::text AS version_de_plan, k AS perilla FROM version_de_plan v, jsonb_object_keys(v.perillas) AS k WHERE k <> ALL (:perillas::text[])
UNION ALL
SELECT a.tenant_id::text, a.perilla FROM ajuste_de_perilla a WHERE a.perilla <> ALL (:perillas::text[]);
-- (el tipo INTERRUPTOR/LIMITE vs el valor se compara mejor en código: valor 'ILIMITADO' en un interruptor no lo ve el SQL).

-- C-12 Administradores de plataforma activos con membresía (H1). La base NO lo impide para membresías nuevas.
SELECT a.id, a.email FROM admin_plataforma a
  JOIN persona p ON p.email = a.email
 WHERE a.activo AND (EXISTS (SELECT 1 FROM membresia m WHERE m.persona_id = p.id)
                  OR EXISTS (SELECT 1 FROM membresia_tenant mt WHERE mt.persona_id = p.id));
-- Y invitaciones pendientes dirigidas a su email:
SELECT i.id, i.email FROM invitacion i JOIN admin_plataforma a ON a.email = i.email AND a.activo WHERE i.estado = 'PENDIENTE';

-- C-13 Persona vinculada a un usuario de autenticación inexistente o con email distinto (NO hay FK entre esquemas: 0010).
SELECT p.id, p.email FROM persona p
  LEFT JOIN autenticacion."user" u ON u.id = p.usuario_auth_id
 WHERE p.usuario_auth_id IS NOT NULL AND (u.id IS NULL OR lower(u.email) <> p.email);

-- C-14 Invitaciones aceptadas sin membresía correspondiente, o membresías cuyo rol difiere del invitado.
SELECT ie.invitacion_id, ie.empresa_id FROM invitacion_empresa ie
  JOIN invitacion i ON i.id = ie.invitacion_id AND i.estado = 'ACEPTADA'
  LEFT JOIN membresia m ON m.empresa_id = ie.empresa_id AND m.persona_id = i.aceptada_por
 WHERE m.persona_id IS NULL OR (m.rol <> ie.rol AND m.rol <> 'PROPIO' AND m.invitacion_id = ie.invitacion_id);

-- C-15 Plan vigente de cada tenant con su versión (diagnóstico de "habilitados"): vigente = mayor numero entre las ya empezadas.
SELECT DISTINCT ON (p.tenant_id) p.tenant_id, p.numero, p.version_de_plan_id, p.vigente_desde
  FROM plan_de_tenant p WHERE p.vigente_desde <= now() ORDER BY p.tenant_id, p.numero DESC;

-- C-16 Traspasos aceptados: el entrante debe haber sido gerente en el momento de aceptar (redundante: traspaso_gerencia_verificar_aceptado, 0005:378).
--      Tras un traspaso posterior ya no será el gerente vigente, así que esta consulta se mira sobre el ÚLTIMO traspaso aceptado de cada empresa.
SELECT DISTINCT ON (t.empresa_id) t.empresa_id, t.id, t.entrante_persona_id
  FROM traspaso_gerencia t WHERE t.estado = 'ACEPTADO' ORDER BY t.empresa_id, t.resuelto_en DESC;
-- y cruzar a mano con: membresia (empresa_id, persona_id) WHERE rol = 'GERENTE' AND activo.

-- C-17 Ninguna tabla de negocio sin empresa o sin RLS forzada (catálogo; esquema public).
SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
 WHERE n.nspname = 'public' AND c.relkind IN ('r','p') AND NOT c.relforcerowsecurity;       -- debe estar vacío
SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'empresa_id' AND NOT a.attisdropped
 WHERE n.nspname = 'public' AND c.relkind = 'r' AND NOT a.attnotnull;                         -- empresa_id nullable: revisar una por una (trabajo, auditoria_acceso_grupo, ...)
SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
 WHERE n.nspname = 'public' AND p.prosecdef;                                                  -- SECURITY DEFINER: la lista debe ser la que se espera (0001 afirma que es una sola; migraciones posteriores mencionan el término, revisar)

-- C-18 Políticas de escritura del rol app sin `empresa_operable` (la única esperada: referencia_de_error_app_alta).
SELECT polrelid::regclass, polname FROM pg_policy
 WHERE polcmd IN ('a','w','*') AND polroles::regrole[]::text[] @> ARRAY['pedernal_app']
   AND coalesce(pg_get_expr(polwithcheck, polrelid), '') NOT LIKE '%empresa_operable%'
   AND coalesce(pg_get_expr(polqual, polrelid), '') NOT LIKE '%empresa_operable%';

-- C-19 Acciones guardadas en roles propios/plantillas que ya no existen en el catálogo del código (se filtran al leer; sirve para limpiar). :acciones = claves del catálogo.
SELECT v.rol_id, a FROM version_de_rol v, unnest(v.acciones) a WHERE a <> ALL (:acciones::text[]);
SELECT v.clave, a FROM version_de_plantilla v, unnest(v.acciones) a WHERE a <> ALL (:acciones::text[]);

-- C-20 Versión vigente de cada rol propio respeta los pisos hoy (redundante para filas nuevas: trigger; sirve si se agregó un piso después).
SELECT DISTINCT ON (v.empresa_id, v.rol_id) v.empresa_id, v.rol_id, incumplimiento_de_pisos(v.acciones) AS falla
  FROM version_de_rol v ORDER BY v.empresa_id, v.rol_id, v.numero DESC;   -- falla <> '' es violación

-- C-21 Empresas activas de tenants suspendidos (la base deja la empresa ACTIVE; empresa_operable ya las trata como no operables).
SELECT e.id FROM empresa e JOIN tenant t ON t.id = e.tenant_id WHERE e.estado = 'ACTIVE' AND t.estado <> 'ACTIVE';
```

---

## C6. Base (aplicadas sin error de columna en Postgres 16 vacío)

## (C) Invariantes-consulta (solo lectura)

Las 18 consultas corrieron sin error de sintaxis ni de columna contra el esquema aplicado (vacío). Archivo completo: /tmp/pgt/inv.sql (no versionado). Para cada una: ¿ya lo impide la base?

```sql
-- I0 (estructural) restricciones sin validar
select conrelid::regclass, conname, pg_get_constraintdef(oid) from pg_constraint where not convalidated;

-- I0b (estructural) tablas sin RLS / con RLS sin FORCE
select c.relname, c.relrowsecurity, c.relforcerowsecurity
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relkind='r' and not (c.relrowsecurity and c.relforcerowsecurity);

-- I0c (estructural) columnas empresa_id nullable
select table_name from information_schema.columns
where table_schema='public' and column_name='empresa_id' and is_nullable='YES';

-- I0d (estructural) numeric sin ningún CHECK que lo mencione
with num as (select table_name t, column_name c from information_schema.columns where table_schema='public' and data_type='numeric'),
ck as (select conrelid::regclass::text t, pg_get_constraintdef(oid) d from pg_constraint where contype='c')
select n.t, n.c from num n where not exists (select 1 from ck where ck.t=n.t and ck.d ~ ('\m'||n.c||'\M'));
```

| #   | Invariante                                                                                        | Consulta                                                                                                                                                                                                                                                                                                                                                                                                                                                    | ¿La base ya lo impide?                                                                                                                                                                                                                     |
| --- | ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| I1  | `saldo_de_parte.saldo` = suma de `asiento_de_saldo.importe` por (empresa, parte, sentido, moneda) | `select a.empresa_id,a.parte_id,a.sentido,a.moneda,sum(a.importe) esperado, s.saldo from asiento_de_saldo a left join saldo_de_parte s using (empresa_id,parte_id,sentido,moneda) group by a.empresa_id,a.parte_id,a.sentido,a.moneda,s.saldo having s.saldo is distinct from sum(a.importe);`                                                                                                                                                              | Sí por construcción (el trigger `asiento_de_saldo_aplicar` actualiza el saldo en la misma transacción, 0092:350-360, y `saldo_de_parte_guardia` impide UPDATE directo). Consulta redundante salvo contra datos viejos.                     |
| I2  | `saldo_de_stock.existencia` = suma de `renglon_de_movimiento.cantidad`                            | `select r.empresa_id,r.deposito_id,r.articulo_id,sum(r.cantidad) esperado,s.existencia from renglon_de_movimiento r left join saldo_de_stock s using (empresa_id,deposito_id,articulo_id) group by 1,2,3,s.existencia having s.existencia is distinct from sum(r.cantidad);`                                                                                                                                                                                | Sí (0030:695 y `saldo_de_stock_solo_por_movimientos`). Redundante.                                                                                                                                                                         |
| I3  | existencia por (depósito, artículo) = suma de sus lotes                                           | `select s.empresa_id,s.deposito_id,s.articulo_id,s.existencia,sum(l.existencia) lotes from saldo_de_stock s join saldo_de_lote l using (empresa_id,deposito_id,articulo_id) group by 1,2,3,s.existencia having s.existencia <> sum(l.existencia);`                                                                                                                                                                                                          | Sí (`saldo_de_lote_cierra_con_el_nucleo`). Redundante.                                                                                                                                                                                     |
| I4a | `tributos_total` = suma de tributos                                                               | `select c.id from comprobante_de_proveedor c left join (select empresa_id,comprobante_id,sum(importe) t from tributo_de_comprobante group by 1,2) t on t.empresa_id=c.empresa_id and t.comprobante_id=c.id where c.tributos_total <> coalesce(t.t,0);`                                                                                                                                                                                                      | **NO** (H-BASE-02). Esta consulta SÍ sirve.                                                                                                                                                                                                |
| I4b | `neto_gravado` e `iva` = desglose por alícuota                                                    | `select c.id from comprobante_de_proveedor c left join (select empresa_id,comprobante_id,sum(neto) n,sum(iva) i from importe_por_alicuota where alicuota not in ('NO_GRAVADO','EXENTO') group by 1,2) a on a.empresa_id=c.empresa_id and a.comprobante_id=c.id where c.clase<>'SIN_COMPROBANTE' and (c.neto_gravado <> coalesce(a.n,0) or c.iva <> coalesce(a.i,0));`                                                                                       | **NO**. Sirve. (Ajustar el filtro de alícuota si `neto_gravado` incluye alícuota 0.)                                                                                                                                                       |
| I5  | imputación de gasto suma 100                                                                      | `select empresa_id,comprobante_id,sum(porcentaje) from imputacion_de_comprobante group by 1,2 having sum(porcentaje)<>100;`                                                                                                                                                                                                                                                                                                                                 | Sí (CONSTRAINT TRIGGER diferido, 0129:233). Redundante.                                                                                                                                                                                    |
| I6  | distribución de un asiento = su importe                                                           | `select a.id from asiento_de_saldo a join distribucion_de_asiento d on d.asiento_id=a.id and d.empresa_id=a.empresa_id group by a.id,a.importe having sum(d.importe)<>a.importe;`                                                                                                                                                                                                                                                                           | Sí (`distribucion_de_asiento_cuadre`). Redundante.                                                                                                                                                                                         |
| I7a | espejo invierte el importe del original                                                           | `select e.id from asiento_de_saldo e join asiento_de_saldo o on o.id=e.anula_a and o.empresa_id=e.empresa_id where e.importe <> -o.importe;`                                                                                                                                                                                                                                                                                                                | Sí (`asiento_de_saldo_espejo_invalido`, 0092:340). Redundante.                                                                                                                                                                             |
| I7b | anulación única por movimiento de stock                                                           | `select empresa_id,anula_a,count(*) from movimiento_de_stock where anula_a is not null group by 1,2 having count(*)>1;`                                                                                                                                                                                                                                                                                                                                     | Sí (`movimiento_de_stock_anula_a_uk`). Redundante.                                                                                                                                                                                         |
| I8  | anulación de stock invierte cada renglón del original                                             | `select e.id from movimiento_de_stock e join movimiento_de_stock o on o.id=e.anula_a and o.empresa_id=e.empresa_id join renglon_de_movimiento re on re.movimiento_id=e.id and re.empresa_id=e.empresa_id left join renglon_de_movimiento ro on ro.movimiento_id=o.id and ro.empresa_id=o.empresa_id and ro.deposito_id=re.deposito_id and ro.articulo_id=re.articulo_id group by e.id having coalesce(sum(re.cantidad),0)+coalesce(sum(ro.cantidad),0)<>0;` | Parcial: `movimiento_de_stock_coherente_del_movimiento` (trigger) cubre la forma; no verifiqué que compare cantidad por renglón. SOSPECHA de brecha; la consulta sirve.                                                                    |
| I9  | salidas GASTO_MENOR/OTRO sin rubro                                                                | `select id,categoria,registrado_en from movimiento_de_dinero where categoria in ('GASTO_MENOR','OTRO') and rubro_id is null;`                                                                                                                                                                                                                                                                                                                               | No para lo viejo (la NOT VALID no revisa lo guardado antes de 0134); sí para lo nuevo. Sirve para contar el pasivo de H-BASE-01.                                                                                                           |
| I10 | todo `movimiento_de_dinero` tiene su `movimiento_caja` (salidas)                                  | `select m.id from movimiento_de_dinero m left join movimiento_caja c on c.empresa_id=m.empresa_id and c.id=m.movimiento_id where m.sentido='SALIDA' and c.id is null;`                                                                                                                                                                                                                                                                                      | Sí (`movimiento_caja_egreso_con_acto` + `movimiento_de_dinero_cuadre`). Redundante. (En el archivo /tmp/pgt/inv.sql quedó sin el filtro `sentido='SALIDA'`; las ENTRADAS tienen `movimiento_id` nulo por `movimiento_de_dinero_forma_ck`.) |
| I11 | caja por sesión y medio = suma de movimientos                                                     | `select sesion_id,medio_de_pago_id,cuenta_de_cobro_id,sum(case when clase='ANULACION' then -importe else importe end) from movimiento_caja group by 1,2,3;`                                                                                                                                                                                                                                                                                                 | No hay columna de saldo para comparar: es un cálculo, no un invariante. El arqueo compara contra `arqueo_caja.esperado` (que tampoco tiene CHECK): ver H-BASE-05.                                                                          |
| I12 | un solo pago VIGENTE por comprobante                                                              | `select empresa_id,comprobante_id,count(*) from pago_de_comprobante where estado='VIGENTE' group by 1,2 having count(*)>1;`                                                                                                                                                                                                                                                                                                                                 | Sí (`pago_vigente_uk`). Redundante.                                                                                                                                                                                                        |
| I13 | `saldo_de_asiento.importe_imputado` = suma de imputaciones                                        | `select s.asiento_id from saldo_de_asiento s left join (select empresa_id,saldado_id,sum(importe) t from imputacion_de_saldo group by 1,2) i on i.empresa_id=s.empresa_id and i.saldado_id=s.asiento_id where s.importe_imputado <> coalesce(i.t,0);`                                                                                                                                                                                                       | Sí por disparadores (`saldo_de_asiento_guardia`). Redundante salvo datos viejos. (No consideré imputaciones deshechas: ajustar si se modelan.)                                                                                             |
| I14 | ninguna fila sin empresa en tablas de negocio                                                     | `select 'trabajo',count(*) from trabajo where empresa_id is null;`                                                                                                                                                                                                                                                                                                                                                                                          | Sí en 164 de las 168 tablas con `empresa_id` (NOT NULL); las 4 nullable son de plataforma/grupo.                                                                                                                                           |
| I15 | `cantidad_valorizada` ≤ existencia                                                                | `select c.* from costo_de_articulo c join saldo_de_stock s using (empresa_id,deposito_id,articulo_id) where c.cantidad_valorizada > greatest(s.existencia,0);`                                                                                                                                                                                                                                                                                              | **NO** (H-BASE-03). Sirve. (La existencia puede ser negativa por diseño.)                                                                                                                                                                  |
| I16 | tributos por tipo (cuánto cae en `PERCEPCION_SIN_CLASIFICAR`)                                     | `select tipo,count(*),sum(importe) from tributo_de_comprobante group by 1;`                                                                                                                                                                                                                                                                                                                                                                                 | Informativa (PERCEP-1): mide cuánto se cargó sin clasificar.                                                                                                                                                                               |
| I17 | duplicado fiscal de compra                                                                        | `select empresa_id,proveedor_id,tipo,punto_de_venta,numero,count(*) from comprobante_de_proveedor where estado<>'ANULADO' and tipo is not null group by 1,2,3,4,5 having count(*)>1;`                                                                                                                                                                                                                                                                       | Sí (`cp_duplicado_uk`). Ojo: la unicidad es por `proveedor_id` (parte), no por CUIT; `parte_documento_uk (empresa_id, documento_normalizado)` evita partes duplicadas por documento, así que alcanza.                                      |
| I18 | `periodo` dentro de una ventana razonable de `fecha_del_comprobante`                              | `select id,fecha_del_comprobante,periodo from comprobante_de_proveedor where periodo is not null and fecha_del_comprobante is not null and (periodo > date_trunc('month',now())::date or periodo < (fecha_del_comprobante - interval '24 months'));`                                                                                                                                                                                                        | **NO** en la base: `cp_periodo_ck` solo exige que sea día 1 del mes (ventana de período solo en servidor, PERIODO-1b ya conocida). La consulta del archivo local es laxa; la de esta tabla es la propuesta.                                |

---

## C7. Pantallas

## (C) Invariantes-consulta (solo lectura, no corridas)

Tablas y columnas verificadas en migraciones/0037, 0066, 0129. Marco: ¿la base ya lo impide?

- **C-1 Total calculado (la base ya lo impide por `cp_total_ck`; redundante):**
  `SELECT id FROM comprobante_de_proveedor WHERE total_calculado <> neto_gravado + no_gravado + exento + iva + tributos_total;`
- **C-2 Cabecera = detalle (la base ya lo valida con triggers `tributo_cabecera` y similares; redundante, útil para base vieja):**
  `SELECT c.id FROM comprobante_de_proveedor c LEFT JOIN (SELECT comprobante_id, sum(neto) n, sum(iva) i FROM importe_por_alicuota GROUP BY 1) a ON a.comprobante_id=c.id WHERE c.nivel<>'GASTO' AND (c.iva <> coalesce(a.i,0));`
  (no verifiqué si `neto_gravado` incluye el neto de EXENTO/NO_GRAVADO; revisar antes de usarla).
- **C-3 Total del papel vs. calculado (la base NO lo impide; es PAN-05):**
  `SELECT id, total_segun_factura, total_calculado, total_segun_factura-total_calculado AS dif FROM comprobante_de_proveedor WHERE estado='REGISTRADO' AND abs(total_segun_factura-total_calculado) > 0.01 ORDER BY abs(total_segun_factura-total_calculado) DESC;`
- **C-4 Tributos sin clasificar (la base NO lo impide; cuenta PERCEP-1/PAN-02):**
  `SELECT tipo, count(*), sum(importe), count(descripcion), count(base_imponible), count(alicuota) FROM tributo_de_comprobante GROUP BY tipo;`
- **C-5 Órdenes PEDIDA con todo recibido, o sin movimiento (PAN-07):**
  `SELECT o.id, o.numero, o.estado FROM orden_de_compra o WHERE o.estado='PEDIDA' AND NOT EXISTS (SELECT 1 FROM saldo_de_linea_de_orden s WHERE s.orden_id=o.id AND s.empresa_id=o.empresa_id AND s.pendiente>0);`
  (el nombre de la columna de saldo de `saldo_de_linea_de_orden` no lo verifiqué; abrir 0066:103 antes de correrla).
- **C-6 Comprobantes que la exportación omite (PAN-04):**
  `SELECT c.nivel, c.naturaleza, c.clase, count(*) FROM comprobante_de_proveedor c WHERE c.estado='REGISTRADO' AND NOT EXISTS (SELECT 1 FROM linea_de_comprobante l JOIN recepcion r ON r.id=l.recepcion_id AND r.empresa_id=l.empresa_id WHERE l.comprobante_id=c.id AND l.empresa_id=c.empresa_id AND r.estado='CONFIRMADA' AND r.nivel IN ('COMPRA_SIMPLE','CON_COMPROBANTE')) GROUP BY 1,2,3;`
- **C-7 Imputación de gasto suma 100 (la base ya lo impide con trigger diferido; redundante):**
  `SELECT comprobante_id, sum(porcentaje) FROM imputacion_de_comprobante GROUP BY 1 HAVING sum(porcentaje) <> 100.00;`
- **C-8 Alícuotas usadas fuera de las 5 que ofrece la pantalla (PAN-01; sirve para saber si ya hay datos por API):**
  `SELECT alicuota, count(*) FROM importe_por_alicuota WHERE alicuota IN ('0','2.5','5') GROUP BY 1;`
- **C-9 Lotes con calidad distinta de NULL/LIBERADO (PAN-11):** el nombre de la tabla y columna de calidad en stock no lo verifiqué.

---

# ANEXO D. Barrido 3 (informes vs captura) de ventas

# Barrido 3: lo que los informes necesitan vs lo que se captura (mis módulos)

| Informe                                | ¿La carga captura lo necesario?                                                                                                                                    | Hueco                                                                                                                                                                                                                                                                                                |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Libro IVA Ventas                       | Por comprobante: neto gravado, IVA, exento, no gravado y desglose por alícuota (`comprobante_alicuota`), fecha de emisión, receptor, letra, número, sucursal       | **No existe consulta ni pantalla de Libro IVA Ventas** (`grep -ri "libro.iva"` no da nada en `src/` ni `apps/`). Faltan **tributos/percepciones** (VFCP-17). Las NC se guardan con importes positivos: el informe debe restarlas por `clase`. Filtrar siempre por `ambiente = 'PRODUCCION'` (VFCP-1) |
| Facturación por sucursal / mes         | `comprobante.sucursal_id` fijado por la base e inmutable, `fecha_emision`                                                                                          | OK; ojo con fechas: `fecha_emision` (día de ARCA) vs `ticket.fecha_negocio` (jornada con corte) pueden diferir                                                                                                                                                                                       |
| Ventas por departamento/rubro          | `linea_cuenta.departamento_id` y `camino_de_clasificacion` sellados al vender (0047)                                                                               | OK; el departamento de la CUENTA (0048) no es el del producto: no mezclar                                                                                                                                                                                                                            |
| Ventas por medio de pago               | `aplicacion_de_cobro.cobro_id` → `cobro`/`movimiento_caja`                                                                                                         | Vínculo opaco (VFCP-3): el informe depende de un join sin FK                                                                                                                                                                                                                                         |
| Cierre de caja / cierre del día        | Controles de ventas (`cuentas_abiertas`, `tickets_por_cobrar`, `cortesias`, `anulaciones`, `correcciones`, `pendientes_de_facturar`, `tickets_a_cuenta_corriente`) | `anulaciones` informa y no pide reconocimiento aunque el ticket esté cobrado (VFCP-9)                                                                                                                                                                                                                |
| Estado de cuenta del cliente           | `ticket.cargado_a_parte_id` + libro                                                                                                                                | Acople solo servidor (VFCP-19)                                                                                                                                                                                                                                                                       |
| Stock valorizado / costo de lo vendido | Salida de stock por ejemplar original                                                                                                                              | Acople solo servidor (VFCP-19)                                                                                                                                                                                                                                                                       |
| Pendientes de facturar                 | `documento_de_ticket` + vigencia de fiscal                                                                                                                         | Cuenta un comprobante de homologación como facturado (VFCP-1)                                                                                                                                                                                                                                        |

---
