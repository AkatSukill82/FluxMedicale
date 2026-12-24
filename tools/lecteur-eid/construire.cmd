@echo off
rem Compile le lecteur eID avec le compilateur fourni par Windows : rien a installer.
setlocal
set SORTIE=%~1
if "%SORTIE%"=="" set SORTIE=%~dp0..\..\public\telechargements\FluxMed-Lecteur-eID.exe
for %%D in ("%SORTIE%") do if not exist "%%~dpD" mkdir "%%~dpD"
"%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe" -nologo -target:winexe -platform:anycpu -optimize+ -warn:4 -codepage:65001 -out:"%SORTIE%" -r:System.Windows.Forms.dll -r:System.Drawing.dll "%~dp0LecteurEid.cs"
