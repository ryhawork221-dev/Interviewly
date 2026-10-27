using System;
using System.Diagnostics;
using System.IO;
using System.Text;

static class Program
{
    static int Main(string[] args)
    {
        string dir = AppDomain.CurrentDomain.BaseDirectory;
        string configPath = Path.Combine(dir, "protocol-host.txt");
        if (!File.Exists(configPath)) return 1;

        string exec = null;
        string app = null;
        string cwd = null;
        foreach (string raw in File.ReadAllLines(configPath))
        {
            string line = raw.Trim();
            if (line.StartsWith("exec=")) exec = line.Substring(5);
            else if (line.StartsWith("app=")) app = line.Substring(4);
            else if (line.StartsWith("cwd=")) cwd = line.Substring(4);
        }
        if (string.IsNullOrEmpty(exec) || string.IsNullOrEmpty(app)) return 1;

        var start = new ProcessStartInfo();
        start.FileName = exec;
        start.WorkingDirectory = string.IsNullOrEmpty(cwd) ? Path.GetDirectoryName(app) : cwd;
        start.UseShellExecute = false;
        var arguments = new StringBuilder(Quote(app));
        foreach (string arg in args)
        {
            arguments.Append(' ');
            arguments.Append(Quote(arg));
        }
        start.Arguments = arguments.ToString();
        Process.Start(start);
        return 0;
    }

    static string Quote(string arg)
    {
        if (string.IsNullOrEmpty(arg)) return "\"\"";
        if (arg.IndexOf(' ') < 0 && arg.IndexOf('\t') < 0 && arg.IndexOf('"') < 0) return arg;
        var sb = new StringBuilder();
        sb.Append('"');
        int slashes = 0;
        foreach (char c in arg)
        {
            if (c == '\\')
            {
                slashes++;
                continue;
            }
            if (c == '"')
            {
                sb.Append('\\', slashes * 2 + 1);
                sb.Append('"');
                slashes = 0;
                continue;
            }
            if (slashes > 0)
            {
                sb.Append('\\', slashes);
                slashes = 0;
            }
            sb.Append(c);
        }
        if (slashes > 0) sb.Append('\\', slashes * 2);
        sb.Append('"');
        return sb.ToString();
    }
}
