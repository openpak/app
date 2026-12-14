using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using System.Diagnostics;
using System.Runtime.InteropServices;

namespace OpenPak.Community;

internal sealed class CommunityWindow : Form
{
    const string Origin = "https://openpak.org";
    const string Home = Origin + "/account/community";
    readonly WebView2 web = new() { Dock = DockStyle.Fill };
    readonly NotifyIcon tray = new() { Text = "OpenPak" };
    readonly ContextMenuStrip menu = new();
    readonly System.Windows.Forms.Timer clock = new() { Interval = 15000 };
    readonly Icon normal = Icon.ExtractAssociatedIcon(Application.ExecutablePath)!;
    readonly Icon badge;
    readonly string profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "OpenPak", "Community");
    bool quiet, quitting, polling;
    int unread;

    [DllImport("user32.dll")]
    static extern bool DestroyIcon(IntPtr icon);

    static Icon Badged(Icon icon)
    {
        using var bitmap = icon.ToBitmap();
        using (var g = Graphics.FromImage(bitmap))
            g.FillEllipse(Brushes.Crimson, bitmap.Width * .6f, 0, bitmap.Width * .4f, bitmap.Height * .4f);
        var handle = bitmap.GetHicon();
        try { return (Icon)Icon.FromHandle(handle).Clone(); }
        finally { DestroyIcon(handle); }
    }

    static bool Trusted(string? address) => Uri.TryCreate(address, UriKind.Absolute, out var u)
        && u.Scheme == "https" && u.Host == "openpak.org" && u.IsDefaultPort && u.UserInfo.Length == 0;

    static void External(string address)
    {
        if (Uri.TryCreate(address, UriKind.Absolute, out var u) && u.Scheme == "https" && u.UserInfo.Length == 0)
            Process.Start(new ProcessStartInfo(u.AbsoluteUri) { UseShellExecute = true });
    }

    void RestoreWindow()
    {
        Show();
        if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
        Activate();
    }

    void ShowCount(int count)
    {
        if (IsDisposed) return;
        if (count > unread && !quiet && !Visible)
            tray.ShowBalloonTip(3000, "OpenPak", "New Community activity", ToolTipIcon.Info);
        unread = count;
        tray.Icon = count > 0 && !quiet ? badge : normal;
        tray.Text = quiet ? "OpenPak · Do not disturb" : $"OpenPak · {count} unread channels";
    }

    async Task Poll(bool mark = false)
    {
        if (polling || web.CoreWebView2 is not { } browser || !Trusted(browser.Source)) return;
        polling = true;
        try
        {
            var script = """
                (() => {
                  if (location.origin !== 'https://openpak.org') return 0;
                  const root=document.getElementById('community');
                  const mark=MARK_READ;
                  if(root) {
                    document.dispatchEvent(new Event(mark?'community-read-all':'community-refresh'));
                    return Number(root.dataset.unread||0);
                  }
                  const csrf=document.querySelector('form[action="/logout"] input[name="csrf"]')?.value;
                  if(!csrf)return 0;
                  fetch('/account/community',{method:'POST',redirect:'error',
                    body:new URLSearchParams({csrf,command:JSON.stringify({action:mark?'read_all':'list'})})})
                    .then(r=>r.json()).then(s=>window.communityCount=s.channels.filter(c=>c.unread&&!c.muted).length)
                    .catch(()=>window.communityCount=0);
                  return Number(window.communityCount||0);
                })()
                """.Replace("MARK_READ", mark ? "true" : "false");
            var url = browser.Source;
            var result = await browser.ExecuteScriptAsync(script);
            if (!IsDisposed && browser.Source == url)
                ShowCount(int.TryParse(result, out int n) ? n : 0);
        }
        catch (Exception e) when (e is InvalidOperationException or COMException) { ShowCount(0); }
        finally { polling = false; }
    }

    async Task StartWeb()
    {
        try
        {
            var env = await CoreWebView2Environment.CreateAsync(userDataFolder: Path.Combine(profile, "WebView"));
            if (IsDisposed) return;
            await web.EnsureCoreWebView2Async(env);
            if (IsDisposed) return;
            var browser = web.CoreWebView2;
            browser.NavigationStarting += (_, e) =>
            {
                ShowCount(0);
                if (Trusted(e.Uri)) return;
                e.Cancel = true;
                if (e.IsUserInitiated && !e.IsRedirected) External(e.Uri);
            };
            browser.NewWindowRequested += (_, e) =>
            {
                e.Handled = true;
                if (e.IsUserInitiated) External(e.Uri);
            };
            browser.NavigationCompleted += async (_, _) => await Poll();
            browser.Navigate(Home);
            clock.Start();
        }
        catch (Exception e) when (e is WebView2RuntimeNotFoundException or COMException or InvalidOperationException)
        {
            if (IsDisposed) return;
            MessageBox.Show(this, "OpenPak could not start Microsoft Edge WebView2. Install or repair the Evergreen Runtime and retry.", Text);
            quitting = true;
            Close();
        }
    }

    CommunityWindow()
    {
        Text = "OpenPak Community";
        Width = 1080;
        Height = 780;
        Icon = normal;
        badge = Badged(normal);
        Directory.CreateDirectory(profile);
        string muteFile = Path.Combine(profile, "quiet");
        quiet = File.Exists(muteFile);
        var bar = new ToolStrip { GripStyle = ToolStripGripStyle.Hidden };
        Controls.Add(web);
        Controls.Add(bar);
        bar.Items.Add("Back", null, (_, _) => { if (web.CanGoBack) web.GoBack(); });
        bar.Items.Add("Reload", null, (_, _) => web.CoreWebView2?.Reload());
        menu.Items.Add("Show OpenPak", null, (_, _) => RestoreWindow());
        void Link(string label, string url)
        {
            void Open(object? sender, EventArgs e) { RestoreWindow(); web.CoreWebView2?.Navigate(url); }
            menu.Items.Add(label, null, Open);
            bar.Items.Add(label, null, Open);
        }
        Link("Pakka Updates", Home);
        Link("Messages", Origin + "/account/chat");
        Link("Help", Origin + "/help");
        var mute = new ToolStripMenuItem("Do not disturb") { Checked = quiet, CheckOnClick = true };
        mute.CheckedChanged += (_, _) =>
        {
            quiet = mute.Checked;
            if (quiet) File.WriteAllText(muteFile, "1"); else File.Delete(muteFile);
            ShowCount(unread);
        };
        menu.Items.Add(mute);
        menu.Items.Add("Mark all as read", null, async (_, _) => await Poll(true));
        menu.Items.Add("Quit OpenPak", null, (_, _) => { quitting = true; Close(); });
        tray.ContextMenuStrip = menu;
        tray.MouseClick += (_, e) => { if (e.Button == MouseButtons.Left) RestoreWindow(); };
        tray.BalloonTipClicked += (_, _) => RestoreWindow();
        ShowCount(0);
        tray.Visible = true;
        clock.Tick += async (_, _) => await Poll();
        FormClosing += (_, e) =>
        {
            if (quitting || e.CloseReason != CloseReason.UserClosing) return;
            e.Cancel = true;
            string explained = Path.Combine(profile, "explained");
            if (!File.Exists(explained))
            {
                MessageBox.Show(this, "OpenPak keeps running in the system tray. Choose Quit OpenPak there to exit.", Text);
                File.WriteAllText(explained, "1");
            }
            Hide();
        };
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing && !IsDisposed)
        {
            clock.Dispose();
            tray.Visible = false;
            tray.Dispose();
            menu.Dispose();
            badge.Dispose();
            normal.Dispose();
        }
        base.Dispose(disposing);
    }

    [STAThread]
    static int Main(string[] args)
    {
        ApplicationConfiguration.Initialize();
        if (args.Contains("--test-state"))
        {
            using var test = new CommunityWindow();
            test.quiet = true;
            test.ShowCount(2);
            if (test.tray.Icon != test.normal || !Trusted(Home) || Trusted("https://openpak.org.invalid") ||
                Trusted("http://openpak.org") || Trusted("https://openpak.org:444")) return 1;
            test.quiet = false;
            test.ShowCount(2);
            return test.tray.Icon == test.badge ? 0 : 2;
        }
        using var window = new CommunityWindow();
        window.Shown += async (_, _) => await window.StartWeb();
        Application.Run(window);
        return 0;
    }
}
