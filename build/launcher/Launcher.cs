using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Text;
using System.Windows.Forms;

[assembly: AssemblyTitle("2027 日历记事本")]
[assembly: AssemblyProduct("2027 日历记事本")]
[assembly: AssemblyCompany("Personal")]
[assembly: AssemblyDescription("2027 日历记事本启动器")]
[assembly: AssemblyVersion("1.0.2.0")]
[assembly: AssemblyFileVersion("1.0.2.0")]

namespace CalendarNotebookLauncher
{
    internal static class Program
    {
        [STAThread]
        private static int Main(string[] args)
        {
            string baseDir = AppDomain.CurrentDomain.BaseDirectory;
            string runtime = Path.Combine(baseDir, "2027日历记事本.exe");
            if (!File.Exists(runtime))
            {
                MessageBox.Show("未找到 2027日历记事本.exe，请重新安装“2027 日历记事本”。", "2027 日历记事本", MessageBoxButtons.OK, MessageBoxIcon.Error);
                return 1;
            }

            ProcessStartInfo startInfo = new ProcessStartInfo();
            startInfo.FileName = runtime;
            startInfo.WorkingDirectory = baseDir;
            startInfo.UseShellExecute = false;

            // 从 IDE / 自动化终端启动时可能继承 ELECTRON_RUN_AS_NODE=1；
            // 这会让 Electron 内核以纯 Node 模式运行并报 "bad option: --no-sandbox"。
            startInfo.EnvironmentVariables.Remove("ELECTRON_RUN_AS_NODE");

            // Chromium's sandbox crashes with STATUS_BREAKPOINT (0x80000003) on
            // some Windows machines. The app only loads bundled local content,
            // so always start the Electron runtime with --no-sandbox.
            StringBuilder arguments = new StringBuilder("--no-sandbox");
            foreach (string arg in args)
            {
                arguments.Append(' ');
                arguments.Append(QuoteArgument(arg));
            }
            startInfo.Arguments = arguments.ToString();

            try
            {
                Process.Start(startInfo);
            }
            catch (Exception ex)
            {
                MessageBox.Show("启动失败：" + ex.Message, "2027 日历记事本", MessageBoxButtons.OK, MessageBoxIcon.Error);
                return 1;
            }
            return 0;
        }

        private static string QuoteArgument(string arg)
        {
            if (arg.Length > 0 && arg.IndexOfAny(new char[] { ' ', '\t', '\n', '\v', '"' }) < 0)
            {
                return arg;
            }
            StringBuilder sb = new StringBuilder();
            sb.Append('"');
            int backslashes = 0;
            foreach (char c in arg)
            {
                if (c == '\\')
                {
                    backslashes++;
                    continue;
                }
                if (c == '"')
                {
                    sb.Append('\\', backslashes * 2 + 1);
                    sb.Append('"');
                    backslashes = 0;
                    continue;
                }
                if (backslashes > 0)
                {
                    sb.Append('\\', backslashes);
                    backslashes = 0;
                }
                sb.Append(c);
            }
            sb.Append('\\', backslashes * 2);
            sb.Append('"');
            return sb.ToString();
        }
    }
}
