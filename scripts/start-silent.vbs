Option Explicit

Dim fso, shell, scriptDir, rootDir, serverEntry, webIndex, nodeModulesDir, dataDir, url, healthUrl
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")

scriptDir = fso.GetParentFolderName(WScript.ScriptFullName)
If LCase(fso.GetFileName(scriptDir)) = "scripts" Then
  rootDir = fso.GetParentFolderName(scriptDir)
Else
  rootDir = scriptDir
End If

url = "http://127.0.0.1:3456"
healthUrl = url & "/api/health"

Function IsServerRunning()
  Dim req, sendErr, statusCode
  IsServerRunning = False
  On Error Resume Next
  Set req = CreateObject("WinHttp.WinHttpRequest.5.1")
  req.SetTimeouts 400, 400, 400, 400
  req.Open "GET", healthUrl, False
  req.Send
  sendErr = Err.Number
  Err.Clear
  If sendErr = 0 Then
    statusCode = req.Status
    If Err.Number = 0 Then
      If statusCode = 200 Then
        IsServerRunning = True
      End If
    End If
  End If
  On Error GoTo 0
End Function

Function FindChromePath()
  Dim candidates(2), localApp, i
  localApp = shell.ExpandEnvironmentStrings("%LOCALAPPDATA%")
  candidates(0) = "C:\Program Files\Google\Chrome\Application\chrome.exe"
  candidates(1) = "C:\Program Files (x86)\Google\Chrome\Application\chrome.exe"
  candidates(2) = localApp & "\Google\Chrome\Application\chrome.exe"

  FindChromePath = ""
  For i = 0 To 2
    If fso.FileExists(candidates(i)) Then
      FindChromePath = candidates(i)
      Exit Function
    End If
  Next
End Function

Sub OpenInBrowser(targetUrl)
  Dim chromePath
  chromePath = FindChromePath()
  If chromePath <> "" Then
    shell.Run """" & chromePath & """ """ & targetUrl & """", 1, False
  Else
    shell.Run targetUrl, 1, False
  End If
End Sub

If IsServerRunning() Then
  OpenInBrowser url
  WScript.Quit 0
End If

nodeModulesDir = fso.BuildPath(rootDir, "node_modules")
serverEntry = fso.BuildPath(rootDir, "dist\server\server\src\index.js")
webIndex = fso.BuildPath(rootDir, "dist\web\index.html")
dataDir = fso.BuildPath(rootDir, "data")

If Not fso.FolderExists(dataDir) Then
  fso.CreateFolder(dataDir)
End If

If Not fso.FolderExists(nodeModulesDir) Then
  shell.CurrentDirectory = rootDir
  shell.Run "cmd.exe /c npm.cmd install", 1, True
End If

If Not fso.FileExists(serverEntry) Or Not fso.FileExists(webIndex) Then
  shell.CurrentDirectory = rootDir
  shell.Run "cmd.exe /c npm.cmd run build", 1, True
End If

Dim nodeExe
nodeExe = "C:\Program Files\nodejs\node.exe"
If Not fso.FileExists(nodeExe) Then
  nodeExe = "node.exe"
End If

shell.CurrentDirectory = rootDir
shell.Run """" & nodeExe & """ """ & serverEntry & """", 0, False

Dim i, ready
ready = False
For i = 1 To 40
  WScript.Sleep 250
  If IsServerRunning() Then
    ready = True
    Exit For
  End If
Next

If ready Then
  OpenInBrowser url
Else
  MsgBox "StudyHelper server failed to start on http://127.0.0.1:3456. Please run 'npm run start' inside " & rootDir & " to inspect error output.", 16, "StudyHelper"
End If
