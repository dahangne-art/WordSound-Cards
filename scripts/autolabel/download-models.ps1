$ErrorActionPreference = "Stop"

$root = Resolve-Path (Join-Path $PSScriptRoot "..\..")
Set-Location $root

$pythonPath = Join-Path $root ".venv-autolabel\Scripts\python.exe"
if (-not (Test-Path $pythonPath)) {
  python -m venv --system-site-packages .venv-autolabel
}

& $pythonPath -m pip install --upgrade pip
& $pythonPath -m pip install -r scripts\autolabel\requirements-autolabel.txt
node scripts/autolabel/download-models.mjs
& $pythonPath scripts\autolabel\check-autolabel-env.py
