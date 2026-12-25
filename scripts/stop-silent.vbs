Option Explicit

Dim req
On Error Resume Next
Set req = CreateObject("WinHttp.WinHttpRequest.5.1")
req.SetTimeouts 600, 600, 600, 600
req.Open "POST", "http://127.0.0.1:3456/api/shutdown", False
req.Send
On Error GoTo 0
