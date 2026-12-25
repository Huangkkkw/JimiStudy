Option Explicit

Dim fso, shell, rootDir, launcher
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")

rootDir = fso.GetParentFolderName(WScript.ScriptFullName)
launcher = fso.BuildPath(rootDir, "scripts\start-silent.vbs")
shell.Run "wscript.exe //nologo """ & launcher & """", 0, False
