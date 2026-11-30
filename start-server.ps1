$ErrorActionPreference = "Stop"

$routes = @{
    "/" = @{ File = "index.html"; Type = "text/html; charset=utf-8" }
    "/index.html" = @{ File = "index.html"; Type = "text/html; charset=utf-8" }
    "/style.css" = @{ File = "style.css"; Type = "text/css; charset=utf-8" }
    "/game.js" = @{ File = "game.js"; Type = "text/javascript; charset=utf-8" }
}

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://127.0.0.1:8000/")

try {
    $listener.Start()
    Write-Host "Conduit Autoclave is running at http://127.0.0.1:8000/"
    Write-Host "Press Ctrl+C to stop the server."

    while ($listener.IsListening) {
        $context = $listener.GetContext()
        $route = $routes[$context.Request.Url.AbsolutePath]

        if ($null -eq $route) {
            $context.Response.StatusCode = 404
            $context.Response.Close()
            continue
        }

        $filePath = Join-Path $PSScriptRoot $route.File
        $bytes = [System.IO.File]::ReadAllBytes($filePath)
        $context.Response.ContentType = $route.Type
        $context.Response.ContentLength64 = $bytes.Length
        $context.Response.Headers.Add("Cache-Control", "no-store")
        $context.Response.OutputStream.Write($bytes, 0, $bytes.Length)
        $context.Response.Close()
    }
}
finally {
    if ($listener.IsListening) {
        $listener.Stop()
    }
    $listener.Close()
}
