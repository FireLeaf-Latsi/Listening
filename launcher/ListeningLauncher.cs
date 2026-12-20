using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Text;
using System.Windows.Forms;

[assembly: AssemblyTitle("Listening")]
[assembly: AssemblyDescription("Listening launcher")]
[assembly: AssemblyProduct("Listening")]
[assembly: AssemblyFileVersion("1.9.2.0")]
[assembly: AssemblyVersion("1.9.2.0")]

namespace ListeningLauncher
{
    internal static class Program
    {
        [STAThread]
        private static void Main(string[] args)
        {
            string baseDir = AppDomain.CurrentDomain.BaseDirectory;
            string runtime = Path.Combine(baseDir, "Listening-runtime.exe");
            if (!File.Exists(runtime))
            {
                MessageBox.Show(
                    "找不到 Listening-runtime.exe。请完整解压压缩包，保持 Listening.exe、Listening-runtime.exe 和 resources 等文件在同一目录。",
                    "Listening",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error);
                Environment.Exit(1);
                return;
            }

            // Electron 45 仍需要显式跳过 stdio 初始化；Windows 的 NUL 设备不可用时，
            // 不传这个参数会在 Electron 原生启动阶段崩溃。Electron 46 才改为自动处理。
            // 另外，本机 Windows 环境下 GPU 子进程的沙箱无法正常读取安装目录时会崩溃循环，
            // 表现为托盘图标一闪就退出；只关闭 GPU 进程的沙箱，应用即可稳定运行。
            StringBuilder arguments = new StringBuilder("--no-stdio-init --disable-gpu-sandbox");
            foreach (string arg in args)
            {
                arguments.Append(' ').Append(QuoteArgument(arg));
            }

            try
            {
                ProcessStartInfo startInfo = new ProcessStartInfo
                {
                    FileName = runtime,
                    Arguments = arguments.ToString(),
                    WorkingDirectory = baseDir,
                    UseShellExecute = false
                };
                Process.Start(startInfo);
            }
            catch (Exception ex)
            {
                MessageBox.Show(
                    "无法启动 Listening：\r\n" + ex.Message,
                    "Listening",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error);
                Environment.Exit(1);
            }
        }

        private static string QuoteArgument(string value)
        {
            if (string.IsNullOrEmpty(value)) return "\"\"";
            if (value.IndexOfAny(new[] { ' ', '\t', '\n', '\r', '"' }) < 0) return value;
            return "\"" + value.Replace("\\", "\\\\").Replace("\"", "\\\"") + "\"";
        }
    }
}
