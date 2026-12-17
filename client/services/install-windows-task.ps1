param(
  [string]$ClientDir = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path,
  [string]$NodePath = (Get-Command node).Source,
  [string]$TaskName = "HomePanelClient"
)

$EntryScript = Join-Path $ClientDir "src\index.js"
$Action = New-ScheduledTaskAction -Execute $NodePath -Argument "`"$EntryScript`"" -WorkingDirectory $ClientDir
$Trigger = New-ScheduledTaskTrigger -AtStartup
$Settings = New-ScheduledTaskSettingsSet -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries

Register-ScheduledTask -TaskName $TaskName -Action $Action -Trigger $Trigger -Settings $Settings -Description "home-panel background monitoring agent" -Force
Start-ScheduledTask -TaskName $TaskName
Write-Output "Scheduled task '$TaskName' registered and started."

