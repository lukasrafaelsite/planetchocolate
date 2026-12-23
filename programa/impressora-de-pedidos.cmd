<# :
@echo off
set "PC_IMP_ARQ=%~f0"
set "PC_IMP_INICIO=%~1"
title Impressora de pedidos - Planet Chocolate
powershell -NoProfile -ExecutionPolicy Bypass -Command "iex ([IO.File]::ReadAllText($env:PC_IMP_ARQ))"
exit /b
#>
# =====================================================================
# PLANET CHOCOLATE - programa de impressao direta dos pedidos
# Le os pedidos do banco da loja e imprime cada pedido novo direto na
# impressora termica (comandos ESC/POS): sai so a parte impressa e corta.
# Primeira vez: pede o e-mail e a senha (operadora ou dono), a impressora,
# a bobina e as vias. Depois roda sozinho: deixe a janela aberta (pode minimizar).
# O botao "Imprimir" do painel e da pagina das operadoras manda o pedido para ca.
# =====================================================================
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
Add-Type -AssemblyName System.Web.Extensions
$VERSAO = '1.1'
$URL = 'https://kbsnyvtygsonvvmtjous.supabase.co'; if ($env:PC_IMP_URL) { $URL = $env:PC_IMP_URL }
$CHAVE = 'sb_publishable_kIEuSoKzOnGJ4kuC7K9lZA_i6-adYsd'; if ($env:PC_IMP_CHAVE) { $CHAVE = $env:PC_IMP_CHAVE }
$PASTA = Join-Path $env:LOCALAPPDATA 'PlanetImpressora'; if ($env:PC_IMP_PASTA) { $PASTA = $env:PC_IMP_PASTA }
$SAIDA = $env:PC_IMP_SAIDA   # so para teste: grava em arquivo o que iria para a impressora
New-Item -ItemType Directory -Force -Path $PASTA | Out-Null
$ARQ_CONF = Join-Path $PASTA 'config.json'
$ARQ_FEITOS = Join-Path $PASTA 'impressos.json'
$ARQ_LOG = Join-Path $PASTA 'registro.txt'
$JS = New-Object System.Web.Script.Serialization.JavaScriptSerializer
$JS.MaxJsonLength = [int]::MaxValue
$PT = [Globalization.CultureInfo]::GetCultureInfo('pt-BR')
$INV = [Globalization.CultureInfo]::InvariantCulture
$AUTO = [bool]$env:PC_IMP_EMAIL   # teste automatico: sem perguntas

# ---------- envio direto para a impressora do Windows (dados RAW, sem pagina) ----------
if (-not ('PlanetRaw' -as [type])) {
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class PlanetRaw {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public class DOCINFOW {
    [MarshalAs(UnmanagedType.LPWStr)] public string pDocName;
    [MarshalAs(UnmanagedType.LPWStr)] public string pOutputFile;
    [MarshalAs(UnmanagedType.LPWStr)] public string pDataType;
  }
  [DllImport("winspool.drv", EntryPoint = "OpenPrinterW", SetLastError = true, CharSet = CharSet.Unicode)]
  static extern bool OpenPrinter(string pPrinterName, out IntPtr phPrinter, IntPtr pDefault);
  [DllImport("winspool.drv", SetLastError = true)]
  static extern bool ClosePrinter(IntPtr hPrinter);
  [DllImport("winspool.drv", EntryPoint = "StartDocPrinterW", SetLastError = true, CharSet = CharSet.Unicode)]
  static extern int StartDocPrinter(IntPtr hPrinter, int level, [In, MarshalAs(UnmanagedType.LPStruct)] DOCINFOW di);
  [DllImport("winspool.drv", SetLastError = true)]
  static extern bool EndDocPrinter(IntPtr hPrinter);
  [DllImport("winspool.drv", SetLastError = true)]
  static extern bool StartPagePrinter(IntPtr hPrinter);
  [DllImport("winspool.drv", SetLastError = true)]
  static extern bool EndPagePrinter(IntPtr hPrinter);
  [DllImport("winspool.drv", SetLastError = true)]
  static extern bool WritePrinter(IntPtr hPrinter, byte[] pBytes, int dwCount, out int dwWritten);
  public static string Enviar(string impressora, byte[] dados, string nome) {
    IntPtr h;
    if (!OpenPrinter(impressora, out h, IntPtr.Zero)) return "nao achei a impressora (erro " + Marshal.GetLastWin32Error() + ")";
    try {
      DOCINFOW di = new DOCINFOW();
      di.pDocName = nome; di.pDataType = "RAW";
      if (StartDocPrinter(h, 1, di) == 0) return "a impressora recusou (erro " + Marshal.GetLastWin32Error() + ")";
      try {
        if (!StartPagePrinter(h)) return "a impressora recusou a pagina (erro " + Marshal.GetLastWin32Error() + ")";
        int escritos;
        bool ok = WritePrinter(h, dados, dados.Length, out escritos);
        EndPagePrinter(h);
        if (!ok || escritos != dados.Length) return "nao enviou tudo (erro " + Marshal.GetLastWin32Error() + ")";
      } finally { EndDocPrinter(h); }
    } finally { ClosePrinter(h); }
    return "";
  }
  // tira o "modo de selecao" da janela preta: com ele, um clique dentro da janela congela o programa
  // (para de ler e de imprimir os pedidos) ate alguem apertar uma tecla
  [DllImport("kernel32.dll", SetLastError = true)]
  static extern IntPtr GetStdHandle(int nStdHandle);
  [DllImport("kernel32.dll", SetLastError = true)]
  static extern bool GetConsoleMode(IntPtr hConsoleHandle, out uint lpMode);
  [DllImport("kernel32.dll", SetLastError = true)]
  static extern bool SetConsoleMode(IntPtr hConsoleHandle, uint dwMode);
  public static bool SemSelecao() {
    IntPtr h = GetStdHandle(-10);
    uint m;
    if (!GetConsoleMode(h, out m)) return false;
    return SetConsoleMode(h, (m & ~0x40u) | 0x80u);
  }
}
'@
}
try { [void][PlanetRaw]::SemSelecao() } catch {}

# so para teste: confere a parte que fala com o Windows e sai
if ($env:PC_IMP_SO_RAW) { Write-Output ('RAW: ' + [PlanetRaw]::Enviar('Impressora que nao existe 123', [byte[]](27, 64), 'teste')); return }

# uma janela so: dois programas abertos imprimiriam o pedido duas vezes
$criado = $false
$TRAVA = New-Object System.Threading.Mutex($true, 'Local\PlanetChocolateImpressora', [ref]$criado)
if (-not $criado) { Write-Host 'O programa de impressao ja esta aberto em outra janela.' -ForegroundColor Yellow; Start-Sleep -Seconds 6; return }

# ---------- registro ----------
try { if ((Test-Path -LiteralPath $ARQ_LOG) -and ((Get-Item -LiteralPath $ARQ_LOG).Length -gt 1MB)) { Remove-Item -LiteralPath $ARQ_LOG -Force } } catch {}
function Anota([string]$t, [string]$cor = 'Gray') {
  $l = (Get-Date).ToString('dd/MM HH:mm:ss') + '  ' + $t
  Write-Host $l -ForegroundColor $cor
  try { Add-Content -LiteralPath $ARQ_LOG -Value $l -Encoding UTF8 } catch {}
}

# ---------- dados ----------
function DeJson($t) { if ([string]::IsNullOrEmpty($t)) { return $null }; return $JS.DeserializeObject($t) }
function ParaJson($o) { return $JS.Serialize($o) }
function V($d, $k) { if ($null -eq $d) { return $null }; return $d[$k] }
function AgoraMs { return [double][DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() }
function Iso($dto) { return $dto.UtcDateTime.ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'", $INV) }
function LerData($t) { try { return [DateTimeOffset]::Parse([string]$t, $INV) } catch { return $null } }

$script:conf = @{}
function LerConf {
  if (-not (Test-Path -LiteralPath $ARQ_CONF)) { return $false }
  try { $d = DeJson ([IO.File]::ReadAllText($ARQ_CONF)); foreach ($k in $d.Keys) { $script:conf[$k] = $d[$k] }; return [bool]$script:conf['refresh'] } catch { return $false }
}
function SalvarConf { [IO.File]::WriteAllText($ARQ_CONF, (ParaJson $script:conf)) }
# o login fica guardado so neste usuario do Windows (criptografado pelo proprio Windows); a senha nao fica guardada
function Protege([string]$t) { return [string](ConvertTo-SecureString -String $t -AsPlainText -Force | ConvertFrom-SecureString) }
function Abre([string]$t) {
  $s = ConvertTo-SecureString -String $t
  $b = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($b) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b) }
}

# ---------- banco da loja ----------
function Chamar([string]$caminho, $corpo, [string]$token) {
  $wc = New-Object System.Net.WebClient
  $wc.Encoding = [Text.Encoding]::UTF8
  $wc.Headers['apikey'] = $CHAVE
  $wc.Headers['Authorization'] = 'Bearer ' + $(if ($token) { $token } else { $CHAVE })
  $wc.Headers['Content-Type'] = 'application/json'
  try { $r = $wc.UploadString($URL + $caminho, 'POST', (ParaJson $corpo)) }
  catch {
    $ex = $_.Exception; while ($ex -and -not ($ex -is [System.Net.WebException])) { $ex = $ex.InnerException }
    $st = 0; $msg = $_.Exception.Message
    if ($ex -and $ex.Response) { $st = [int]$ex.Response.StatusCode; try { $msg = (New-Object IO.StreamReader($ex.Response.GetResponseStream())).ReadToEnd() } catch {} }
    $e = New-Object Exception ('http ' + $st + ' ' + $msg); $e.Data['st'] = $st; throw $e
  } finally { $wc.Dispose() }
  return DeJson $r
}
$script:token = $null; $script:expira = [datetime]::MinValue
function GuardarSessao($r) {
  $script:token = [string](V $r 'access_token')
  $script:expira = (Get-Date).AddSeconds([int](V $r 'expires_in') - 120)
  $script:conf['refresh'] = Protege ([string](V $r 'refresh_token'))
  SalvarConf
}
function Renovar { GuardarSessao (Chamar '/auth/v1/token?grant_type=refresh_token' @{ refresh_token = (Abre $script:conf['refresh']) } $null) }
function Rpc([string]$fn, $dados) {
  if (-not $script:token -or (Get-Date) -gt $script:expira) { Renovar }
  try { return Chamar ('/rest/v1/rpc/' + $fn) $dados $script:token }
  catch { if ($_.Exception.Data['st'] -eq 401) { Renovar; return Chamar ('/rest/v1/rpc/' + $fn) $dados $script:token }; throw }
}

# ---------- texto do cupom (so letras simples: acento e simbolo viram letra comum) ----------
function Limpo($t) {
  if ($null -eq $t) { return '' }
  $s = [string]$t
  $troca = @{ 0xBA = 'o'; 0xAA = 'a'; 0xB7 = '-'; 0x2013 = '-'; 0x2014 = '-'; 0x2026 = '...'; 0x2022 = '*'; 0x201C = '"'; 0x201D = '"'; 0x2018 = "'"; 0x2019 = "'" }
  foreach ($k in $troca.Keys) { $s = $s.Replace([string][char]$k, $troca[$k]) }
  $n = $s.Normalize([Text.NormalizationForm]::FormD)
  $sb = New-Object Text.StringBuilder
  foreach ($c in $n.ToCharArray()) {
    if ([Globalization.CharUnicodeInfo]::GetUnicodeCategory($c) -eq [Globalization.UnicodeCategory]::NonSpacingMark) { continue }
    $code = [int]$c
    # nada de caractere de controle vindo do cliente: ele poderia virar comando da impressora
    if ($code -lt 32) { if ($code -eq 9 -or $code -eq 10 -or $code -eq 13) { [void]$sb.Append(' ') }; continue }
    if ($code -gt 126) { continue }
    [void]$sb.Append($c)
  }
  return (($sb.ToString() -replace '\s+', ' ').Trim())
}
function Quebra([string]$t, [int]$n) {
  $saida = New-Object System.Collections.Generic.List[string]
  $linha = ''
  foreach ($p in ($t -split ' ')) {
    if ($p -eq '') { continue }
    while ($p.Length -gt $n) { if ($linha) { $saida.Add($linha); $linha = '' }; $saida.Add($p.Substring(0, $n)); $p = $p.Substring($n) }
    if (-not $p) { continue }
    if (-not $linha) { $linha = $p } elseif (($linha.Length + 1 + $p.Length) -le $n) { $linha += ' ' + $p } else { $saida.Add($linha); $linha = $p }
  }
  if ($linha) { $saida.Add($linha) }
  if ($saida.Count -eq 0) { $saida.Add('') }
  return ,$saida.ToArray()
}
function Duas([string]$esq, [string]$dir, [int]$n) {
  $esp = [math]::Max(8, $n - $dir.Length - 1)
  $ls = Quebra $esq $esp
  $out = New-Object System.Collections.Generic.List[string]
  for ($i = 0; $i -lt $ls.Count; $i++) { if ($i -eq $ls.Count - 1) { $out.Add($ls[$i].PadRight($n - $dir.Length) + $dir) } else { $out.Add($ls[$i]) } }
  return ,$out.ToArray()
}
function Brl($v) { return 'R$ ' + ([double]$v).ToString('N2', $PT) }
function Num($t) {
  $s = ([string]$t) -replace '[^\d,.]', ''
  if (-not $s) { return 0.0 }
  if ($s -match ',') { $s = $s.Replace('.', '').Replace(',', '.') }
  $v = 0.0; [void][double]::TryParse($s, [Globalization.NumberStyles]::Float, $INV, [ref]$v); return $v
}
function Fone($t) { $d = ([string]$t) -replace '\D', ''; if ($d.Length -ge 12 -and $d.StartsWith('55')) { $d = $d.Substring(2) }; if ($d.Length -lt 10 -or $d.Length -gt 11) { return (Limpo $t) }; return '(' + $d.Substring(0, 2) + ') ' + $d.Substring(2, $d.Length - 6) + '-' + $d.Substring($d.Length - 4) }
function Grupo($t) {
  $r = ((Limpo $t) -replace '[:\s]+$', '') -replace '^(?i)escolha\s+((o|a|os|as|seu|sua|seus|suas)\s+)?', ''
  if (-not $r) { return '' }; return $r.Substring(0, 1).ToUpper() + $r.Substring(1)
}
function Ln($sb, [string]$t) { [void]$sb.Append($t); [void]$sb.Append("`n") }

# comandos da impressora: ESC/POS (padrao) ou ESC/BEMA (Bematech no modo antigo)
function Cmd([string]$modo) {
  $E = [string][char]27; $G = [string][char]29
  if ($modo -eq 'bema') {
    return @{ ini = "$E@"; negrito = $E + 'E'; normal = $E + 'F'; grande = $E + 'W' + [char]1; pequeno = $E + 'W' + [char]0; alto = ''; baixo = ''
      centro = $E + 'a' + [char]1; esquerda = $E + 'a' + [char]0; invertido = ''; desinvertido = ''; sub = $E + '-' + [char]1; fimSub = $E + '-' + [char]0; corte = ("`n" * 6) + $E + 'w' }
  }
  return @{ ini = "$E@"; negrito = $E + 'E' + [char]1; normal = $E + 'E' + [char]0; grande = $G + '!' + [char]0x11; pequeno = $G + '!' + [char]0; alto = $G + '!' + [char]0x01; baixo = $G + '!' + [char]0
    centro = $E + 'a' + [char]1; esquerda = $E + 'a' + [char]0; invertido = $G + 'B' + [char]1; desinvertido = $G + 'B' + [char]0; sub = $E + '-' + [char]2; fimSub = $E + '-' + [char]0; corte = $E + 'd' + [char]4 + $G + 'V' + [char]66 + [char]0 }
}
function Faixa($sb, $c, [string]$t, [int]$n) {
  if ($c.invertido) {
    $pad = [math]::Max(0, $n - $t.Length); $l = (' ' * [math]::Floor($pad / 2)) + $t + (' ' * [math]::Ceiling($pad / 2))
    [void]$sb.Append($c.esquerda + $c.negrito + $c.invertido); Ln $sb $l; [void]$sb.Append($c.desinvertido + $c.normal)
  } else { [void]$sb.Append($c.centro + $c.negrito); Ln $sb ('*** ' + $t + ' ***'); [void]$sb.Append($c.normal + $c.esquerda) }
}

function Cupom($p, [int]$via, [int]$vias, [bool]$teste) {
  $c = Cmd ([string]$script:conf['modo']); $n = [int]$script:conf['colunas']; if ($n -lt 20) { $n = 42 }; $g = [int][math]::Floor($n / 2)
  $sb = New-Object Text.StringBuilder
  $loja = Limpo (V $script:loja 'nome'); if (-not $loja) { $loja = 'Pedido' }
  [void]$sb.Append($c.ini + $c.centro + $c.negrito + $c.grande)
  foreach ($l in (Quebra $loja $g)) { Ln $sb $l }
  [void]$sb.Append($c.pequeno + $c.normal)
  if ($teste) { Ln $sb 'TESTE DA IMPRESSORA' }
  [void]$sb.Append($c.esquerda)
  Ln $sb ('=' * $n)
  $q = LerData (V $p 'quando'); $quando = ''; if ($q) { $quando = $q.ToLocalTime().ToString('dd/MM/yyyy HH:mm', $INV) }
  [void]$sb.Append($c.negrito + $c.grande); Ln $sb ('No ' + (Limpo (V $p 'numero'))); [void]$sb.Append($c.pequeno + $c.normal)
  Ln $sb $quando
  $tipos = @{ entrega = 'ENTREGA'; retirada = 'RETIRADA NO BALCAO'; local = 'NA MESA' }
  $tipo = $tipos[[string](V $p 'tipo')]; if (-not $tipo) { $tipo = 'PEDIDO' }
  Faixa $sb $c $tipo $n
  [void]$sb.Append($c.negrito); foreach ($l in (Quebra (Limpo (V $p 'nome')) $n)) { Ln $sb $l }; [void]$sb.Append($c.normal)
  $tel = Fone (V $p 'tel'); if ($tel) { Ln $sb $tel }
  Ln $sb ('-' * $n)
  $soma = 0.0
  foreach ($x in @(V $p 'itens')) {
    if ($null -eq $x) { continue }
    $qt = [double](V $x 'qtd'); $valor = [double](V $x 'unit') * $qt; $soma += $valor
    [void]$sb.Append($c.negrito)
    foreach ($l in (Duas ([string][int]$qt + 'x ' + (Limpo (V $x 'nome'))) (Brl $valor) $n)) { Ln $sb $l }
    [void]$sb.Append($c.normal)
    foreach ($r in @(V $x 'resumo')) {
      if ($null -eq $r) { continue }
      $its = (@(V $r 'itens') | Where-Object { $_ } | ForEach-Object { (Limpo $_) -replace '^1x ', '' }) -join ', '
      foreach ($l in (Quebra ((Grupo (V $r 'grupo')) + ': ' + $its) ($n - 3))) { Ln $sb ('   ' + $l) }
    }
    $obs = Limpo (V $x 'obs')
    if ($obs) { [void]$sb.Append($c.negrito); foreach ($l in (Quebra ('OBS: ' + $obs) ($n - 3))) { Ln $sb ('   ' + $l) }; [void]$sb.Append($c.normal) }
  }
  Ln $sb ('-' * $n)
  $sub = V $p 'subtotal'; if ($null -eq $sub) { $sub = $soma }
  $total = [double](V $p 'total'); $taxa = [double](V $p 'taxa'); $end = V $p 'endereco'
  foreach ($l in (Duas 'Subtotal' (Brl $sub) $n)) { Ln $sb $l }
  if ((V $p 'tipo') -eq 'entrega') {
    $rot = 'Entrega'; $b = Limpo (V $end 'bairro'); if ($b) { $rot += ' (' + $b + ')' }
    foreach ($l in (Duas $rot $(if ($taxa -gt 0) { Brl $taxa } else { 'gratis' }) $n)) { Ln $sb $l }
  }
  # ainda nao pago: "(COBRAR DO CLIENTE)" sublinhado no meio da linha do TOTAL (sem espaco, vai na linha de baixo, no centro)
  $valT = Brl $total; $cob = '(COBRAR DO CLIENTE)'; $livre = $n - 5 - $cob.Length - $valT.Length
  [void]$sb.Append($c.negrito + $c.alto)
  if (V (V $p 'fin') 'recebido') { foreach ($l in (Duas 'TOTAL' $valT $n)) { Ln $sb $l } }
  elseif ($livre -ge 2) { $a = [math]::Floor($livre / 2); [void]$sb.Append('TOTAL' + (' ' * $a) + $c.sub + $cob + $c.fimSub); Ln $sb ((' ' * ($livre - $a)) + $valT) }
  else { foreach ($l in (Duas 'TOTAL' $valT $n)) { Ln $sb $l }; [void]$sb.Append($c.centro + $c.sub); Ln $sb $cob; [void]$sb.Append($c.fimSub + $c.esquerda) }
  [void]$sb.Append($c.baixo + $c.normal)
  Ln $sb ('-' * $n)
  Ln $sb 'PAGAMENTO'
  $pag = Limpo (V $p 'pag'); $troco = Num (V $p 'troco')
  if ($troco -gt 0) { $pag += ' - troco para ' + (Brl $troco) }
  foreach ($l in (Quebra $pag $n)) { Ln $sb $l }
  if ($troco -gt $total) { [void]$sb.Append($c.negrito); Ln $sb ('LEVAR TROCO: ' + (Brl ($troco - $total))); [void]$sb.Append($c.normal) }
  $fin = V $p 'fin'
  if (V $fin 'recebido') {
    $val = V $fin 'valor'; if ($null -eq $val) { $val = $total }
    Faixa $sb $c ($(if ((V $fin 'forma') -eq 'pix_site') { 'PAGO NO PIX - ' } else { 'PAGO - ' }) + (Brl $val)) $n
  }
  $desc = V $p 'descartaveis'
  if ($desc -eq $true) { [void]$sb.Append($c.negrito); Ln $sb 'Mandar descartaveis: SIM'; [void]$sb.Append($c.normal) } elseif ($desc -eq $false) { Ln $sb 'Sem descartaveis' }
  if ($end) {
    Ln $sb ('-' * $n)
    Ln $sb 'ENTREGAR EM'
    $rua = Limpo (V $end 'rua'); $nr = Limpo (V $end 'num'); $comp = Limpo (V $end 'comp'); $ref = Limpo (V $end 'ref')
    [void]$sb.Append($c.negrito); foreach ($l in (Quebra ($rua + ', ' + $nr) $n)) { Ln $sb $l }; [void]$sb.Append($c.normal)
    if ($comp) { foreach ($l in (Quebra $comp $n)) { Ln $sb $l } }
    [void]$sb.Append($c.negrito); foreach ($l in (Quebra ('Bairro: ' + (Limpo (V $end 'bairro'))) $n)) { Ln $sb $l }; [void]$sb.Append($c.normal)
    if ($ref) { foreach ($l in (Quebra ('Ref.: ' + $ref) $n)) { Ln $sb $l } }
  }
  $ob = Limpo (V $p 'obs'); if ($ob) { Ln $sb ('-' * $n); foreach ($l in (Quebra ('Obs.: ' + $ob) $n)) { Ln $sb $l } }
  Ln $sb ('=' * $n)
  [void]$sb.Append($c.centro)
  Ln $sb ($(if ($vias -gt 1) { 'Via ' + $via + ' de ' + $vias + ' - ' } else { '' }) + 'impresso ' + (Get-Date).ToString('HH:mm'))
  Ln $sb 'Nao e documento fiscal'
  [void]$sb.Append($c.esquerda)
  if ($teste) {
    Ln $sb ''
    Ln $sb 'REGUA: conte ate onde a linha vai sem quebrar'
    Ln $sb ('1234567890' * 7).Substring(0, 64)
  }
  [void]$sb.Append($c.corte)
  return $sb.ToString()
}

function Enviar([string]$texto, [string]$nome) {
  $bytes = [Text.Encoding]::GetEncoding(28591).GetBytes($texto)
  if ($SAIDA) { [IO.File]::WriteAllBytes((Join-Path $SAIDA ((Get-Date).ToString('HHmmssfff') + '-' + ($nome -replace '[^\w-]', '_') + '.bin')), $bytes); Start-Sleep -Milliseconds 5; return '' }
  return [PlanetRaw]::Enviar([string]$script:conf['impressora'], $bytes, $nome)
}
function ImprimirPedido($p, [bool]$teste) {
  $vias = [int]$script:conf['vias']; if ($vias -lt 1) { $vias = 1 }
  for ($i = 1; $i -le $vias; $i++) {
    $erro = Enviar (Cupom $p $i $vias $teste) ('Pedido ' + (Limpo (V $p 'numero')))
    if ($erro) { throw (New-Object Exception $erro) }
  }
}
function Exemplo {
  $agora = Iso ([DateTimeOffset]::UtcNow)
  return @{ numero = '00000'; quando = $agora; nome = 'Cliente de teste'; tel = '69900000000'; tipo = 'entrega'; pag = 'Dinheiro'; troco = '100'; descartaveis = $true
    endereco = @{ rua = 'Rua de teste'; num = '123'; comp = 'casa 2'; ref = 'perto da praca'; bairro = 'Centro' }
    itens = @(@{ qtd = 2; nome = 'Acai Sensacao 300ml'; unit = 24.9; resumo = @(@{ grupo = 'Escolha a cobertura:'; itens = @('1x Leite condensado', '1x Granola') }); obs = 'Caprichar no chocolate' }, @{ qtd = 1; nome = 'Coca-Cola Original'; unit = 8; resumo = @(); obs = '' })
    subtotal = 57.8; taxa = 5; total = 62.8 }
}

# ---------- pedidos ja impressos (ou pulados) neste computador ----------
$script:feitos = @{}; $script:reimp = @{}
function LerFeitos {
  if (-not (Test-Path -LiteralPath $ARQ_FEITOS)) { return $false }
  try {
    $d = DeJson ([IO.File]::ReadAllText($ARQ_FEITOS))
    $f = V $d 'f'; if ($f) { foreach ($k in $f.Keys) { $script:feitos[$k] = [double]$f[$k] } }
    $r = V $d 'r'; if ($r) { foreach ($k in $r.Keys) { $script:reimp[$k] = [string]$r[$k] } }
    return $true
  } catch { return $false }
}
function SalvarFeitos {
  $limite = (AgoraMs) - 4 * 86400000
  foreach ($k in @($script:feitos.Keys)) { if ([math]::Abs($script:feitos[$k]) -lt $limite) { $script:feitos.Remove($k); $script:reimp.Remove($k) } }
  [IO.File]::WriteAllText($ARQ_FEITOS, (ParaJson @{ f = $script:feitos; r = $script:reimp }))
}
# vai para a impressora: chegou, ninguem comecou, das ultimas 2 horas e nao esta esperando o Pix
function Pronto($p) {
  if (V $p 'manual') { return $false }
  if ((V $p 'status') -ne 'recebido') { return $false }
  $q = LerData (V $p 'quando'); if (-not $q) { return $false }
  if (([DateTimeOffset]::UtcNow - $q).TotalHours -gt 2) { return $false }
  $f = V $p 'fin'
  if ((V $f 'espera') -eq 'pix' -and -not (V $f 'recebido')) { return $false }
  return $true
}

# ---------- configuracao (primeira vez, ou apertando C ao abrir) ----------
function Pergunta([string]$t, [string]$padrao) { if ($AUTO) { return $padrao }; $r = Read-Host $t; if ([string]::IsNullOrWhiteSpace($r)) { return $padrao }; return $r.Trim() }
function PerguntaNum([string]$t, [int]$padrao, [int]$min, [int]$max) {
  while ($true) { $r = Pergunta $t ([string]$padrao); $k = 0; if ([int]::TryParse($r, [ref]$k) -and $k -ge $min -and $k -le $max) { return $k }; Write-Host ('Digite um numero de ' + $min + ' a ' + $max + '.') -ForegroundColor Red }
}
function Bipe([int]$f, [int]$ms) { try { [console]::Beep($f, $ms) } catch {} }
function Entrar {
  while ($true) {
    if ($AUTO) { $email = $env:PC_IMP_EMAIL; $senha = $env:PC_IMP_SENHA }
    else {
      $email = Read-Host 'E-mail de entrada (o mesmo da pagina das operadoras)'
      $sec = Read-Host 'Senha' -AsSecureString
      $b = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
      try { $senha = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($b) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b) }
    }
    try {
      GuardarSessao (Chamar '/auth/v1/token?grant_type=password' @{ email = $email.Trim(); password = $senha } $null)
      $o = Rpc 'pc_operacao' @{ a_partir = $null }
      $script:loja = V $o 'loja'
      $q = V $o 'quem'
      Write-Host ('Entrou como ' + (Limpo (V $q 'email')) + ' (' + (V $q 'papel') + ').') -ForegroundColor Green
      return
    } catch {
      if ($AUTO) { throw }
      Write-Host 'Nao deu para entrar: confira o e-mail e a senha (precisa ser um login da equipe da loja).' -ForegroundColor Red
    }
  }
}
function Configurar {
  Clear-Host
  Write-Host '=== Impressora de pedidos - Planet Chocolate ===' -ForegroundColor Yellow
  Write-Host 'Vamos deixar a impressora pronta. Leva 1 minuto.'
  Write-Host ''
  Write-Host '1) Entrada na loja' -ForegroundColor Cyan
  Entrar
  Write-Host ''
  Write-Host '2) Impressora' -ForegroundColor Cyan
  $lista = @()
  try { $lista = @(Get-CimInstance Win32_Printer | Sort-Object -Property @{ Expression = 'Default'; Descending = $true }, Name) } catch {}
  $padrao = ''
  for ($i = 0; $i -lt $lista.Count; $i++) {
    $marca = ''; if ($lista[$i].Default) { $marca = '   <- impressora padrao'; if (-not $padrao) { $padrao = [string]($i + 1) } }
    Write-Host ('   ' + ($i + 1) + ' = ' + $lista[$i].Name + $marca)
  }
  if (-not $padrao) { $padrao = '1' }
  if ($AUTO) { $script:conf['impressora'] = $env:PC_IMP_IMPRESSORA }
  else {
    while ($true) {
      $r = Pergunta ('Numero da impressora de cupom (Enter = ' + $padrao + ')') $padrao
      $k = 0; if ([int]::TryParse($r, [ref]$k) -and $k -ge 1 -and $k -le $lista.Count) { $script:conf['impressora'] = $lista[$k - 1].Name; break }
      Write-Host 'Digite um dos numeros da lista.' -ForegroundColor Red
    }
  }
  Write-Host ''
  Write-Host '3) Papel e vias' -ForegroundColor Cyan
  $bob = PerguntaNum 'Bobina de 80 ou 58 mm? (Enter = 80)' 80 58 80
  $cols = 42; if ($bob -lt 70) { $cols = 32 }
  $script:conf['colunas'] = PerguntaNum ('Letras por linha (Enter = ' + $cols + '; o teste mostra uma regua)') $cols 20 64
  $script:conf['vias'] = PerguntaNum 'Vias por pedido: 1 ou 2 (Enter = 1)' 1 1 2
  $m = Pergunta 'Comandos: 1 = ESC/POS (padrao), 2 = ESC/BEMA (so se o teste sair com simbolos estranhos) (Enter = 1)' '1'
  $script:conf['modo'] = $(if ($m -eq '2') { 'bema' } else { 'escpos' })
  PerguntarAbrir
  SalvarConf
  Instalar
  Write-Host ''
  Write-Host '4) Teste' -ForegroundColor Cyan
  try { ImprimirPedido (Exemplo) $true; Write-Host 'Teste enviado. Confira: saiu so o cupom e cortou no fim? A regua mostra quantas letras cabem.' -ForegroundColor Green }
  catch { Write-Host ('O teste nao saiu: ' + $_.Exception.Message) -ForegroundColor Red }
  Write-Host ''
}

# abrir a pagina dos pedidos quando o computador ligar
function PerguntarAbrir {
  $r = Pergunta 'Abrir a pagina dos pedidos quando o computador ligar? S ou N (Enter = S)' 'S'
  $script:conf['abrir'] = -not ($r -match '^[nN]')
}
# copia o programa para uma pasta fixa; ele abre sozinho quando o Windows liga (e tem atalho na Area de Trabalho)
function Instalar {
  if ($AUTO -or -not $env:PC_IMP_ARQ) { return }
  $fixo = Join-Path $PASTA 'impressora-de-pedidos.cmd'
  try {
    if ($env:PC_IMP_ARQ -ne $fixo) { Copy-Item -LiteralPath $env:PC_IMP_ARQ -Destination $fixo -Force }
    $ws = New-Object -ComObject WScript.Shell
    $a = $ws.CreateShortcut((Join-Path ([Environment]::GetFolderPath('Startup')) 'Impressora de pedidos.lnk')); $a.TargetPath = $fixo; $a.Arguments = '/inicio'; $a.WindowStyle = 7; $a.Save()
    $d = $ws.CreateShortcut((Join-Path ([Environment]::GetFolderPath('Desktop')) 'Impressora de pedidos.lnk')); $d.TargetPath = $fixo; $d.Save()
    $nav = AcharNavegador
    if ($nav) { $j = $ws.CreateShortcut((Join-Path ([Environment]::GetFolderPath('Desktop')) 'Pedidos da loja.lnk')); $j.TargetPath = $nav; $j.Arguments = (OpcoesJanela); $j.Save() }
    Write-Host 'Pronto: o programa abre sozinho quando o computador ligar, e tem um atalho na Area de Trabalho.' -ForegroundColor Green
  } catch { Write-Host ('Nao deu para criar o atalho de inicio: ' + $_.Exception.Message) -ForegroundColor Yellow }
}
# abre a pagina dos pedidos numa janela so dela (Chrome ou Edge, perfil proprio): atras de outras janelas ela continua
# lendo os pedidos a cada 5 s (sem isso o Chrome so deixa ler 1 vez por minuto). Na primeira vez pede o login da operadora.
function UrlPedidos { $u = 'https://planetchocolate.vercel.app/operadora#pedidos'; if ($env:PC_IMP_PAGINA) { $u = $env:PC_IMP_PAGINA }; return $u }
function OpcoesJanela { return '--app=' + (UrlPedidos) + ' --user-data-dir="' + (Join-Path $PASTA 'janela-dos-pedidos') + '" --no-first-run --no-default-browser-check --disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows' }
function AcharNavegador {
  $lugares = @()
  foreach ($base in @($env:ProgramFiles, ${env:ProgramFiles(x86)}, $env:LOCALAPPDATA)) { if ($base) { $lugares += (Join-Path $base 'Google\Chrome\Application\chrome.exe') } }
  foreach ($base in @(${env:ProgramFiles(x86)}, $env:ProgramFiles)) { if ($base) { $lugares += (Join-Path $base 'Microsoft\Edge\Application\msedge.exe') } }
  return ($lugares | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1)
}
function AbrirPagina {
  $opcoes = OpcoesJanela
  if ($env:PC_IMP_SO_MOSTRAR) { Anota ('ABRIRIA ' + $opcoes); return }
  try {
    $nav = AcharNavegador
    if ($nav) { Start-Process -FilePath $nav -ArgumentList $opcoes } else { Start-Process (UrlPedidos) }
    Anota 'Abriu a pagina dos pedidos.'
  }
  catch { Anota ('Nao deu para abrir a pagina dos pedidos: ' + $_.Exception.Message) 'Yellow' }
}

# ---------- partida ----------
$temConf = LerConf
$quer = $false
if ($temConf -and -not $AUTO) {
  Write-Host ('Impressora: ' + $script:conf['impressora'] + '. Para trocar o login ou a impressora, aperte C agora...') -ForegroundColor Yellow
  $fim = (Get-Date).AddSeconds(5)
  try { while ((Get-Date) -lt $fim) { if ([Console]::KeyAvailable) { $k = [Console]::ReadKey($true); if ($k.Key -eq 'C') { $quer = $true; break } }; Start-Sleep -Milliseconds 150 } } catch {}
}
$instalou = $false
if (-not $temConf -or $quer) { Configurar; $instalou = $true }
elseif (-not $AUTO) {
  # versao nova aberta pela primeira vez: faz a pergunta nova e atualiza a copia e os atalhos
  if ($null -eq $script:conf['abrir']) { PerguntarAbrir; SalvarConf }
  if ($env:PC_IMP_ARQ -ne (Join-Path $PASTA 'impressora-de-pedidos.cmd')) { Instalar; $instalou = $true }
}
if ($instalou -and -not $AUTO -and $script:conf['abrir'] -and $env:PC_IMP_INICIO -ne '/inicio') { AbrirPagina }
if ($AUTO -and $null -eq $script:conf['abrir']) { $script:conf['abrir'] = $true }
# computador acabou de ligar (atalho de inicio): abre tambem a pagina dos pedidos
if ($env:PC_IMP_INICIO -eq '/inicio' -and $script:conf['abrir']) { AbrirPagina }
$script:primeira = -not (LerFeitos)
$script:inicio = [DateTimeOffset]::UtcNow
$script:desde = $null; $script:loja = $null; $script:pix = @{}; $script:falhas = @{}
$script:ultimo = ''; $script:erro = ''; $script:sinal = [datetime]::MinValue; $script:pixVisto = [datetime]::MinValue; $script:avisouSinal = $false
Write-Host ''
Anota ('Impressora ligada em "' + $script:conf['impressora'] + '" - ' + $script:conf['colunas'] + ' letras por linha - ' + $script:conf['vias'] + ' via(s). Deixe esta janela aberta (pode minimizar).') 'Cyan'
Write-Host 'Nao precisa clicar aqui dentro: os pedidos saem sozinhos.' -ForegroundColor DarkGray

function Imprime($p, [string]$porque) {
  $id = [string](V $p 'id'); $nr = Limpo (V $p 'numero')
  try {
    ImprimirPedido $p $false
    $script:feitos[$id] = AgoraMs; $script:ultimo = $nr; $script:erro = ''
    Anota ('Imprimiu o pedido no ' + $nr + $porque) 'Green'
    Bipe 1200 120
  } catch {
    $script:falhas[$id] = 1 + [int]$script:falhas[$id]; $script:erro = $_.Exception.Message
    Anota ('Nao imprimiu o pedido no ' + $nr + ': ' + $script:erro) 'Red'
    if ($script:falhas[$id] -ge 3) { $script:feitos[$id] = -(AgoraMs) }
  }
  SalvarFeitos
}
function Ciclo {
  $r = Rpc 'pc_operacao' @{ a_partir = $script:desde }
  if (V $r 'loja') { $script:loja = V $r 'loja' }
  $ag = LerData (V $r 'agora'); if ($ag) { $script:desde = Iso ($ag.AddSeconds(-5)) }
  $lista = @(@(V $r 'pedidos') | Where-Object { $_ } | Sort-Object { [string](V $_ 'quando') })
  foreach ($p in $lista) {
    $id = [string](V $p 'id'); $f = V $p 'fin'
    if ((V $f 'espera') -eq 'pix' -and -not (V $f 'recebido') -and (V $p 'status') -ne 'cancelado') { $script:pix[$id] = 1 } else { $script:pix.Remove($id) }
    if ($script:primeira) { if (Pronto $p) { $script:feitos[$id] = -(AgoraMs) }; continue }
    if ((Pronto $p) -and -not $script:feitos.ContainsKey($id)) { Imprime $p '' }
    # botao "Imprimir" do painel: pede de novo
    $pedido = [string](V $p 'imprimir')
    if ($pedido -and $script:reimp[$id] -ne $pedido) {
      $script:reimp[$id] = $pedido
      $qp = LerData $pedido
      if ($qp -and $qp -gt $script:inicio.AddMinutes(-10)) { Imprime $p ' (pedido pelo botao Imprimir)' } else { SalvarFeitos }
    }
  }
  if ($script:primeira) {
    foreach ($p in $lista) { $pedido = [string](V $p 'imprimir'); if ($pedido) { $script:reimp[[string](V $p 'id')] = $pedido } }
    $script:primeira = $false; SalvarFeitos
    Anota 'Primeira vez: os pedidos que ja estavam esperando nao foram impressos (de agora em diante sai cada pedido novo).' 'Yellow'
  }
  # Pix pelo site: pergunta ao banco se ja caiu (quem pagou e fechou o site antes de confirmar)
  if ($script:pix.Count -gt 0 -and ((Get-Date) - $script:pixVisto).TotalSeconds -ge 15) { $script:pixVisto = Get-Date; try { [void](Rpc 'pc_pix_conferir' @{}) } catch {} }
  # avisa o painel que o programa esta ligado
  if (((Get-Date) - $script:sinal).TotalSeconds -ge 30) {
    $script:sinal = Get-Date
    try { [void](Rpc 'pc_programa_sinal' @{ info = @{ impressora = [string]$script:conf['impressora']; ultimo = $script:ultimo; versao = $VERSAO; erro = $script:erro } }) }
    catch { if (-not $script:avisouSinal) { $script:avisouSinal = $true; Anota 'Aviso: o banco ainda nao tem o programa.sql (o painel nao vai mostrar "programa ligado"). A impressao funciona.' 'Yellow' } }
  }
}

$ciclos = 0; $semRede = $false
while ($true) {
  $espera = 4
  try {
    Ciclo
    if ($semRede) { $semRede = $false; Anota 'Conexao de volta.' 'Green' }
  } catch {
    $m = $_.Exception.Message; $espera = 15
    if ($m -match 'refresh_token|invalid_grant|Invalid Refresh Token') {
      Anota 'A entrada venceu. Digite o e-mail e a senha de novo.' 'Red'
      if ($AUTO) { break }
      Bipe 800 400; Entrar
    } elseif (-not $semRede) { $semRede = $true; Anota ('Sem conexao com a loja (tentando de novo): ' + $m) 'Yellow' }
  }
  $ciclos++
  if ($env:PC_IMP_CICLOS -and $ciclos -ge [int]$env:PC_IMP_CICLOS) { break }
  Start-Sleep -Seconds $espera
}
