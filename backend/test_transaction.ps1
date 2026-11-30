# Transaction Test Script
$token = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VyIjp7ImlkIjo1fSwiaWF0IjoxNzczNjg2NzU3LCJleHAiOjE3NzM3MDQ3NTd9.WPZMjJy8RDWycZdkEqzJCca9EsXq1rNvqa0zRoqoMik"

$headers = @{
    "Content-Type" = "application/json"
    "Authorization" = "Bearer $token"
}

$body = @{
    amount = 150.50
    currency = "USD"
    merchant_name = "Amazon"
    category = "Shopping"
    location = "New York"
    payment_type = "Credit Card"
    ip_address = "192.168.1.1"
    device_id = "device123"
} | ConvertTo-Json

Write-Output "Testing Transaction Endpoint..."
Write-Output "URL: http://localhost:5000/api/transactions"
Write-Output "Method: POST"
Write-Output "Body: $body"
Write-Output ""

try {
    $response = Invoke-WebRequest -Uri "http://localhost:5000/api/transactions" `
        -Method POST `
        -Headers $headers `
        -Body $body `
        -UseBasicParsing
    
    Write-Output "SUCCESS"
    Write-Output "Status Code: $($response.StatusCode)"
    Write-Output "Response:"
    Write-Output $response.Content
    
} catch {
    Write-Output "ERROR"
    Write-Output "Status Code: $($_.Exception.Response.StatusCode)"
    
    if ($_.Exception.Response) {
        $stream = $_.Exception.Response.GetResponseStream()
        $reader = New-Object System.IO.StreamReader($stream)
        $errorBody = $reader.ReadToEnd()
        Write-Output "Error Response:"
        Write-Output $errorBody
    }
}
