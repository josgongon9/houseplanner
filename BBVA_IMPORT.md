# Importación BBVA

Disponible en Gastos → Cuenta común en pantallas de al menos 1024 px. Los movimientos importados se agregan a totales mensuales, anuales y gráficos de categorías y casa. En el gráfico por persona aparecen como Cuenta común, sin asignarse a ninguna persona. Listado, reparto manual, liquidaciones y saldos usan exclusivamente los gastos manuales.

Se lee la tabla detallada identificada por Fecha, Categoría, Subcategoría, Importe y Concepto; nunca el resumen. Se importan todos los importes negativos (incluidas autotransferencias, Bizum y retiradas), como importes positivos en la app. Los ingresos, abonos y ceros se excluyen. Las fechas se conservan para imputar cada movimiento a su mes.

Los Bizum se asignan a «Bizum» y las retiradas «Ret. efectivo a debito con tarj. en cajero. aut.» a «Dinero efectivo». Si falta alguna de estas categorías, se crea al guardar un informe que la usa. Para los demás movimientos, Bares y restaurantes se asigna a Restaurante(s) y Alimentación a Supermercado(s). Después se busca la categoría y la subcategoría entre las categorías del hogar, ignorando tildes y mayúsculas. Si no hay coincidencia, se usa «Otros».

Las flechas de «Categoría» e «Importe» ordenan la revisión previa y la tabla del informe guardado. Cada pulsación en la misma columna alterna el orden ascendente y descendente. La categoría puede corregirse en ambas tablas. Al editar la fecha de un movimiento guardado, el gasto se imputa al nuevo mes y la fecha original se conserva para detectar coincidencias con otros informes.

El XLSX se procesa en el navegador; no se almacena el fichero original. Los movimientos se guardan en `households/{householdId}/bankExpenseImports/{sha256}`. Cada documento contiene el nombre del fichero, fecha y autor de importación y una lista de movimientos. No contiene pagador, beneficiarios ni división. Cada alta y borrado es atómico. Máximo: 10 MB de XLSX, 3000 movimientos y 700 KB de datos por informe; para informes mayores se solicita reducir el periodo.

Un informe con los mismos movimientos no se puede importar dos veces, aunque cambie de nombre, orden o categorías. Los cargos repetidos dentro del mismo informe se conservan. Si otro informe contiene movimientos con la misma fecha, concepto e importe, se exige aceptar explícitamente su inclusión de nuevo. No se deduplican cargos manuales. El borrado elimina el informe completo, incluidos todos sus meses, y permite volver a importarlo.

Cada nombre de fichero se admite una sola vez por hogar, incluso si los movimientos son distintos. La comparación ignora mayúsculas y espacios al principio y al final. El alta y el borrado actualizan en la misma transacción el índice de nombres del hogar. El índice incorpora los informes anteriores al guardar el primer informe tras la actualización.

## Acceso en Firebase

No hay reglas de Firestore ni configuración de despliegue de Firebase versionadas en este proyecto. Antes de usar la funcionalidad en producción, integrar el siguiente bloque dentro del `match /databases/{database}/documents` de las reglas existentes. No sustituir las reglas actuales ni desplegar un archivo que contenga solamente este bloque. Las reglas del documento padre no autorizan automáticamente sus subcolecciones.

El alta de informes también requiere que un miembro del hogar pueda actualizar el campo `bankImportNames` de su documento `households/{householdId}`. El mismo permiso se usa al borrar un informe cuyo nombre figure en el índice. Si el alta crea una categoría de gastos, actualiza también `expenseCategories` en la misma transacción.

```text
match /households/{householdId}/bankExpenseImports/{importId} {
  function bankImportMember() {
    return request.auth != null
      && get(/databases/$(database)/documents/users/$(request.auth.uid)).data.householdId == householdId;
  }
  allow read, delete: if bankImportMember();
  allow create: if bankImportMember()
    && request.resource.data.keys().hasOnly(['fileName', 'entries', 'createdBy', 'createdAt'])
    && request.resource.data.createdBy == request.auth.uid
    && request.resource.data.fileName is string
    && request.resource.data.createdAt is string
    && request.resource.data.entries is list
    && request.resource.data.entries.size() > 0
    && request.resource.data.entries.size() <= 3000;
  allow update: if bankImportMember()
    && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['entries'])
    && request.resource.data.entries is list
    && request.resource.data.entries.size() == resource.data.entries.size();
}
```

Verificar con un miembro del hogar la lectura, creación, edición y borrado, y denegar acceso a usuarios de otro hogar. Un error de permisos se muestra en la pestaña y no afecta a las operaciones manuales. No se ha modificado ni desplegado ninguna regla remota.
