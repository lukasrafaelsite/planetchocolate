@echo off
rem Monta o aplicativo da loja (aplicativo\pedidos-planet-chocolate.exe) com o compilador que ja vem no Windows.
rem As bibliotecas do WebView2 (pasta libs, do pacote oficial Microsoft.Web.WebView2) vao dentro do .exe.
cd /d "%~dp0"
set "CSC=%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if not exist "%CSC%" set "CSC=%WINDIR%\Microsoft.NET\Framework\v4.0.30319\csc.exe"
"%CSC%" /nologo /target:winexe /platform:anycpu /optimize+ /codepage:65001 /out:"..\pedidos-planet-chocolate.exe" /win32icon:icone.ico /win32manifest:app.manifest ^
 /r:libs\Microsoft.Web.WebView2.Core.dll /r:libs\Microsoft.Web.WebView2.WinForms.dll ^
 /r:System.dll /r:System.Core.dll /r:System.Drawing.dll /r:System.Windows.Forms.dll /r:System.Web.Extensions.dll /r:System.Management.dll /r:Microsoft.CSharp.dll ^
 /resource:libs\Microsoft.Web.WebView2.Core.dll,Core.dll /resource:libs\Microsoft.Web.WebView2.WinForms.dll,WinForms.dll ^
 /resource:libs\WebView2Loader.x64.dll,Loader.x64.dll /resource:libs\WebView2Loader.x86.dll,Loader.x86.dll /resource:libs\WebView2Loader.arm64.dll,Loader.arm64.dll ^
 PedidosPlanet.cs
if errorlevel 1 (echo ERRO ao montar o aplicativo & exit /b 1)
echo Pronto: aplicativo\pedidos-planet-chocolate.exe
