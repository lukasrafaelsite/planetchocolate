// =====================================================================
// PEDIDOS PLANET CHOCOLATE: aplicativo da loja para Windows
// É a página das operadoras (/operadora) numa janela própria, com a impressão direta na
// impressora de cupom (comandos ESC/POS enviados RAW, sem a janela de imprimir).
// Um arquivo só: ao abrir o .exe baixado, ele se instala na pasta do usuário (sem pedir
// administrador), cria os atalhos, abre junto com o Windows e tira do caminho o programa antigo
// (impressora-de-pedidos.cmd), para o pedido não sair duas vezes.
// Montar: compilar.cmd (usa o compilador que já vem no Windows, .NET Framework 4.8).
// =====================================================================
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Printing;
using System.IO;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Win32;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle("Pedidos Planet Chocolate")]
[assembly: AssemblyProduct("Pedidos Planet Chocolate")]
[assembly: AssemblyCompany("Planet Chocolate")]
[assembly: AssemblyDescription("Pedidos da loja, com impressão automática na impressora de cupom")]
[assembly: AssemblyCopyright("Planet Chocolate")]
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: AssemblyFileVersion("1.0.0.0")]

static class Programa {
  public const string VERSAO = "1.0.0";
  public const string NOME = "Pedidos Planet Chocolate";
  public const string ENDERECO = "https://planetchocolate.vercel.app/operadora#pedidos";
  public static string Pasta, Exe;

  [STAThread]
  static void Main(string[] args) {
    Application.EnableVisualStyles();
    Application.SetCompatibleTextRenderingDefault(false);
    Pasta = Env("PLANET_APP_PASTA", Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "PlanetChocolate", "Pedidos"));
    Exe = Path.Combine(Pasta, NOME + ".exe");
    string eu = Path.GetFullPath(Application.ExecutablePath);
    try {
      if (Array.IndexOf(args, "--desinstalar") >= 0) { Instalador.Desinstalar(); return; }
      // aberto do arquivo baixado: instala (ou atualiza) e abre a cópia instalada
      if (!string.Equals(eu, Path.GetFullPath(Exe), StringComparison.OrdinalIgnoreCase)) { Instalador.Instalar(eu); return; }
    } catch (Exception e) {
      Registro("instalar: " + e);
      MessageBox.Show("Não deu para instalar o aplicativo: " + e.Message, NOME, MessageBoxButtons.OK, MessageBoxIcon.Error);
      return;
    }
    try { Instalador.ExtrairBibliotecas(); } catch (Exception e) { Registro("bibliotecas: " + e.Message); }
    bool novo;
    using (var trava = new Mutex(true, "Local\\PlanetChocolatePedidos", out novo)) {
      // já está aberto: só traz a janela para a frente
      if (!novo) { Sinal("Mostrar"); return; }
      Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);
      Application.ThreadException += (s, e) => Registro("erro: " + e.Exception);
      Abrir(Array.IndexOf(args, "--inicio") >= 0);
      GC.KeepAlive(trava);
    }
  }

  // separado do Main: as bibliotecas do WebView2 só são carregadas aqui, depois de estarem na pasta
  [MethodImpl(MethodImplOptions.NoInlining)]
  static void Abrir(bool inicio) { Application.Run(new Janela(inicio)); }

  public static string Env(string k, string padrao) { string v = Environment.GetEnvironmentVariable(k); return string.IsNullOrEmpty(v) ? padrao : v; }
  public static void Sinal(string qual) {
    try { EventWaitHandle h; if (EventWaitHandle.TryOpenExisting("Local\\PlanetChocolatePedidos." + qual, out h)) { h.Set(); h.Dispose(); } } catch { }
  }
  public static void Registro(string t) {
    try {
      Directory.CreateDirectory(Pasta);
      string f = Path.Combine(Pasta, "registro.txt");
      if (File.Exists(f) && new FileInfo(f).Length > 1000000) File.Delete(f);
      File.AppendAllText(f, DateTime.Now.ToString("dd/MM HH:mm:ss") + "  " + t + Environment.NewLine);
    } catch { }
  }
}

// ---------- instalação (pasta do usuário, sem administrador) ----------
static class Instalador {
  const string RUN = @"Software\Microsoft\Windows\CurrentVersion\Run";
  const string VALOR_RUN = "PlanetChocolatePedidos";
  const string DESINST = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\PlanetChocolatePedidos";
  // para os testes: atalhos numa pasta própria e sem mexer no registro do Windows
  static string Lugar(Environment.SpecialFolder f) { string t = Programa.Env("PLANET_APP_ATALHOS", null); return t ?? Environment.GetFolderPath(f); }
  static bool SemRegistro { get { return Programa.Env("PLANET_APP_SEM_REGISTRO", null) != null; } }

  public static bool Aberto() {
    try { Mutex m; if (Mutex.TryOpenExisting("Local\\PlanetChocolatePedidos", out m)) { m.Dispose(); return true; } } catch { }
    return false;
  }
  static void Fechar() {
    if (!Aberto()) return;
    Programa.Sinal("Sair");
    for (int i = 0; i < 60 && Aberto(); i++) Thread.Sleep(250);
  }

  public static void Instalar(string origem) {
    Directory.CreateDirectory(Programa.Pasta);
    bool jaTinha = File.Exists(Programa.Exe);
    Fechar();
    PararProgramaAntigo();
    Exception falha = null;
    for (int i = 0; i < 20; i++) {
      try { File.Copy(origem, Programa.Exe, true); falha = null; break; } catch (Exception e) { falha = e; Thread.Sleep(300); }
    }
    if (falha != null) throw falha;
    ExtrairBibliotecas();
    CriarAtalho(Path.Combine(Lugar(Environment.SpecialFolder.DesktopDirectory), Programa.NOME + ".lnk"));
    CriarAtalho(Path.Combine(Lugar(Environment.SpecialFolder.Programs), Programa.NOME + ".lnk"));
    if (!SemRegistro) {
      // na primeira instalação abre junto com o Windows; numa atualização respeita o que a loja escolheu
      if (!jaTinha || AbreComWindows()) AbrirComWindows(true);
      using (var k = Registry.CurrentUser.CreateSubKey(DESINST)) {
        k.SetValue("DisplayName", Programa.NOME);
        k.SetValue("DisplayVersion", Programa.VERSAO);
        k.SetValue("Publisher", "Planet Chocolate");
        k.SetValue("DisplayIcon", Programa.Exe);
        k.SetValue("InstallLocation", Programa.Pasta);
        k.SetValue("UninstallString", "\"" + Programa.Exe + "\" --desinstalar");
        k.SetValue("NoModify", 1, RegistryValueKind.DWord);
        k.SetValue("NoRepair", 1, RegistryValueKind.DWord);
      }
    }
    Programa.Registro("instalado " + Programa.VERSAO + (jaTinha ? " (atualização)" : ""));
    var p = new ProcessStartInfo(Programa.Exe);
    p.UseShellExecute = false;
    p.WorkingDirectory = Programa.Pasta;
    Process.Start(p);
  }

  public static void Desinstalar() {
    if (MessageBox.Show("Remover o aplicativo Pedidos Planet Chocolate deste computador?\n\nOs pedidos param de sair sozinhos na impressora.", Programa.NOME, MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes) return;
    Fechar();
    foreach (var f in new[] { Path.Combine(Lugar(Environment.SpecialFolder.DesktopDirectory), Programa.NOME + ".lnk"), Path.Combine(Lugar(Environment.SpecialFolder.Programs), Programa.NOME + ".lnk") }) {
      try { if (File.Exists(f)) File.Delete(f); } catch { }
    }
    if (!SemRegistro) {
      AbrirComWindows(false);
      try { Registry.CurrentUser.DeleteSubKeyTree(DESINST, false); } catch { }
    }
    // a pasta é apagada depois que este programa fechar (o próprio arquivo está em uso agora)
    var p = new ProcessStartInfo("cmd.exe", "/c ping 127.0.0.1 -n 3 >nul & rmdir /s /q \"" + Programa.Pasta + "\"");
    p.CreateNoWindow = true; p.UseShellExecute = false; p.WindowStyle = ProcessWindowStyle.Hidden;
    Process.Start(p);
    MessageBox.Show("Pronto: o aplicativo foi removido deste computador.", Programa.NOME, MessageBoxButtons.OK, MessageBoxIcon.Information);
  }

  public static bool AbreComWindows() {
    if (SemRegistro) return false;
    try { using (var k = Registry.CurrentUser.OpenSubKey(RUN)) return k != null && k.GetValue(VALOR_RUN) != null; } catch { return false; }
  }
  public static void AbrirComWindows(bool ligar) {
    if (SemRegistro) return;
    using (var k = Registry.CurrentUser.CreateSubKey(RUN)) {
      if (ligar) k.SetValue(VALOR_RUN, "\"" + Programa.Exe + "\" --inicio");
      else if (k.GetValue(VALOR_RUN) != null) k.DeleteValue(VALOR_RUN, false);
    }
  }

  // programa antigo (impressora-de-pedidos.cmd): para e sai do início do Windows, senão o pedido sairia duas vezes
  static void PararProgramaAntigo() {
    foreach (var pasta in new[] { Lugar(Environment.SpecialFolder.Startup), Lugar(Environment.SpecialFolder.DesktopDirectory) }) {
      foreach (var n in new[] { "Impressora de pedidos.lnk", "Pedidos da loja.lnk" }) {
        try { string f = Path.Combine(pasta, n); if (File.Exists(f)) File.Delete(f); } catch { }
      }
    }
    try {
      using (var q = new System.Management.ManagementObjectSearcher("SELECT ProcessId, CommandLine FROM Win32_Process WHERE Name = 'powershell.exe' OR Name = 'cmd.exe'")) {
        foreach (System.Management.ManagementBaseObject o in q.Get()) {
          string cl = Convert.ToString(o["CommandLine"]) ?? "";
          if (cl.IndexOf("PC_IMP_ARQ", StringComparison.OrdinalIgnoreCase) < 0 && cl.IndexOf("impressora-de-pedidos", StringComparison.OrdinalIgnoreCase) < 0) continue;
          try { Process.GetProcessById(Convert.ToInt32(o["ProcessId"])).Kill(); Programa.Registro("parou o programa antigo de impressão"); } catch { }
        }
      }
    } catch (Exception e) { Programa.Registro("programa antigo: " + e.Message); }
  }

  public static void ExtrairBibliotecas() {
    Directory.CreateDirectory(Programa.Pasta);
    string arq = Environment.Is64BitProcess ? "x64" : "x86";
    if (string.Equals(Environment.GetEnvironmentVariable("PROCESSOR_ARCHITECTURE"), "ARM64", StringComparison.OrdinalIgnoreCase)) arq = "arm64";
    Extrair("Core.dll", "Microsoft.Web.WebView2.Core.dll");
    Extrair("WinForms.dll", "Microsoft.Web.WebView2.WinForms.dll");
    Extrair("Loader." + arq + ".dll", "WebView2Loader.dll");
  }
  static void Extrair(string recurso, string nome) {
    string destino = Path.Combine(Programa.Pasta, nome);
    using (var s = Assembly.GetExecutingAssembly().GetManifestResourceStream(recurso)) {
      if (s == null) throw new Exception("faltou " + recurso);
      var b = new byte[s.Length]; int lidos = 0;
      while (lidos < b.Length) { int n = s.Read(b, lidos, b.Length - lidos); if (n <= 0) break; lidos += n; }
      if (File.Exists(destino)) {
        var a = File.ReadAllBytes(destino);
        if (a.Length == b.Length) { bool igual = true; for (int i = 0; i < a.Length; i++) if (a[i] != b[i]) { igual = false; break; } if (igual) return; }
      }
      File.WriteAllBytes(destino, b);
    }
  }

  static void CriarAtalho(string lnk) {
    try {
      Directory.CreateDirectory(Path.GetDirectoryName(lnk));
      dynamic sh = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
      dynamic a = sh.CreateShortcut(lnk);
      a.TargetPath = Programa.Exe;
      a.WorkingDirectory = Programa.Pasta;
      a.IconLocation = Programa.Exe + ",0";
      a.Description = "Pedidos da loja, com impressão automática";
      a.Save();
    } catch (Exception e) { Programa.Registro("atalho: " + e.Message); }
  }
}

// ---------- a janela: a página das operadoras + a ponte com a impressora ----------
class Janela : Form {
  readonly WebView2 web;
  readonly NotifyIcon bandeja;
  readonly JavaScriptSerializer json = new JavaScriptSerializer();
  readonly List<EventWaitHandle> sinais = new List<EventWaitHandle>();
  System.Windows.Forms.Timer tique;
  Uri inicio;
  bool saindo, avisouBandeja;
  readonly bool foraDaTela = Programa.Env("PLANET_APP_FORA_DA_TELA", null) != null;
  protected override bool ShowWithoutActivation { get { return foraDaTela; } }

  public Janela(bool peloWindows) {
    Text = Programa.NOME;
    try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }
    BackColor = Color.FromArgb(42, 19, 10);
    MinimumSize = new Size(820, 560);
    Size = new Size(1360, 860);
    StartPosition = FormStartPosition.CenterScreen;
    WindowState = FormWindowState.Maximized;
    // testes automáticos: abre fora da tela e sem tirar o foco de quem está usando o computador
    if (foraDaTela) { StartPosition = FormStartPosition.Manual; WindowState = FormWindowState.Normal; Location = new Point(-4000, 0); ShowInTaskbar = false; }
    web = new WebView2();
    web.Dock = DockStyle.Fill;
    web.DefaultBackgroundColor = Color.FromArgb(42, 19, 10);
    Controls.Add(web);

    bandeja = new NotifyIcon();
    bandeja.Icon = Icon;
    bandeja.Text = "Pedidos Planet Chocolate";
    var menu = new ContextMenuStrip();
    menu.Items.Add("Abrir os pedidos", null, (s, e) => Mostrar());
    menu.Items.Add(new ToolStripSeparator());
    menu.Items.Add("Sair (os pedidos param de sair na impressora)", null, (s, e) => SairDeVez());
    bandeja.ContextMenuStrip = menu;
    bandeja.DoubleClick += (s, e) => Mostrar();
    bandeja.BalloonTipClicked += (s, e) => Mostrar();
    bandeja.Visible = !foraDaTela;

    Ouvir("Mostrar", Mostrar);
    Ouvir("Sair", SairDeVez);
    Load += async (s, e) => await Iniciar();
  }

  // outra cópia aberta (ou o instalador) pede para mostrar a janela ou para fechar
  void Ouvir(string qual, Action acao) {
    var h = new EventWaitHandle(false, EventResetMode.AutoReset, "Local\\PlanetChocolatePedidos." + qual);
    sinais.Add(h);
    var t = new Thread(() => {
      while (true) {
        try { h.WaitOne(); } catch { return; }
        try { BeginInvoke(acao); } catch { }
      }
    });
    t.IsBackground = true;
    t.Start();
  }

  async Task Iniciar() {
    inicio = new Uri(Programa.Env("PLANET_APP_URL", Programa.ENDERECO));
    try {
      try { CoreWebView2Environment.SetLoaderDllFolderPath(Programa.Pasta); } catch { }
      // atrás de outras janelas ou perto do relógio, a página continua lendo os pedidos a cada 5 s;
      // o som de pedido novo toca mesmo sem ninguém ter clicado na janela
      string argumentos = "--disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows --autoplay-policy=no-user-gesture-required " + Programa.Env("PLANET_APP_ARGS", "");
      var amb = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Programa.Pasta, "navegador"), new CoreWebView2EnvironmentOptions(argumentos.Trim()));
      await web.EnsureCoreWebView2Async(amb);
    } catch (WebView2RuntimeNotFoundException) {
      MessageBox.Show("Falta um componente do Windows para abrir os pedidos (Microsoft Edge WebView2).\n\nVou abrir a página da Microsoft: baixe, instale e abra o aplicativo de novo.", Programa.NOME, MessageBoxButtons.OK, MessageBoxIcon.Warning);
      AbrirFora("https://go.microsoft.com/fwlink/p/?LinkId=2124703");
      SairDeVez();
      return;
    } catch (Exception e) {
      Programa.Registro("abrir: " + e);
      MessageBox.Show("Não deu para abrir os pedidos: " + e.Message, Programa.NOME, MessageBoxButtons.OK, MessageBoxIcon.Error);
      SairDeVez();
      return;
    }
    var w = web.CoreWebView2;
    w.Settings.IsStatusBarEnabled = false;
    w.Settings.AreDevToolsEnabled = Programa.Env("PLANET_APP_DEV", null) != null;
    w.Settings.IsPasswordAutosaveEnabled = true;
    // a página sabe que está dentro do aplicativo antes de qualquer script dela rodar
    await w.AddScriptToExecuteOnDocumentCreatedAsync("window.PLANET_APP={versao:'" + Programa.VERSAO + "'};" + Programa.Env("PLANET_APP_SCRIPT", ""));
    w.WebMessageReceived += Mensagem;
    w.NewWindowRequested += (s, e) => { e.Handled = true; AbrirFora(e.Uri); };
    w.NavigationStarting += (s, e) => { if (!Daqui(e.Uri)) { e.Cancel = true; AbrirFora(e.Uri); } };
    w.DocumentTitleChanged += (s, e) => { string t = w.DocumentTitle; Text = string.IsNullOrEmpty(t) ? Programa.NOME : t; };
    w.ProcessFailed += (s, e) => {
      Programa.Registro("página caiu: " + e.ProcessFailedKind);
      BeginInvoke(new Action(() => { try { w.Reload(); } catch { } }));
    };
    w.Navigate(inicio.AbsoluteUri);
    // relógio do aplicativo: faz a página ler os pedidos mesmo se o Windows segurar os relógios dela
    tique = new System.Windows.Forms.Timer();
    tique.Interval = 4000;
    tique.Tick += (s, e) => { try { w.ExecuteScriptAsync("window.__planetTique&&window.__planetTique()"); } catch { } };
    tique.Start();
  }

  bool Daqui(string endereco) {
    Uri u;
    if (!Uri.TryCreate(endereco, UriKind.Absolute, out u)) return true;
    if (u.Scheme == "about" || u.Scheme == "data" || u.Scheme == "blob") return true;
    if (u.Scheme == Uri.UriSchemeFile) return inicio.Scheme == Uri.UriSchemeFile;
    return string.Equals(u.Host, inicio.Host, StringComparison.OrdinalIgnoreCase) && u.Port == inicio.Port;
  }
  static void AbrirFora(string endereco) {
    Uri u;
    if (!Uri.TryCreate(endereco, UriKind.Absolute, out u)) return;
    if (u.Scheme != "http" && u.Scheme != "https" && u.Scheme != "mailto" && u.Scheme != "tel" && u.Scheme != "whatsapp") return;
    try { Process.Start(new ProcessStartInfo(u.AbsoluteUri) { UseShellExecute = true }); } catch { }
  }

  // ---------- pedidos da página para o Windows ----------
  void Mensagem(object s, CoreWebView2WebMessageReceivedEventArgs e) {
    Dictionary<string, object> m;
    try { m = json.DeserializeObject(e.WebMessageAsJson) as Dictionary<string, object>; } catch { return; }
    if (m == null) return;
    object id = m.ContainsKey("id") ? m["id"] : null;
    string tipo = Texto(m, "tipo");
    if (tipo == "impressoras") {
      var lista = new List<string>();
      string padrao = "";
      string teste = Programa.Env("PLANET_APP_IMPRESSORAS", null);
      if (teste != null) { lista.AddRange(teste.Split(';')); padrao = lista[0]; }
      else {
        try { foreach (string n in PrinterSettings.InstalledPrinters) lista.Add(n); } catch { }
        try { padrao = new PrinterSettings().PrinterName; } catch { }
      }
      var r = new Dictionary<string, object>(); r["lista"] = lista; r["padrao"] = padrao;
      Responder(id, "", r);
    } else if (tipo == "imprimir") {
      string impressora = Texto(m, "impressora"), nome = Texto(m, "nome");
      byte[] dados;
      try { dados = Convert.FromBase64String(Texto(m, "dados")); } catch { Responder(id, "pedido sem dados", null); return; }
      Task.Run(() => Imprimir(impressora, dados, nome)).ContinueWith(t => {
        string erro = t.IsFaulted ? t.Exception.GetBaseException().Message : t.Result;
        if (erro != "") Programa.Registro("não imprimiu (" + nome + "): " + erro);
        try { BeginInvoke(new Action(() => Responder(id, erro, null))); } catch { }
      });
    } else if (tipo == "info") {
      var r = new Dictionary<string, object>(); r["versao"] = Programa.VERSAO; r["inicio"] = Instalador.AbreComWindows(); r["pasta"] = Programa.Pasta;
      Responder(id, "", r);
    } else if (tipo == "iniciar") {
      try { Instalador.AbrirComWindows(m.ContainsKey("ligar") && Convert.ToBoolean(m["ligar"])); } catch (Exception x) { Responder(id, x.Message, null); return; }
      var r = new Dictionary<string, object>(); r["inicio"] = Instalador.AbreComWindows();
      Responder(id, "", r);
    } else Responder(id, "pedido desconhecido", null);
  }
  static string Texto(Dictionary<string, object> m, string k) { return m.ContainsKey(k) && m[k] != null ? Convert.ToString(m[k]) : ""; }
  void Responder(object id, string erro, Dictionary<string, object> extra) {
    var r = extra ?? new Dictionary<string, object>();
    r["id"] = id; r["ok"] = erro == ""; r["erro"] = erro;
    try { web.CoreWebView2.PostWebMessageAsJson(json.Serialize(r)); } catch { }
  }
  static string Imprimir(string impressora, byte[] dados, string nome) {
    string saida = Programa.Env("PLANET_APP_SAIDA", null);
    if (saida != null) {   // teste: grava em arquivo o que iria para a impressora
      Directory.CreateDirectory(saida);
      string limpo = System.Text.RegularExpressions.Regex.Replace(nome ?? "", @"[^\w-]", "_");
      File.WriteAllBytes(Path.Combine(saida, DateTime.Now.ToString("HHmmssfff") + "-" + limpo + "-" + System.Text.RegularExpressions.Regex.Replace(impressora ?? "", @"[^\w-]", "_") + ".bin"), dados);
      Thread.Sleep(5);
      return "";
    }
    if (string.IsNullOrEmpty(impressora)) return "escolha a impressora";
    return PlanetRaw.Enviar(impressora, dados, nome);
  }

  // ---------- fechar = continuar perto do relógio, imprimindo ----------
  protected override void OnFormClosing(FormClosingEventArgs e) {
    // o X, Alt+F4 e o "fechar janela" da barra de tarefas: só esconde (desligar o Windows e o Sair fecham de verdade)
    if (!saindo && (e.CloseReason == CloseReason.UserClosing || e.CloseReason == CloseReason.None)) { e.Cancel = true; Esconder(); return; }
    if (tique != null) tique.Stop();
    bandeja.Visible = false;
    base.OnFormClosing(e);
  }
  void Esconder() {
    Hide();
    if (avisouBandeja) return;
    avisouBandeja = true;
    bandeja.ShowBalloonTip(8000, "Os pedidos continuam saindo na impressora", "O aplicativo ficou aqui perto do relógio. Para abrir de novo, clique duas vezes no planetinha.", ToolTipIcon.Info);
  }
  void Mostrar() {
    Programa.Registro("pediu para mostrar a janela");
    if (foraDaTela) return;
    Show();
    if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Maximized;
    Activate();
    BringToFront();
  }
  void SairDeVez() { saindo = true; Close(); }
}

// ---------- envio direto para a impressora do Windows (dados RAW, sem página) ----------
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
    if (!OpenPrinter(impressora, out h, IntPtr.Zero)) return "não achei a impressora \"" + impressora + "\" (erro " + Marshal.GetLastWin32Error() + ")";
    try {
      var di = new DOCINFOW();
      di.pDocName = nome; di.pDataType = "RAW";
      if (StartDocPrinter(h, 1, di) == 0) return "a impressora recusou (erro " + Marshal.GetLastWin32Error() + ")";
      try {
        if (!StartPagePrinter(h)) return "a impressora recusou a página (erro " + Marshal.GetLastWin32Error() + ")";
        int escritos;
        bool ok = WritePrinter(h, dados, dados.Length, out escritos);
        EndPagePrinter(h);
        if (!ok || escritos != dados.Length) return "não enviou tudo (erro " + Marshal.GetLastWin32Error() + ")";
      } finally { EndDocPrinter(h); }
    } finally { ClosePrinter(h); }
    return "";
  }
}
