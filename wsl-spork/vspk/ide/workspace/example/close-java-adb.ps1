# Comprueba si se está ejecutando como administrador; si no, relanza elevando permisos
function Ensure-RunAsAdmin {
    $current = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
    if (-not $current.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
        Write-Host "No tienes privilegios de administrador. Solicitando elevación..."
        $psi = New-Object System.Diagnostics.ProcessStartInfo
        $psi.FileName = 'powershell.exe'
        $psi.Arguments = "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`""
        $psi.Verb = 'runas'
        try {
            [System.Diagnostics.Process]::Start($psi) | Out-Null
        } catch {
            Write-Error "Elevación cancelada o fallida."
        }
        exit
    }
}

Ensure-RunAsAdmin

# Nombres de proceso que queremos terminar (sin extensión)
$targets = @('java', 'adb')

# Opciones de taskkill: /F fuerza finalización, /T termina árbol de procesos
foreach ($name in $targets) {
    Write-Host "Buscando procesos '$name'..."
    $procs = Get-Process -Name $name -ErrorAction SilentlyContinue
    if ($null -ne $procs) {
        foreach ($p in $procs) {
            Write-Host "Terminando PID $($p.Id) - $($p.ProcessName)..."
        }
        # Usar taskkill para asegurarnos de forzar y cerrar el árbol de procesos
        $cmd = "taskkill /F /T /IM $name.exe"
        Write-Host "Ejecutando: $cmd"
        cmd.exe /c $cmd | ForEach-Object { Write-Host $_ }
    } else {
        Write-Host "No se encontraron procesos '$name'."
    }
}

Write-Host "Comprobación final..."
Start-Sleep -Milliseconds 300
foreach ($name in $targets) {
    $remaining = Get-Process -Name $name -ErrorAction SilentlyContinue
    if ($null -ne $remaining) {
        Write-Warning "Algunos procesos '$name' siguen activos:"
        $remaining | Select-Object Id, ProcessName, StartTime | Format-Table -AutoSize
    } else {
        Write-Host "No quedan procesos '$name'."
    }
}