function Get-DataPrivateValues {
    param([string]$DataDirectory, [string[]]$FieldNames)

    foreach ($file in Get-ChildItem -LiteralPath $DataDirectory -Filter '*.json' -File -ErrorAction SilentlyContinue) {
        $objects = [Collections.Generic.Stack[object]]::new()
        $objects.Push(([IO.File]::ReadAllText($file.FullName) | ConvertFrom-Json -AsHashtable))
        while ($objects.Count -gt 0) {
            $item = $objects.Pop()
            if ($item -is [Collections.IDictionary]) {
                foreach ($key in $item.Keys) {
                    $value = $item[$key]
                    if ($key -in $FieldNames -and $value -is [string] -and $value.Length -ge 8) {
                        $value
                    } elseif ($null -ne $value) {
                        $objects.Push($value)
                    }
                }
            } elseif ($item -is [array]) {
                foreach ($value in $item) { if ($null -ne $value) { $objects.Push($value) } }
            }
        }
    }
}
