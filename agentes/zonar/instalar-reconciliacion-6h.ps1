# Ejecutar desde PowerShell en la misma PC que conserva config.json de Zonar.
# La tarea no crea ni modifica geocercas; se evita solapamiento entre ejecuciones.
$ErrorActionPreference = 'Stop'
$nombre = 'Agrilux-Zonar-Reconciliacion-6h'
if (Get-ScheduledTask -TaskName $nombre -ErrorAction SilentlyContinue) {
  throw "Ya existe $nombre. Revisar su configuración antes de sustituirlo."
}
$node = (Get-Command node -ErrorAction Stop).Source
$agente = Join-Path $PSScriptRoot 'agente.mjs'
$argumento = "`"$agente`" reconciliar --dias-recientes=2 --aplicar"
$accion = New-ScheduledTaskAction -Execute $node -Argument $argumento -WorkingDirectory $PSScriptRoot
$inicio = (Get-Date).AddMinutes(5)
$disparador = New-ScheduledTaskTrigger -Once -At $inicio -RepetitionInterval (New-TimeSpan -Hours 6) -RepetitionDuration (New-TimeSpan -Days 3650)
$ajustes = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Hours 3) -StartWhenAvailable
Register-ScheduledTask -TaskName $nombre -Action $accion -Trigger $disparador -Settings $ajustes -Description 'Recupera solo posiciones Zonar inequívocamente ausentes de los últimos dos días cerrados.' | Out-Null
Write-Output "Instalada $nombre. Revisar los logs de %APPDATA%\agrilux-zonar\logs después de la primera ejecución."
