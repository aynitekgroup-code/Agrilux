# Copia diaria del reporte 4 Zonar; requiere config local del agente.
$ErrorActionPreference = 'Stop'
$nombre = 'Agrilux-Zonar-Eventos-Oficiales-6h'
if (Get-ScheduledTask -TaskName $nombre -ErrorAction SilentlyContinue) {
  throw "Ya existe $nombre. Revisar antes de sustituirlo."
}
$node = (Get-Command node -ErrorAction Stop).Source
$agente = Join-Path $PSScriptRoot 'agente.mjs'
$accion = New-ScheduledTaskAction -Execute $node -Argument "`"$agente`" resumen-oficial --dias-recientes=2 --aplicar" -WorkingDirectory $PSScriptRoot
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(10) -RepetitionInterval (New-TimeSpan -Hours 6) -RepetitionDuration (New-TimeSpan -Days 3650)
$ajustes = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Hours 2) -StartWhenAvailable
Register-ScheduledTask -TaskName $nombre -Action $accion -Trigger $trigger -Settings $ajustes -Description 'Importa el reporte oficial Stop/Idle/Drive de Zonar para dos días cerrados.' | Out-Null
Write-Output "Instalada $nombre. Comprueba el primer log y los días cerrados."
