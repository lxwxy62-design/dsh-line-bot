using System;
using System.Collections;
using System.Collections.Generic;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Win32;

internal static class Launcher
{
    private const string Version = "1.1.6";
    private const string ProductTitle = "DSH Line Bot (微信 & QQ 通道) v" + Version + " 安装程序";
    private const string TgzFileName = "shuangjin-dsh-weixin-" + Version + "-standalone.tgz";
    private const string PackageName = "@shuangjin/dsh-weixin";

    [STAThread]
    private static int Main(string[] args)
    {
        bool quiet = false;
        bool rollback = false;
        bool recover = false;
        bool uninstall = false;
        string testPauseAt = null;
        bool testFailAfterBackup = false;
        bool testFailOnConfig = false;
        bool testFailOnDirSwap = false;
        string resultPath = null;
        string overrideHome = null;
        string overrideAppData = null;

        for (int i = 0; i < args.Length; i++)
        {
            string arg = args[i];
            if (arg == "--quiet" || arg == "/S" || arg == "/quiet") { quiet = true; continue; }
            if (arg == "--rollback") { rollback = true; quiet = true; continue; }
            if (arg == "--recover") { recover = true; quiet = true; continue; }
            if (arg == "--uninstall") { uninstall = true; quiet = true; continue; }
            if (arg == "--test-pause-at" && i + 1 < args.Length) { testPauseAt = args[++i]; quiet = true; continue; }
            if (arg == "--test-fail-after-backup") { testFailAfterBackup = true; quiet = true; continue; }
            if (arg == "--test-fail-on-config") { testFailOnConfig = true; quiet = true; continue; }
            if (arg == "--test-fail-on-dir-swap") { testFailOnDirSwap = true; quiet = true; continue; }
            if (arg == "--result" && i + 1 < args.Length) { resultPath = args[++i]; continue; }
            if (arg == "--home" && i + 1 < args.Length) { overrideHome = args[++i]; continue; }
            if (arg == "--appdata" && i + 1 < args.Length) { overrideAppData = args[++i]; continue; }
            return 2;
        }

        if (recover && (rollback || uninstall)) return 2;
        if (rollback && uninstall) return 2;
        bool hasTestHook = testPauseAt != null || testFailAfterBackup || testFailOnConfig || testFailOnDirSwap;
        if (hasTestHook &&
            (String.IsNullOrEmpty(overrideHome) || String.IsNullOrEmpty(overrideAppData) ||
             !IsTestPath(overrideHome) || !IsTestPath(overrideAppData) ||
             (!String.IsNullOrEmpty(resultPath) && !IsTestPath(resultPath))))
            return 2;
        if (testPauseAt != null &&
            (String.IsNullOrEmpty(resultPath) || !IsTestPath(resultPath) ||
             recover || (testPauseAt != "after-old-directory" && testPauseAt != "after-new-directory" &&
                         testPauseAt != "after-profile" && testPauseAt != "after-commit")))
            return 2;

        if (quiet)
        {
            try
            {
                Action<string> pause = testPauseAt == null ? (Action<string>)null : point =>
                {
                    if (point != testPauseAt) return;
                    WriteResult(resultPath, true, point);
                    System.Threading.Thread.Sleep(System.Threading.Timeout.Infinite);
                };
                string msg;
                if (recover) msg = PerformRecovery(overrideHome, overrideAppData);
                else if (uninstall) msg = PerformUninstall(overrideHome, overrideAppData, pause);
                else if (rollback) msg = PerformRollback(overrideHome, overrideAppData, pause);
                else msg = PerformInstall(overrideHome, overrideAppData, testFailAfterBackup, testFailOnConfig, testFailOnDirSwap, pause);
                WriteResult(resultPath, true, msg);
                return 0;
            }
            catch (Exception ex)
            {
                string detail = Environment.GetEnvironmentVariable("DSHLB_DEBUG") == "1" ? ex.ToString() : DescribeFailure(ex);
                WriteResult(resultPath, false, detail);
                return 1;
            }
        }

        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        using (var form = new InstallerForm(overrideHome, overrideAppData))
        {
            Application.Run(form);
            return form.ExitCode;
        }
    }

    private static bool IsTestPath(string path)
    {
        string temp = Path.GetFullPath(Path.GetTempPath()).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
        return Path.GetFullPath(path).StartsWith(temp, StringComparison.OrdinalIgnoreCase);
    }

    private static void WriteResult(string path, bool ok, string message)
    {
        if (String.IsNullOrEmpty(path)) return;
        try
        {
            var payload = new Dictionary<string, object>
            {
                { "ok", ok },
                { "version", Version },
                { "message", message ?? "" }
            };
            Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(path)));
            File.WriteAllText(path, JsonHelper.Serialize(payload) + "\n", new UTF8Encoding(false));
        }
        catch { }
    }

    private static string ResolveHome(string overrideHome)
    {
        string p = !String.IsNullOrEmpty(overrideHome)
            ? overrideHome
            : Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
        if (String.IsNullOrEmpty(p))
            throw new InvalidOperationException("无法读取当前系统用户目录。");
        return Path.GetFullPath(p);
    }

    private static string ResolveAppData(string overrideAppData)
    {
        string p = !String.IsNullOrEmpty(overrideAppData)
            ? overrideAppData
            : Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        if (String.IsNullOrEmpty(p))
            throw new InvalidOperationException("无法读取当前系统 LocalAppData 目录。");
        return Path.GetFullPath(p);
    }

    private sealed class InstallPaths
    {
        internal readonly string Home, DshRoot, DshPackages, Packages, Backups, Latest, Profile, Scope, Plugin, Journal;
        private readonly string store;

        internal InstallPaths(string home, string appData, bool honorDshHome = true)
        {
            Home = home;
            // DSH 自身用 DSH_HOME 覆盖用户目录（空值视为未设置），安装位置必须跟着走，
            // 否则自定义 DSH_HOME 的机器会把插件装进一个 DSH 永远不读取的目录。
            // 显式 --home 用于隔离测试，此时不读 DSH_HOME，避免装到测试沙箱之外。
            string dshHome = honorDshHome ? Environment.GetEnvironmentVariable("DSH_HOME") : null;
            if (!String.IsNullOrWhiteSpace(dshHome))
            {
                string expanded = dshHome.Trim();
                if (expanded == "~") expanded = home;
                else if (expanded.StartsWith("~/", StringComparison.Ordinal) || expanded.StartsWith("~\\", StringComparison.Ordinal))
                    expanded = Path.Combine(home, expanded.Substring(2));
                DshRoot = Path.GetFullPath(expanded);
            }
            else
            {
                DshRoot = Path.Combine(home, ".dsh");
            }
            DshPackages = Path.Combine(DshRoot, "packages");
            string profileDir = Path.Combine(DshRoot, "profiles", "desktop");
            Profile = Path.Combine(profileDir, "package.json");
            bool isDefaultDshRoot = PathsEqual(DshRoot, Path.Combine(home, ".dsh"));
            store = Path.Combine(appData, "DSH-Line-Bot");
            if (!isDefaultDshRoot)
            {
                string profileNs = Sha256Hex(Profile.ToLowerInvariant()).Substring(0, 16);
                store = Path.Combine(store, "profiles", profileNs);
            }
            Packages = Path.Combine(store, "packages");
            Backups = Path.Combine(store, "backups");
            Latest = Path.Combine(Backups, "latest");
            Scope = Path.Combine(profileDir, "node_modules", "@shuangjin");
            Plugin = Path.Combine(Scope, "dsh-weixin");
            Journal = Path.Combine(store, "transaction.json");
        }

        internal FileStream Enter()
        {
            Directory.CreateDirectory(store);
            try
            {
                // The OS releases the lock even when the process is forcibly terminated.
                return File.Open(Path.Combine(store, "installer.lock"), FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None);
            }
            catch (IOException ex)
            {
                throw new IOException("无法取得安装锁，请关闭其他安装程序后重试：" + ex.Message, ex);
            }
        }
    }

    private sealed class InstallTransaction
    {
        internal string Id, Action, State, PackageFile, UninstallProfileHash;
        internal bool KeepLatest;

        internal string Pending(InstallPaths paths) { return Path.Combine(paths.Backups, "pending-" + Id); }
        internal string PriorLatest(InstallPaths paths) { return Path.Combine(paths.Backups, "old-" + Id); }
        internal string Stage(InstallPaths paths) { return Path.Combine(paths.Scope, ".dsh-weixin-stage-" + Id); }
        internal string Aside(InstallPaths paths) { return Path.Combine(paths.Scope, ".dsh-weixin-old-" + Id); }
        internal string ApplyPackage(InstallPaths paths) { return Path.Combine(paths.Packages, PackageFile); }
        internal string RestoreStage(InstallPaths paths) { return Path.Combine(paths.Scope, ".dsh-weixin-restore-" + Id); }
        internal string RestoreAside(InstallPaths paths) { return Path.Combine(paths.Scope, ".dsh-weixin-retired-" + Id); }
    }

    internal static string PerformInstall(string overrideHome = null, string overrideAppData = null,
        bool testFailAfterBackup = false, bool testFailOnConfig = false, bool testFailOnDirSwap = false, Action<string> pause = null)
    {
        var paths = new InstallPaths(ResolveHome(overrideHome), ResolveAppData(overrideAppData), String.IsNullOrEmpty(overrideHome));
        using (paths.Enter())
        {
            RecoverInterruptedOperation(paths);
            Directory.CreateDirectory(paths.Packages);
            Directory.CreateDirectory(paths.Backups);
            Directory.CreateDirectory(paths.Scope);

            byte[] payload;
            using (Stream stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("plugin.tgz"))
            {
                if (stream == null) throw new InvalidDataException("内嵌安装包资源缺失 (plugin.tgz)。");
                using (var buffer = new MemoryStream())
                {
                    stream.CopyTo(buffer);
                    payload = buffer.ToArray();
                }
            }
            using (SHA256 sha = SHA256.Create())
            {
                string actual = BitConverter.ToString(sha.ComputeHash(payload)).Replace("-", "").ToLowerInvariant();
                if (actual != PayloadHash.Value) throw new InvalidDataException("安装包 SHA-256 校验未通过 (" + actual + ")。");
            }

            string defaultWorkspace = Path.Combine(paths.DshRoot, "line bot");
            Directory.CreateDirectory(defaultWorkspace);

            var tx = new InstallTransaction
            {
                Id = Guid.NewGuid().ToString("N"), Action = "install", State = "applying", PackageFile = TgzFileName
            };
            string pending = tx.Pending(paths);
            string stage = tx.Stage(paths);
            string installedPackage = tx.ApplyPackage(paths);
            // profile 的 file: 依赖必须指向一个不会被用户清理 AppData 时误删的位置，
            // 否则 DSH 下次启动会解析不到插件而静默跳过它。
            string durablePackage = Path.Combine(paths.DshPackages, TgzFileName);
            string fileSpec = MakeLocalFileSpec(durablePackage);
            int extractedCount;
            try
            {
                var snapshot = CaptureBackup(paths, tx);
                tx.KeepLatest = ShouldKeepLatest(paths, snapshot, installedPackage);
                Directory.CreateDirectory(stage);
                extractedCount = ExtractTarGzPackage(payload, stage);
                if (extractedCount < 300 || !String.Equals(ReadPluginVersion(stage), Version, StringComparison.Ordinal))
                    throw new InvalidDataException("解压文件内容或版本校验失败 (" + extractedCount + ")。");
                // Publish the journal before the first change to any live path.
                WriteTransaction(paths, tx);
            }
            catch
            {
                if (!File.Exists(paths.Journal))
                {
                    TryDeleteDirectory(paths.Backups, pending);
                    TryDeleteDirectory(paths.Scope, stage);
                }
                throw;
            }

            try
            {
                WriteAtomically(installedPackage, payload);
                Directory.CreateDirectory(DirectoryOf(durablePackage));
                WriteAtomically(durablePackage, payload);
                if (Directory.Exists(LongPath(paths.Plugin))) Directory.Move(LongPath(paths.Plugin), LongPath(tx.Aside(paths)));
                if (pause != null) pause("after-old-directory");
                if (testFailOnDirSwap)
                    throw new IOException("Simulated directory swap interruption before moving staged dir (--test-fail-on-dir-swap).");
                Directory.Move(LongPath(stage), LongPath(paths.Plugin));
                if (pause != null) pause("after-new-directory");
                if (testFailAfterBackup)
                    throw new InvalidOperationException("Simulated upgrade interruption after swap (--test-fail-after-backup).");
                UpdateDesktopPackageJson(paths.Profile, PackageName, fileSpec, true, true, testFailOnConfig);
                if (pause != null) pause("after-profile");

                tx.State = "committed";
                WriteTransaction(paths, tx);
                if (pause != null) pause("after-commit");
                PromoteBackup(paths, tx);
                CompleteTransaction(paths, tx);
            }
            catch (Exception ex)
            {
                try
                {
                    // The on-disk state is authoritative if publishing the commit itself failed.
                    bool committed = ReadTransaction(paths).State == "committed";
                    RecoverInterruptedOperation(paths);
                    if (committed)
                    {
                        return "已成功安装 @shuangjin/dsh-weixin v" + Version + "，并完成提交后的备份恢复。";
                    }
                }
                catch (Exception recoveryError)
                {
                    throw new InvalidOperationException(
                        "安装未完成（" + ex.Message + "）；恢复失败（" + recoveryError.Message +
                        "）。恢复记录已保留，请关闭 DSH 后重新运行安装程序或使用 --recover。", ex);
                }
                throw new InvalidOperationException("安装中断并已自动恢复原有状态：" + DescribeFailure(ex), ex);
            }

            PruneOldPackages(paths, installedPackage, durablePackage);
            PruneOldBackups(paths);
            return "已成功安装 @shuangjin/dsh-weixin v" + Version + "（共 " + extractedCount + " 个文件）\n"
                 + "• 隔离包路径：" + installedPackage + "\n"
                 + "• 插件安装目录：" + paths.Plugin + "\n"
                 + "• 默认工作区：" + defaultWorkspace + "\n"
                 + "• 请完全退出并重新打开 DSH（DeepSeek Harness）后生效。";
        }
    }

    internal static string PerformRollback(string overrideHome = null, string overrideAppData = null, Action<string> pause = null)
    {
        var paths = new InstallPaths(ResolveHome(overrideHome), ResolveAppData(overrideAppData), String.IsNullOrEmpty(overrideHome));
        using (paths.Enter())
        {
            // A recovery requested by Rollback stops after repairing the interrupted operation.
            string recovered = RecoverInterruptedOperation(paths);
            if (recovered != null) return recovered;

            var snapshot = ReadBackup(paths.Latest, paths.Profile);
            // A rollback that cannot start must not leave a forward-only recovery record.
            EnsureRollbackPackageAvailable(paths, paths.Latest, JsonHelper.GetString(snapshot, "prevDep"));
            var tx = new InstallTransaction
            {
                Id = Guid.NewGuid().ToString("N"), Action = "rollback", State = "applying", PackageFile = TgzFileName
            };
            WriteTransaction(paths, tx);
            try
            {
                RestoreFromBackup(paths, tx, paths.Latest, false, pause);
                CompleteTransaction(paths, tx);
            }
            catch (Exception ex)
            {
                throw new IOException("回滚未完成，恢复记录已保留。请关闭 DSH 后使用 --recover 继续：" + ex.Message, ex);
            }
            return "已恢复到上一版本备份。可读取的实时配置只改动本插件；配置损坏时使用安装前快照。";
        }
    }

    private static string PerformRecovery(string overrideHome, string overrideAppData)
    {
        var paths = new InstallPaths(ResolveHome(overrideHome), ResolveAppData(overrideAppData), String.IsNullOrEmpty(overrideHome));
        using (paths.Enter())
            return RecoverInterruptedOperation(paths) ?? "没有需要恢复的安装、卸载或回滚操作。";
    }

    internal static string PerformUninstall(string overrideHome = null, string overrideAppData = null, Action<string> pause = null)
    {
        var paths = new InstallPaths(ResolveHome(overrideHome), ResolveAppData(overrideAppData), String.IsNullOrEmpty(overrideHome));
        using (paths.Enter())
        {
            string recovered = RecoverInterruptedOperation(paths);

            // 先解析现有配置：profile 损坏时宁可停下，也不要在插件目录已经挪走后再失败。
            Dictionary<string, object> live = null;
            byte[] originalProfile = null;
            bool hadDep = false, inBundles = false;
            string dep = null;
            if (File.Exists(LongPath(paths.Profile)))
            {
                originalProfile = File.ReadAllBytes(LongPath(paths.Profile));
                using (var reader = new StreamReader(new MemoryStream(originalProfile), Encoding.UTF8))
                    live = JsonHelper.ParseObject(reader.ReadToEnd());
                ReadPluginSettings(live, out hadDep, out dep, out inBundles);
            }

            bool removed = false;
            var tx = new InstallTransaction
            {
                Id = Guid.NewGuid().ToString("N"), Action = "uninstall", State = "applying", PackageFile = TgzFileName
            };
            // Only the plugin settings may need undoing. Keep the original profile until commit.
            if (hadDep || inBundles)
            {
                WriteAtomically(Path.Combine(tx.Pending(paths), "package.json"), originalProfile);
                using (var stream = new MemoryStream(originalProfile)) tx.UninstallProfileHash = Sha256Hex(stream);
            }
            try { WriteTransaction(paths, tx); }
            catch
            {
                if (!File.Exists(LongPath(paths.Journal))) TryDeleteDirectory(paths.Backups, tx.Pending(paths));
                throw;
            }
            try
            {
                if (Directory.Exists(LongPath(paths.Plugin)))
                {
                    Directory.Move(LongPath(paths.Plugin), LongPath(tx.Aside(paths)));
                    removed = true;
                }
                if (pause != null) pause("after-old-directory");
                if (live != null && (hadDep || inBundles))
                {
                    SetPluginSettings(live, PackageName, dep, false, false);
                    WriteAtomically(paths.Profile, new UTF8Encoding(false).GetBytes(JsonHelper.Serialize(live) + "\n"));
                }
                if (pause != null) pause("after-profile");
                tx.State = "committed";
                WriteTransaction(paths, tx);
                if (pause != null) pause("after-commit");
            }
            catch
            {
                RecoverInterruptedOperation(paths);
                throw;
            }
            RecoverInterruptedOperation(paths);
            string suffix = recovered == null ? "" : "\n（上次中断的操作已自动恢复）";
            return (removed ? "已卸载 @shuangjin/dsh-weixin。" : "未发现已安装的 @shuangjin/dsh-weixin，已清理残留配置。") + suffix +
                "\n• 会话、工作区与「line bot」目录中的数据均已保留。\n• 请完全退出并重新打开 DSH（DeepSeek Harness）后生效。";
        }
    }

    private static void UndoUninstall(InstallPaths paths, InstallTransaction tx)
    {
        string aside = LongPath(tx.Aside(paths));
        if (Directory.Exists(aside)) Directory.Move(aside, LongPath(paths.Plugin));
        string saved = LongPath(Path.Combine(tx.Pending(paths), "package.json"));
        if (tx.UninstallProfileHash == null) return;
        if (!File.Exists(saved) || FileSha256(saved) != tx.UninstallProfileHash)
            throw new InvalidDataException("卸载前配置快照缺失或 SHA-256 校验失败。");
        var before = JsonHelper.ParseObject(File.ReadAllText(saved, Encoding.UTF8));
        bool hadDep, inBundles, currentHadDep, currentInBundles;
        string dep, currentDep;
        ReadPluginSettings(before, out hadDep, out dep, out inBundles);
        string currentText = File.ReadAllText(LongPath(paths.Profile), Encoding.UTF8);
        var current = JsonHelper.ParseObject(currentText);
        ReadPluginSettings(current, out currentHadDep, out currentDep, out currentInBundles);
        if (currentHadDep == hadDep && currentDep == dep && currentInBundles == inBundles) return;
        SetPluginSettings(before, PackageName, dep, false, false);
        if (currentText == JsonHelper.Serialize(before) + "\n")
        {
            // No other edits since the interruption. Restore original order, formatting and BOM.
            WriteAtomically(paths.Profile, File.ReadAllBytes(saved));
            return;
        }
        SetPluginSettings(current, PackageName, dep, hadDep, inBundles);
        WriteAtomically(paths.Profile, new UTF8Encoding(false).GetBytes(JsonHelper.Serialize(current) + "\n"));
    }

    private static void FinishUninstall(InstallPaths paths, InstallTransaction tx)
    {
        // Keep the journal until cleanup succeeds so --recover can retry a locked file.
        DeleteDirectoryUnder(paths.Scope, tx.Aside(paths));
        if (Directory.Exists(LongPath(paths.Backups)))
        {
            DeleteDirectoryUnder(paths.Backups, paths.Latest);
            foreach (string pattern in new[] { "pending-*", "old-*" })
                foreach (string directory in Directory.GetDirectories(LongPath(paths.Backups), pattern))
                    DeleteDirectoryUnder(paths.Backups, directory);
        }
        foreach (string dir in new[] { paths.Packages, paths.DshPackages })
        {
            if (!Directory.Exists(LongPath(dir))) continue;
            foreach (string tgz in Directory.GetFiles(LongPath(dir), "shuangjin-dsh-weixin-*.tgz"))
                if (IsManagedPackageName(Path.GetFileName(tgz))) File.Delete(tgz);
        }
    }

    private static string RecoverInterruptedOperation(InstallPaths paths)
    {
        var tx = ReadTransaction(paths);
        if (tx == null) return null;
        string message;
        if (tx.Action == "uninstall")
        {
            if (tx.State == "committed") FinishUninstall(paths, tx);
            else UndoUninstall(paths, tx);
            message = tx.State == "committed" ? "已完成上次卸载的清理。" : "已恢复上次卸载前的插件及配置。";
        }
        else if (tx.Action == "rollback")
        {
            RestoreFromBackup(paths, tx, paths.Latest, false, null);
            message = "已继续并完成上次中断的回滚。";
        }
        else if (tx.State == "committed")
        {
            PromoteBackup(paths, tx);
            message = "已完成上次安装提交及上一版本备份。";
        }
        else
        {
            RestoreFromBackup(paths, tx, tx.Pending(paths), true, null);
            message = "已恢复上次安装前的插件及配置。";
        }
        CompleteTransaction(paths, tx);
        return message;
    }

    private static void WriteTransaction(InstallPaths paths, InstallTransaction tx)
    {
        var record = new Dictionary<string, object>
        {
            { "schemaVersion", 1 }, { "id", tx.Id }, { "action", tx.Action }, { "state", tx.State },
            { "profile", paths.Profile }, { "packageFile", tx.PackageFile }, { "keepLatest", tx.KeepLatest }
        };
        if (tx.UninstallProfileHash != null) record["uninstallProfileSha256"] = tx.UninstallProfileHash;
        WriteAtomically(paths.Journal, new UTF8Encoding(false).GetBytes(JsonHelper.Serialize(record) + "\n"));
    }

    private static InstallTransaction ReadTransaction(InstallPaths paths)
    {
        if (!File.Exists(paths.Journal)) return null;
        var record = JsonHelper.ParseObject(File.ReadAllText(paths.Journal, Encoding.UTF8));
        string id = JsonHelper.GetString(record, "id");
        string action = JsonHelper.GetString(record, "action");
        string state = JsonHelper.GetString(record, "state");
        string profile = JsonHelper.GetString(record, "profile");
        string packageFile = JsonHelper.GetString(record, "packageFile");
        Guid parsed;
        object schema, keepLatest;
        if (!record.TryGetValue("schemaVersion", out schema) || !(schema is int) || (int)schema != 1 ||
            !record.TryGetValue("keepLatest", out keepLatest) || !(keepLatest is bool) ||
            !Guid.TryParseExact(id, "N", out parsed) || !String.Equals(id, parsed.ToString("N"), StringComparison.Ordinal) ||
            !IsManagedPackageName(packageFile) || !String.Equals(profile, paths.Profile, StringComparison.OrdinalIgnoreCase) ||
            (action != "install" && action != "rollback" && action != "uninstall") ||
            (state != "applying" && (action == "rollback" || state != "committed")) ||
            (action != "install" && (bool)keepLatest))
            throw new InvalidDataException("安装恢复记录无效或属于另一个 DSH 配置，已保留原文件。");
        return new InstallTransaction
        {
            Id = id, Action = action, State = state, PackageFile = packageFile, KeepLatest = (bool)keepLatest,
            UninstallProfileHash = JsonHelper.GetString(record, "uninstallProfileSha256")
        };
    }

    private static string Sha256Hex(string text)
    {
        using (var data = new MemoryStream(Encoding.UTF8.GetBytes(text)))
            return Sha256Hex(data);
    }

    private static string Sha256Hex(Stream data)
    {
        using (var sha = SHA256.Create())
            return BitConverter.ToString(sha.ComputeHash(data)).Replace("-", "").ToLowerInvariant();
    }

    private static string FileSha256(string path)
    {
        using (var stream = File.OpenRead(LongPath(path))) return Sha256Hex(stream);
    }

    private static string ComputeDirectoryManifestSha256(string dir)
    {
        string root = LongPath(dir);
        if (!Directory.Exists(root))
            throw new InvalidDataException("备份目录缺失，无法校验 SHA-256：" + dir);
        var files = new List<string>();
        var pending = new Stack<string>();
        pending.Push(root);
        while (pending.Count > 0)
        {
            string entry = pending.Pop();
            FileAttributes attributes = File.GetAttributes(entry);
            if ((attributes & FileAttributes.ReparsePoint) != 0)
                throw new InvalidDataException("备份 SHA-256 校验拒绝重解析点：" + entry);
            if ((attributes & FileAttributes.Directory) != 0)
            {
                foreach (string child in Directory.GetFileSystemEntries(entry)) pending.Push(child);
            }
            else files.Add(entry.Substring(root.Length + 1).Replace('\\', '/'));
        }
        files.Sort(StringComparer.OrdinalIgnoreCase);
        var manifest = new StringBuilder();
        foreach (string relative in files)
            manifest.Append(relative).Append('\0').Append(FileSha256(Path.Combine(root, relative.Replace('/', '\\')))).Append('\n');
        return Sha256Hex(manifest.ToString());
    }

    private static void CheckBackupHash(Dictionary<string, object> snapshot, string key, string path)
    {
        if (!snapshot.ContainsKey(key)) return; // Older snapshots did not store digests.
        if (!File.Exists(LongPath(path)) ||
            !String.Equals(FileSha256(path), JsonHelper.GetString(snapshot, key), StringComparison.OrdinalIgnoreCase))
            throw new InvalidDataException("备份文件缺失或 SHA-256 校验失败：" + path);
    }

    private static Dictionary<string, object> CaptureBackup(InstallPaths paths, InstallTransaction tx)
    {
        string pending = tx.Pending(paths);
        Directory.CreateDirectory(pending);
        string profileBackup = Path.Combine(pending, "package.json");
        bool hadProfile = File.Exists(paths.Profile);
        bool hadPlugin = Directory.Exists(paths.Plugin);
        bool hadDep = false;
        bool inBundles = false;
        string prevDep = null;
        if (hadProfile)
        {
            File.Copy(paths.Profile, profileBackup);
            var root = JsonHelper.ParseObject(File.ReadAllText(profileBackup, Encoding.UTF8));
            ReadPluginSettings(root, out hadDep, out prevDep, out inBundles);
        }
        string previousPackage = ResolveLocalFileUri(prevDep, paths.Profile);
        string prevCopy = Path.Combine(pending, "prev-package.tgz");
        if (previousPackage != null && File.Exists(LongPath(previousPackage)))
            File.Copy(LongPath(previousPackage), LongPath(prevCopy));
        if (hadPlugin) CopyDirectory(paths.Plugin, Path.Combine(pending, "dsh-weixin"));
        string index = Path.Combine(pending, "dsh-weixin", "lib", "index.js");

        string applyPackage = tx.ApplyPackage(paths);
        bool hadApplyPackage = File.Exists(applyPackage);
        if (hadApplyPackage) File.Copy(applyPackage, Path.Combine(pending, "attempt-package.tgz"));
        string durablePackage = Path.Combine(paths.DshPackages, tx.PackageFile);
        string durableCopy = Path.Combine(pending, "attempt-durable-package.tgz");
        bool hadDurablePackage = File.Exists(LongPath(durablePackage));
        if (hadDurablePackage) File.Copy(LongPath(durablePackage), LongPath(durableCopy));
        var snapshot = new Dictionary<string, object>
        {
            { "profile", paths.Profile }, { "hadDurablePackage", hadDurablePackage }, { "durablePackagePath", durablePackage },
            { "version", Version }, { "hadPkgJson", hadProfile }, { "hadDep", hadDep }, { "prevDep", prevDep ?? "" },
            { "inBundles", inBundles }, { "hadPluginDir", hadPlugin }, { "prevTgzPath", previousPackage ?? "" },
            { "transactionId", tx.Id }, { "hadApplyPackage", hadApplyPackage },
            { "createdAt", DateTime.UtcNow.ToString("o", CultureInfo.InvariantCulture) }
        };
        if (hadDurablePackage) snapshot["durablePackageSha256"] = FileSha256(durableCopy);
        if (hadPlugin)
        {
            string tree = Path.Combine(pending, "dsh-weixin");
            snapshot["pluginTreeSha256"] = ComputeDirectoryManifestSha256(tree);
            string client = Path.Combine(tree, "lib", "client.js");
            if (File.Exists(LongPath(client))) snapshot["pluginClientSha256"] = FileSha256(client);
        }
        if (File.Exists(LongPath(index))) snapshot["pluginIndexSha256"] = FileSha256(index);
        if (File.Exists(LongPath(prevCopy))) snapshot["prevPackageSha256"] = FileSha256(prevCopy);
        WriteAtomically(Path.Combine(pending, "rollback-meta.json"), new UTF8Encoding(false).GetBytes(JsonHelper.Serialize(snapshot) + "\n"));
        return snapshot;
    }

    private static Dictionary<string, object> ReadBackup(string directory, string expectedProfile)
    {
        string meta = Path.Combine(directory, "rollback-meta.json");
        if (!File.Exists(meta)) throw new InvalidDataException("未找到可恢复的备份元数据：" + directory);
        var snapshot = JsonHelper.ParseObject(File.ReadAllText(meta, Encoding.UTF8));
        if (snapshot.ContainsKey("profile") &&
            !String.Equals(JsonHelper.GetString(snapshot, "profile"), expectedProfile, StringComparison.OrdinalIgnoreCase))
            throw new InvalidDataException("备份属于另一个 DSH 配置。");
        string tree = Path.Combine(directory, "dsh-weixin");
        if (snapshot.ContainsKey("pluginTreeSha256") &&
            !String.Equals(ComputeDirectoryManifestSha256(tree), JsonHelper.GetString(snapshot, "pluginTreeSha256"), StringComparison.OrdinalIgnoreCase))
            throw new InvalidDataException("备份插件目录 SHA-256 校验失败：" + tree);
        CheckBackupHash(snapshot, "pluginClientSha256", Path.Combine(tree, "lib", "client.js"));
        CheckBackupHash(snapshot, "pluginIndexSha256", Path.Combine(tree, "lib", "index.js"));
        CheckBackupHash(snapshot, "prevPackageSha256", Path.Combine(directory, "prev-package.tgz"));
        CheckBackupHash(snapshot, "durablePackageSha256", Path.Combine(directory, "attempt-durable-package.tgz"));
        foreach (string flag in new[] { "hadPkgJson", "hadDep", "inBundles", "hadPluginDir" })
        {
            object value;
            if (!snapshot.TryGetValue(flag, out value) || !(value is bool))
                throw new InvalidDataException("备份元数据缺少有效字段：" + flag);
        }
        bool hadDep = JsonHelper.GetBool(snapshot, "hadDep");
        bool inBundles = JsonHelper.GetBool(snapshot, "inBundles");
        string prevDep = JsonHelper.GetString(snapshot, "prevDep");
        if (hadDep && String.IsNullOrEmpty(prevDep))
            throw new InvalidDataException("备份记录缺少此前的依赖引用。");
        if (JsonHelper.GetBool(snapshot, "hadPkgJson"))
        {
            var saved = JsonHelper.ParseObject(File.ReadAllText(Path.Combine(directory, "package.json"), Encoding.UTF8));
            bool savedHadDep, savedInBundles;
            string savedDep;
            ReadPluginSettings(saved, out savedHadDep, out savedDep, out savedInBundles);
            if (savedHadDep != hadDep || (hadDep && savedDep != prevDep) || savedInBundles != inBundles)
                throw new InvalidDataException("备份元数据与配置快照不一致。");
        }
        else if (hadDep || inBundles)
        {
            throw new InvalidDataException("备份记录包含缺失配置的插件设置。");
        }
        if (JsonHelper.GetBool(snapshot, "hadPluginDir") && !Directory.Exists(Path.Combine(directory, "dsh-weixin")))
            throw new InvalidDataException("备份中缺少此前的插件目录。");
        return snapshot;
    }

    private static bool ShouldKeepLatest(InstallPaths paths, Dictionary<string, object> snapshot, string installedPackage)
    {
        // The dependency reference still identifies a same-version repair when its extracted directory is missing.
        string prevTgzPath = JsonHelper.GetString(snapshot, "prevTgzPath");
        bool sameVersion = String.Equals(ReadPluginVersion(paths.Plugin), Version, StringComparison.Ordinal) ||
            PathsEqual(prevTgzPath, installedPackage) ||
            // 依赖可能指向 .dsh\packages 下的持久副本，而 installedPackage 在 AppData，按文件名比较避免误判。
            (!String.IsNullOrEmpty(prevTgzPath) &&
             String.Equals(Path.GetFileName(prevTgzPath), TgzFileName, StringComparison.OrdinalIgnoreCase));
        if (!sameVersion || !File.Exists(Path.Combine(paths.Latest, "rollback-meta.json"))) return false;
        var prior = ReadBackup(paths.Latest, paths.Profile);
        // A prior snapshot taken before the plugin existed cannot be rolled back to a runnable state
        // (it only records "no plugin"), so replace it with the tree captured for this reinstall.
        if (!JsonHelper.GetBool(prior, "hadPluginDir")) return false;
        if (!JsonHelper.GetBool(prior, "hadDep")) return true;
        string oldVersion = ReadPluginVersion(Path.Combine(paths.Latest, "dsh-weixin"));
        string oldPackage = ResolveLocalFileUri(JsonHelper.GetString(prior, "prevDep"), paths.Profile);
        return (oldVersion != null && !String.Equals(oldVersion, Version, StringComparison.Ordinal)) ||
            (oldPackage != null && !PathsEqual(oldPackage, installedPackage)) ||
            (oldPackage == null && oldVersion == null);
    }

    private static void PromoteBackup(InstallPaths paths, InstallTransaction tx)
    {
        if (tx.KeepLatest) return;
        string pending = tx.Pending(paths);
        string priorLatest = tx.PriorLatest(paths);
        if (Directory.Exists(pending))
        {
            if (JsonHelper.GetString(ReadBackup(pending, paths.Profile), "transactionId") != tx.Id)
                throw new InvalidDataException("尝试备份与当前安装记录不匹配。");
            if (Directory.Exists(LongPath(paths.Latest))) Directory.Move(LongPath(paths.Latest), LongPath(priorLatest));
            Directory.Move(LongPath(pending), LongPath(paths.Latest));
        }
        if (JsonHelper.GetString(ReadBackup(paths.Latest, paths.Profile), "transactionId") != tx.Id)
            throw new InvalidDataException("上一版本备份的提交记录不匹配。");
    }

    private static void CompleteTransaction(InstallPaths paths, InstallTransaction tx)
    {
        // Removing the journal is the final required operation. Any later interruption leaves
        // only disposable, uniquely named staging directories.
        if (File.Exists(LongPath(paths.Journal))) File.Delete(LongPath(paths.Journal));
        TryDeleteDirectory(paths.Backups, tx.Pending(paths));
        TryDeleteDirectory(paths.Backups, tx.PriorLatest(paths));
        TryDeleteDirectory(paths.Scope, tx.Stage(paths));
        TryDeleteDirectory(paths.Scope, tx.Aside(paths));
        TryDeleteDirectory(paths.Scope, tx.RestoreStage(paths));
        TryDeleteDirectory(paths.Scope, tx.RestoreAside(paths));
    }

    private static void RestoreFromBackup(InstallPaths paths, InstallTransaction tx, string backupDir, bool undoInstall, Action<string> pause)
    {
        var snapshot = ReadBackup(backupDir, paths.Profile);
        // Derive the destination locally, never write to a path supplied by backup metadata.
        string durablePackage = Path.Combine(paths.DshPackages, tx.PackageFile);
        bool hasDurableRecord = snapshot.ContainsKey("hadDurablePackage");
        bool hadDurablePackage = JsonHelper.GetBool(snapshot, "hadDurablePackage");
        if (undoInstall && hasDurableRecord &&
            (!(snapshot["hadDurablePackage"] is bool) ||
             !PathsEqual(JsonHelper.GetString(snapshot, "durablePackagePath"), durablePackage) ||
             (hadDurablePackage && !snapshot.ContainsKey("durablePackageSha256"))))
            throw new InvalidDataException("持久包备份与中断的安装记录不匹配。");
        object hadApplyPackage = false;
        if (undoInstall &&
            (JsonHelper.GetString(snapshot, "transactionId") != tx.Id ||
             !snapshot.TryGetValue("hadApplyPackage", out hadApplyPackage) || !(hadApplyPackage is bool) ||
             ((bool)hadApplyPackage && !File.Exists(LongPath(Path.Combine(backupDir, "attempt-package.tgz"))))))
            throw new InvalidDataException("尝试备份缺失或与中断的安装记录不匹配。");

        bool hadProfile = JsonHelper.GetBool(snapshot, "hadPkgJson");
        bool hadDep = JsonHelper.GetBool(snapshot, "hadDep");
        bool inBundles = JsonHelper.GetBool(snapshot, "inBundles");
        bool hadPlugin = JsonHelper.GetBool(snapshot, "hadPluginDir");
        string dep = JsonHelper.GetString(snapshot, "prevDep");
        string previousPackage = EnsureRollbackPackageAvailable(paths, backupDir, dep);
        string backupPackage = Path.Combine(backupDir, "prev-package.tgz");

        // Parse the configuration before moving any plugin directory. Only malformed JSON
        // or a missing profile can trigger a snapshot fallback, not an I/O failure replacing it.
        Dictionary<string, object> live = null;
        if (File.Exists(LongPath(paths.Profile)))
        {
            string current = File.ReadAllText(LongPath(paths.Profile), Encoding.UTF8);
            try { live = JsonHelper.ParseObject(current); }
            catch (Exception ex)
            {
                if (!(ex is ArgumentException) && !(ex is InvalidOperationException) && !(ex is InvalidDataException)) throw;
                if (!hadProfile) throw;
            }
        }
        bool fromSnapshot = live == null && hadProfile;
        if (fromSnapshot)
            live = JsonHelper.ParseObject(File.ReadAllText(LongPath(Path.Combine(backupDir, "package.json")), Encoding.UTF8));

        if (undoInstall)
        {
            string applyPackage = tx.ApplyPackage(paths);
            if ((bool)hadApplyPackage)
                WriteAtomically(applyPackage, File.ReadAllBytes(LongPath(Path.Combine(backupDir, "attempt-package.tgz"))));
            else if (!PathsEqual(previousPackage, applyPackage) && File.Exists(LongPath(applyPackage)))
                File.Delete(LongPath(applyPackage));
            if (hadDurablePackage)
                WriteAtomically(durablePackage, File.ReadAllBytes(LongPath(Path.Combine(backupDir, "attempt-durable-package.tgz"))));
            else if (hasDurableRecord && !PathsEqual(previousPackage, durablePackage) && File.Exists(LongPath(durablePackage)))
                File.Delete(LongPath(durablePackage));
        }
        if (previousPackage != null && File.Exists(LongPath(backupPackage)))
        {
            string parent = Path.GetDirectoryName(previousPackage);
            bool managed = PathsEqual(parent, paths.Packages) || PathsEqual(parent, paths.DshPackages);
            bool missing = !File.Exists(LongPath(previousPackage));
            if (missing && (!managed || !IsManagedPackageName(Path.GetFileName(previousPackage))))
            {
                previousPackage = Path.Combine(paths.Packages, "shuangjin-dsh-weixin-recovered-" + tx.Id + ".tgz");
                dep = MakeLocalFileSpec(previousPackage);
            }
            if (missing || (managed && FileSha256(previousPackage) != FileSha256(backupPackage)))
                WriteAtomically(previousPackage, File.ReadAllBytes(LongPath(backupPackage)));
        }

        // If the new directory never moved and the old one was never displaced, an
        // interrupted install has no directory work to undo.
        if (!undoInstall || !Directory.Exists(tx.Stage(paths)) || Directory.Exists(tx.Aside(paths)))
            RestorePluginDirectory(paths, tx, backupDir, hadPlugin, pause);

        if (live != null)
        {
            bool liveHadDep, liveInBundles;
            string liveDep;
            ReadPluginSettings(live, out liveHadDep, out liveDep, out liveInBundles);
            if (fromSnapshot || liveHadDep != hadDep || (hadDep && liveDep != dep) || liveInBundles != inBundles)
            {
                SetPluginSettings(live, PackageName, dep, hadDep, inBundles);
                WriteAtomically(paths.Profile, new UTF8Encoding(false).GetBytes(JsonHelper.Serialize(live) + "\n"));
            }
        }
        if (pause != null) pause("after-profile");
    }

    private static string EnsureRollbackPackageAvailable(InstallPaths paths, string backupDir, string dependency)
    {
        string previousPackage = ResolveLocalFileUri(dependency, paths.Profile);
        if (previousPackage != null && !File.Exists(previousPackage) &&
            !File.Exists(Path.Combine(backupDir, "prev-package.tgz")))
            throw new FileNotFoundException("上一版本 TGZ 和备份副本均不可用。", previousPackage);
        return previousPackage;
    }

    private static void RestorePluginDirectory(InstallPaths paths, InstallTransaction tx, string backupDir, bool hadPlugin, Action<string> pause)
    {
        string stage = tx.RestoreStage(paths);
        string aside = tx.RestoreAside(paths);
        Directory.CreateDirectory(paths.Scope);
        // An aside directory and a live directory together mean a previous restore already
        // moved the staged replacement into the live slot.
        if (Directory.Exists(aside) && Directory.Exists(paths.Plugin)) return;

        if (hadPlugin)
        {
            TryDeleteDirectory(paths.Scope, stage);
            CopyDirectory(Path.Combine(backupDir, "dsh-weixin"), stage);
        }
        if (Directory.Exists(LongPath(paths.Plugin))) Directory.Move(LongPath(paths.Plugin), LongPath(aside));
        if (pause != null) pause("after-old-directory");
        if (hadPlugin) Directory.Move(LongPath(stage), LongPath(paths.Plugin));
        if (pause != null) pause("after-new-directory");
    }

    private static void PruneOldPackages(InstallPaths paths, string installedPackage, string durablePackage)
    {
        try
        {
            var latest = ReadBackup(paths.Latest, paths.Profile);
            string keep = ResolveLocalFileUri(JsonHelper.GetString(latest, "prevDep"), paths.Profile);
            foreach (string dir in new[] { paths.Packages, paths.DshPackages })
            {
                string longDir = LongPath(dir);
                if (!Directory.Exists(longDir)) continue;
                foreach (string tgz in Directory.GetFiles(longDir, "shuangjin-dsh-weixin-*.tgz"))
                    if (IsManagedPackageName(Path.GetFileName(tgz)) &&
                        !PathsEqual(tgz, installedPackage) && !PathsEqual(tgz, durablePackage) && !PathsEqual(tgz, keep))
                        TryDeleteFile(tgz);
            }
            if (Directory.Exists(LongPath(paths.Backups)))
                foreach (string pattern in new[] { "pending-*", "old-*" })
                    foreach (string directory in Directory.GetDirectories(LongPath(paths.Backups), pattern))
                        TryDeleteDirectory(paths.Backups, directory);
            if (Directory.Exists(LongPath(paths.Scope)))
                foreach (string directory in Directory.GetDirectories(LongPath(paths.Scope), ".dsh-weixin-*"))
                    TryDeleteDirectory(paths.Scope, directory);
        }
        catch (IOException) { }
        catch (InvalidDataException) { }
        catch (UnauthorizedAccessException) { }
    }

    private static void PruneOldBackups(InstallPaths paths)
    {
        // 只保留最近 2 份同类手工备份，并清理一次性历史临时快照，避免 AppData 里的备份无限增长。
        try
        {
            string longBackups = LongPath(paths.Backups);
            if (!Directory.Exists(longBackups)) return;
            string[] prefixes = { "index.js.bak-", "tgz.bak-", "hotfix-index.js.bak-", "pnpm-lock.yaml.orig-", "workspace.json.bak-" };
            foreach (string prefix in prefixes)
            {
                var files = new List<string>(Directory.GetFiles(longBackups, prefix + "*"));
                files.Sort((left, right) => StringComparer.Ordinal.Compare(right, left));
                for (int i = 2; i < files.Count; i++) TryDeleteFile(files[i]);
            }
            var modOrigs = new List<string>(Directory.GetFiles(longBackups, ".modules.yaml.orig-*"));
            modOrigs.Sort((left, right) => StringComparer.Ordinal.Compare(right, left));
            for (int i = 1; i < modOrigs.Count; i++) TryDeleteFile(modOrigs[i]);
            foreach (string unpatched in Directory.GetFiles(longBackups, "shuangjin-dsh-weixin-*-unpatched.tgz"))
            {
                TryDeleteFile(unpatched);
            }
            foreach (string legacyDir in Directory.GetDirectories(longBackups, "state-before-*"))
            {
                TryDeleteDirectory(paths.Backups, legacyDir);
            }
        }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
    }

    private static string ReadPluginVersion(string directory)
    {
        string manifest = LongPath(Path.Combine(directory, "package.json"));
        if (!File.Exists(manifest)) return null;
        try
        {
            var root = JsonHelper.ParseObject(File.ReadAllText(manifest, Encoding.UTF8));
            return JsonHelper.GetString(root, "name") == PackageName ? JsonHelper.GetString(root, "version") : null;
        }
        catch (Exception ex)
        {
            if (ex is ArgumentException || ex is InvalidOperationException || ex is InvalidDataException) return null;
            throw;
        }
    }

    private static bool IsManagedPackageName(string filename)
    {
        return !String.IsNullOrEmpty(filename) && filename.IndexOfAny(Path.GetInvalidFileNameChars()) < 0 &&
            Path.GetFileName(filename) == filename && filename.StartsWith("shuangjin-dsh-weixin-", StringComparison.OrdinalIgnoreCase) &&
            filename.EndsWith(".tgz", StringComparison.OrdinalIgnoreCase);
    }

    private static string MakeLocalFileSpec(string path)
    {
        return "file:" + path.Replace('\\', '/');
    }

    private static string DirectoryOf(string path)
    {
        int cut = path.LastIndexOf('\\');
        return cut > 2 ? path.Substring(0, cut) : path;
    }

    private static void WriteAtomically(string path, byte[] bytes)
    {
        string longPath = LongPath(path);
        Directory.CreateDirectory(LongPath(DirectoryOf(path)));
        string temp = longPath + ".tmp-" + Guid.NewGuid().ToString("N");
        try
        {
            using (var file = new FileStream(temp, FileMode.CreateNew, FileAccess.Write, FileShare.None))
            {
                file.Write(bytes, 0, bytes.Length);
                file.Flush(true);
            }
            if (File.Exists(longPath)) File.Replace(temp, longPath, null);
            else File.Move(temp, longPath);
        }
        finally
        {
            TryDeleteFile(temp);
        }
    }

    /// <summary>
    /// 把绝对路径转换为 Windows 扩展长度路径（\\?\ 前缀）。
    /// .NET Framework 4.x 的 System.IO 未加 \\?\ 时按 MAX_PATH(260) 校验，插件暂存目录
    /// 叠加包内最深 89 字符相对路径后必然超限，会抛 PathTooLongException。
    /// 加前缀后走扩展长度分支（上限约 32767）；对短路径同样安全，且幂等。
    /// </summary>
    private static string LongPath(string path)
    {
        if (String.IsNullOrEmpty(path)) return path;
        if (path.StartsWith(@"\\?\", StringComparison.Ordinal)) return path;
        if (path.StartsWith(@"\\", StringComparison.Ordinal)) return @"\\?\UNC\" + path.Substring(2);
        if (path.Length > 2 && path[1] == ':' && (path[2] == '\\' || path[2] == '/')) return @"\\?\" + path;
        return path;
    }

    /// <summary>
    /// 把底层异常翻译成可操作的中文提示，避免用户只看到 Win32 原文。
    /// </summary>
    private static string DescribeFailure(Exception ex)
    {
        if (ex is PathTooLongException)
            return "路径超过 Windows 260 字符上限（" + ex.Message +
                   "）。请把用户目录或安装位置放到更短的路径下，或用 --home 指向短目录后重试。";
        if (ex is UnauthorizedAccessException || IsAccessDenied(ex))
            return ex.Message + "\n请先完全退出 DSH（DeepSeek Harness）再运行安装程序；" +
                   "若仍失败，请检查杀毒软件是否阻止写入该目录。";
        return ex.Message;
    }

    /// <summary>
    /// 目录被运行中的程序占用时，Directory.Move 在 .NET Framework 上抛的是
    /// IOException（"对路径…的访问被拒绝" / "另一个程序正在使用此文件"），而不是
    /// UnauthorizedAccessException，因此按消息内容归并成同一条可操作提示。
    /// </summary>
    private static bool IsAccessDenied(Exception ex)
    {
        if (!(ex is IOException) || ex is PathTooLongException) return false;
        string message = ex.Message ?? "";
        return message.IndexOf("访问被拒绝", StringComparison.Ordinal) >= 0 ||
               message.IndexOf("Access is denied", StringComparison.OrdinalIgnoreCase) >= 0 ||
               message.IndexOf("另一个程序", StringComparison.Ordinal) >= 0 ||
               message.IndexOf("being used by another process", StringComparison.OrdinalIgnoreCase) >= 0;
    }

    private static void TryDeleteFile(string path)
    {
        try { File.Delete(LongPath(path)); }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
    }

    private static void DeleteDirectoryUnder(string parent, string path)
    {
        string full = LongPath(path);
        string parentFull = parent.StartsWith(@"\\?\", StringComparison.Ordinal) ? parent : LongPath(Path.GetFullPath(parent));
        string prefix = parentFull.TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
        if (!full.StartsWith(prefix, StringComparison.OrdinalIgnoreCase))
            throw new InvalidDataException("拒绝清理安装目录之外的路径。");
        if (Directory.Exists(full) && (File.GetAttributes(full) & FileAttributes.ReparsePoint) == 0)
            Directory.Delete(full, true);
    }

    private static void TryDeleteDirectory(string parent, string path)
    {
        try { DeleteDirectoryUnder(parent, path); }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
    }

    private static string ResolveLocalFileUri(string spec, string profile)
    {
        if (String.IsNullOrEmpty(spec) || !spec.StartsWith("file:", StringComparison.OrdinalIgnoreCase))
            return null;
        string raw = spec.Substring("file:".Length);
        try
        {
            if (raw.StartsWith("//", StringComparison.Ordinal))
            {
                Uri uri;
                if (!Uri.TryCreate(spec, UriKind.Absolute, out uri) || !uri.IsFile) return null;
                raw = uri.LocalPath;
            }
            raw = raw.Replace('/', Path.DirectorySeparatorChar);
            if (!Path.IsPathRooted(raw)) raw = Path.Combine(Path.GetDirectoryName(profile), raw);
            return Path.GetFullPath(raw);
        }
        catch
        {
            return null;
        }
    }

    private static string NormalizePathForCompare(string path)
    {
        if (String.IsNullOrEmpty(path)) return "";
        string p = path;
        if (p.StartsWith(@"\\?\UNC\", StringComparison.OrdinalIgnoreCase))
            p = @"\\" + p.Substring(8);
        else if (p.StartsWith(@"\\?\", StringComparison.Ordinal))
            p = p.Substring(4);
        if (p.Length < 240)
        {
            try { p = Path.GetFullPath(p); } catch { }
        }
        return p.Replace('/', Path.DirectorySeparatorChar).TrimEnd(Path.DirectorySeparatorChar);
    }

    private static bool PathsEqual(string a, string b)
    {
        if (String.IsNullOrEmpty(a) || String.IsNullOrEmpty(b)) return false;
        return String.Equals(NormalizePathForCompare(a), NormalizePathForCompare(b), StringComparison.OrdinalIgnoreCase);
    }

    private static void UpdateDesktopPackageJson(string pkgJsonPath, string packageName, string depValue, bool setDep, bool ensureBundle, bool testFailOnConfig)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(pkgJsonPath));
        Dictionary<string, object> root;
        if (File.Exists(pkgJsonPath))
        {
            root = JsonHelper.ParseObject(File.ReadAllText(pkgJsonPath, Encoding.UTF8));
        }
        else
        {
            root = new Dictionary<string, object>
            {
                { "name", "dsh-profile-desktop" },
                { "private", true },
                { "dependencies", new Dictionary<string, object>() },
                {
                    "dsh", new Dictionary<string, object>
                    {
                        {
                            "profile", new Dictionary<string, object>
                            {
                                {
                                    "bundles", new ArrayList
                                    {
                                        "@deepseek-ai/dsh-base",
                                        "@deepseek-ai/dsh-web-app"
                                    }
                                }
                            }
                        }
                    }
                }
            };
        }

        // 对方机器上的 profile 可能已存在但缺 dsh.profile.bundles（旧版 DSH 或人工改过）。
        // 此时若只追加本插件，DSH 会因为没有核心 bundle 而启动失败，所以先补回桌面版默认模板。
        ArrayList existingBundles = JsonHelper.GetBundlesList(root);
        if (existingBundles == null || existingBundles.Count == 0)
        {
            Dictionary<string, object> dshNode = JsonHelper.EnsureDict(root, "dsh");
            Dictionary<string, object> profileNode = JsonHelper.EnsureDict(dshNode, "profile");
            ArrayList seeded = JsonHelper.EnsureList(profileNode, "bundles");
            if (!seeded.Contains("@deepseek-ai/dsh-base")) seeded.Add("@deepseek-ai/dsh-base");
            if (!seeded.Contains("@deepseek-ai/dsh-web-app")) seeded.Add("@deepseek-ai/dsh-web-app");
        }

        SetPluginSettings(root, packageName, depValue, setDep, ensureBundle);
        if (testFailOnConfig)
            throw new IOException("Simulated package.json write failure (--test-fail-on-config).");
        WriteAtomically(pkgJsonPath, new UTF8Encoding(false).GetBytes(JsonHelper.Serialize(root) + "\n"));
    }

    private static void ReadPluginSettings(Dictionary<string, object> root, out bool hadDep, out string dep, out bool inBundles)
    {
        var deps = JsonHelper.GetDict(root, "dependencies");
        dep = deps == null ? null : JsonHelper.GetString(deps, PackageName);
        hadDep = dep != null;
        var list = JsonHelper.GetBundlesList(root);
        inBundles = list != null && list.Contains(PackageName);
    }

    private static void SetPluginSettings(Dictionary<string, object> root, string packageName, string depValue, bool setDep, bool ensureBundle)
    {
        var deps = JsonHelper.EnsureDict(root, "dependencies");
        if (setDep && depValue != null)
        {
            deps[packageName] = depValue;
        }
        else
        {
            deps.Remove(packageName);
        }

        var dsh = JsonHelper.EnsureDict(root, "dsh");
        var profile = JsonHelper.EnsureDict(dsh, "profile");
        var bundles = JsonHelper.EnsureList(profile, "bundles");

        bool alreadyInBundles = false;
        for (int i = bundles.Count - 1; i >= 0; i--)
        {
            if (String.Equals(bundles[i] as string, packageName, StringComparison.Ordinal))
            {
                if (ensureBundle)
                {
                    alreadyInBundles = true;
                }
                else
                {
                    bundles.RemoveAt(i);
                }
            }
        }
        if (ensureBundle && !alreadyInBundles)
        {
            bundles.Add(packageName);
        }
    }

    private const long MaxTarEntryBytes = 64L * 1024L * 1024L;
    private const long MaxTarTotalBytes = 256L * 1024L * 1024L;

    private static int ExtractTarGzPackage(byte[] tgzBytes, string destRoot)
    {
        int count = 0;
        long totalBytes = 0;
        string pendingLongName = null;
        using (MemoryStream ms = new MemoryStream(tgzBytes))
        using (GZipStream gz = new GZipStream(ms, CompressionMode.Decompress))
        {
            byte[] header = new byte[512];
            while (true)
            {
                int read = ReadExact(gz, header, 512);
                if (read == 0) break;
                if (read < 512) throw new InvalidDataException("TAR 归档头部不完整。");

                bool allZero = true;
                for (int i = 0; i < 512; i++)
                {
                    if (header[i] != 0) { allZero = false; break; }
                }
                if (allZero) break;

                string name = ReadNullTerminatedUtf8(header, 0, 100);
                string prefix = ReadNullTerminatedUtf8(header, 345, 155);
                string fullName = pendingLongName ?? (String.IsNullOrEmpty(prefix) ? name : (prefix + "/" + name));
                pendingLongName = null;
                long size = ParseOctal(header, 124, 12);
                if (size < 0 || size > MaxTarEntryBytes)
                    throw new InvalidDataException("TAR 文件体积超出安全上限: " + fullName);
                totalBytes += size;
                if (totalBytes > MaxTarTotalBytes)
                    throw new InvalidDataException("TAR 归档解压总体积超出安全上限。");
                byte typeFlag = header[156];

                byte[] data = new byte[(int)size];
                if (size > 0)
                {
                    int got = ReadExact(gz, data, (int)size);
                    if (got < size) throw new InvalidDataException("TAR 文件内容不完整: " + fullName);
                }

                long rem = size % 512;
                if (rem > 0)
                {
                    int pad = (int)(512 - rem);
                    byte[] skip = new byte[pad];
                    ReadExact(gz, skip, pad);
                }

                if (typeFlag == 'L')
                {
                    string longName = Encoding.UTF8.GetString(data).TrimEnd('\0');
                    pendingLongName = String.IsNullOrEmpty(longName) ? null : longName;
                    continue;
                }
                if (typeFlag == 'g' || typeFlag == 'x' || typeFlag == '5') continue;
                if (typeFlag != 0 && typeFlag != (byte)'0' && typeFlag != (byte)'7')
                    throw new InvalidDataException("不支持的归档条目类型: " + fullName);
                if (fullName.StartsWith("package/", StringComparison.Ordinal))
                    fullName = fullName.Substring("package/".Length);
                fullName = fullName.TrimStart('/');
                if (String.IsNullOrEmpty(fullName) || fullName.Contains("..")) continue;

                string relative = fullName.Replace('/', Path.DirectorySeparatorChar);
                if (Path.IsPathRooted(relative) || relative.IndexOf(':') >= 0)
                    throw new InvalidDataException("非法的归档路径: " + fullName);

                string rootFull = destRoot.Length < 240 ? Path.GetFullPath(destRoot) : LongPath(destRoot);
                string outPath = Path.Combine(rootFull, relative);
                if (!outPath.StartsWith(rootFull.TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase))
                    throw new InvalidDataException("非法的归档路径: " + fullName);

                // 归包路径校验保持在普通路径上完成，真正落盘改用 \\?\ 扩展长度路径，
                // 否则暂存目录 + 包内最深 89 字符路径会触发 PathTooLongException。
                string writePath = LongPath(outPath);
                Directory.CreateDirectory(Path.GetDirectoryName(writePath));
                File.WriteAllBytes(writePath, data);
                count++;
            }
        }
        return count;
    }

    private static int ReadExact(Stream s, byte[] buf, int count)
    {
        int total = 0;
        while (total < count)
        {
            int n = s.Read(buf, total, count - total);
            if (n <= 0) break;
            total += n;
        }
        return total;
    }

    private static string ReadNullTerminatedUtf8(byte[] buf, int offset, int maxLen)
    {
        int len = 0;
        while (len < maxLen && buf[offset + len] != 0) len++;
        return Encoding.UTF8.GetString(buf, offset, len);
    }

    private static long ParseOctal(byte[] buf, int offset, int maxLen)
    {
        long val = 0;
        for (int i = 0; i < maxLen; i++)
        {
            byte b = buf[offset + i];
            if (b == 0 || b == (byte)' ') continue;
            if (b >= (byte)'0' && b <= (byte)'7')
                val = (val << 3) + (b - (byte)'0');
            else
                throw new InvalidDataException("TAR 归档八进制长度字段非法。");
        }
        return val;
    }

    private static void CopyDirectory(string sourceDir, string targetDir)
    {
        // 插件树可能位于超过 MAX_PATH 的深目录（备份、恢复都会整树复制），
        // 统一改用扩展长度路径；递归传入的子路径已带前缀，LongPath 幂等。
        string source = LongPath(sourceDir);
        string target = LongPath(targetDir);
        if ((File.GetAttributes(source) & FileAttributes.ReparsePoint) != 0)
            throw new IOException("无法备份或恢复重解析目录：" + sourceDir);
        Directory.CreateDirectory(target);
        foreach (string file in Directory.GetFiles(source))
        {
            if ((File.GetAttributes(file) & FileAttributes.ReparsePoint) != 0)
                throw new IOException("无法备份或恢复重解析文件：" + file);
            File.Copy(file, Path.Combine(target, Path.GetFileName(file)), true);
        }
        foreach (string sub in Directory.GetDirectories(source))
            CopyDirectory(sub, Path.Combine(target, Path.GetFileName(sub)));
    }

    internal static class JsonHelper
    {
        public static Dictionary<string, object> ParseObject(string json)
        {
            var serializer = new JavaScriptSerializer { MaxJsonLength = 64 * 1024 * 1024 };
            object obj = serializer.DeserializeObject(json);
            var dict = obj as Dictionary<string, object>;
            if (dict == null) throw new InvalidDataException("package.json 根元素必须是 JSON 对象。");
            return dict;
        }

        public static Dictionary<string, object> GetDict(Dictionary<string, object> parent, string key)
        {
            object v;
            return parent != null && parent.TryGetValue(key, out v) ? v as Dictionary<string, object> : null;
        }

        public static Dictionary<string, object> EnsureDict(Dictionary<string, object> parent, string key)
        {
            var existing = GetDict(parent, key);
            if (existing != null) return existing;
            var created = new Dictionary<string, object>();
            parent[key] = created;
            return created;
        }

        public static ArrayList GetBundlesList(Dictionary<string, object> root)
        {
            var dsh = GetDict(root, "dsh");
            var profile = GetDict(dsh, "profile");
            object v;
            if (profile != null && profile.TryGetValue("bundles", out v))
            {
                if (v is ArrayList) return (ArrayList)v;
                if (v is object[]) return new ArrayList((object[])v);
            }
            return null;
        }

        public static ArrayList EnsureList(Dictionary<string, object> parent, string key)
        {
            object v;
            if (parent.TryGetValue(key, out v))
            {
                if (v is ArrayList) return (ArrayList)v;
                if (v is object[])
                {
                    var list = new ArrayList((object[])v);
                    parent[key] = list;
                    return list;
                }
            }
            var created = new ArrayList();
            parent[key] = created;
            return created;
        }

        public static bool GetBool(Dictionary<string, object> dict, string key)
        {
            object v;
            return dict != null && dict.TryGetValue(key, out v) && v is bool && (bool)v;
        }

        public static string GetString(Dictionary<string, object> dict, string key)
        {
            object v;
            return dict != null && dict.TryGetValue(key, out v) ? v as string : null;
        }

        public static string Serialize(object value)
        {
            var sb = new StringBuilder();
            WriteValue(sb, value, 0);
            return sb.ToString();
        }

        private static void WriteValue(StringBuilder sb, object value, int indent)
        {
            if (value == null) { sb.Append("null"); return; }
            if (value is bool) { sb.Append(((bool)value) ? "true" : "false"); return; }
            if (value is int || value is long || value is decimal || value is double || value is float)
            {
                sb.Append(Convert.ToString(value, CultureInfo.InvariantCulture));
                return;
            }
            if (value is string)
            {
                WriteString(sb, (string)value);
                return;
            }
            var dict = value as IDictionary<string, object>;
            if (dict != null)
            {
                if (dict.Count == 0) { sb.Append("{}"); return; }
                sb.Append("{\n");
                int idx = 0;
                foreach (var kv in dict)
                {
                    if (idx++ > 0) sb.Append(",\n");
                    AppendIndent(sb, indent + 2);
                    WriteString(sb, kv.Key);
                    sb.Append(": ");
                    WriteValue(sb, kv.Value, indent + 2);
                }
                sb.Append('\n');
                AppendIndent(sb, indent);
                sb.Append('}');
                return;
            }
            var list = value as IEnumerable;
            if (list != null)
            {
                var items = new List<object>();
                foreach (object item in list) items.Add(item);
                if (items.Count == 0) { sb.Append("[]"); return; }
                sb.Append("[\n");
                for (int i = 0; i < items.Count; i++)
                {
                    if (i > 0) sb.Append(",\n");
                    AppendIndent(sb, indent + 2);
                    WriteValue(sb, items[i], indent + 2);
                }
                sb.Append('\n');
                AppendIndent(sb, indent);
                sb.Append(']');
                return;
            }
            WriteString(sb, Convert.ToString(value, CultureInfo.InvariantCulture));
        }

        private static void AppendIndent(StringBuilder sb, int count)
        {
            for (int i = 0; i < count; i++) sb.Append(' ');
        }

        private static void WriteString(StringBuilder sb, string s)
        {
            sb.Append('"');
            foreach (char ch in s)
            {
                switch (ch)
                {
                    case '"': sb.Append("\\\""); break;
                    case '\\': sb.Append("\\\\"); break;
                    case '\b': sb.Append("\\b"); break;
                    case '\f': sb.Append("\\f"); break;
                    case '\n': sb.Append("\\n"); break;
                    case '\r': sb.Append("\\r"); break;
                    case '\t': sb.Append("\\t"); break;
                    default:
                        if (ch < ' ')
                            sb.AppendFormat(CultureInfo.InvariantCulture, "\\u{0:x4}", (int)ch);
                        else
                            sb.Append(ch);
                        break;
                }
            }
            sb.Append('"');
        }
    }

    private sealed class InstallerForm : Form
    {
        public int ExitCode { get; private set; }
        private readonly TextBox _logBox;
        private readonly ProgressBar _progress;
        private readonly Button _installBtn;
        private readonly Button _rollbackBtn;
        private readonly Button _closeBtn;
        private readonly string _overrideHome;
        private readonly string _overrideAppData;
        private bool _busy;

        private static bool IsSystemLightTheme()
        {
            try
            {
                object val = Registry.GetValue(
                    @"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize",
                    "AppsUseLightTheme",
                    1);
                if (val is int) return ((int)val) != 0;
                if (val != null) return Convert.ToInt32(val, CultureInfo.InvariantCulture) != 0;
            }
            catch { }
            return true;
        }

        public InstallerForm(string overrideHome, string overrideAppData)
        {
            _overrideHome = overrideHome;
            _overrideAppData = overrideAppData;
            ExitCode = 0;
            bool darkTheme = !IsSystemLightTheme();
            Color bgColor = darkTheme ? Color.FromArgb(32, 35, 41) : Color.FromArgb(250, 249, 245);
            Color cardBg = darkTheme ? Color.FromArgb(43, 47, 54) : Color.White;
            Color inkColor = darkTheme ? Color.FromArgb(237, 240, 244) : Color.FromArgb(39, 42, 48);
            Color mutedColor = darkTheme ? Color.FromArgb(180, 186, 195) : Color.FromArgb(115, 118, 124);
            Text = ProductTitle;
            Size = new Size(560, 442);
            StartPosition = FormStartPosition.CenterScreen;
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            BackColor = bgColor;
            ForeColor = inkColor;
            Font = new Font("Microsoft YaHei UI", 9.5f, FontStyle.Regular);

            Label title = new Label
            {
                Text = "DSH Line Bot · 微信与 QQ 通道插件 v" + Version,
                Font = new Font("Microsoft YaHei UI", 13f, FontStyle.Bold),
                ForeColor = inkColor,
                AutoSize = true,
                Location = new Point(22, 18)
            };

            Label sub = new Label
            {
                Text = "与 Claude 主题皮肤联动 · 微信与 QQ 共用默认工作区 · 原子备份与安全回滚",
                ForeColor = mutedColor,
                AutoSize = true,
                Location = new Point(24, 48)
            };

            _logBox = new TextBox
            {
                Multiline = true,
                ReadOnly = true,
                ScrollBars = ScrollBars.Vertical,
                BackColor = cardBg,
                ForeColor = inkColor,
                Location = new Point(24, 80),
                Size = new Size(496, 222),
                Text = "准备就绪。点击下方「立即安装 / 更新」将自动完成：\r\n\r\n"
                     + "0. 安装前请先完全退出 DSH（DeepSeek Harness），安装完成后重新打开即生效\r\n"
                     + "1. 先完成完整备份（保留上一版本 .tgz 与结构化配置），备份成功后再更新\r\n"
                     + "2. 隔离保存至 %LOCALAPPDATA%\\DSH-Line-Bot\\packages（防止卸载误删）\r\n"
                     + "3. 使用 JSON 解析器与 File.Replace 原子替换更新配置，失败时自动回滚原有插件\r\n"
                     + "4. 桌面任务主动推送手机（完成/失败/待审批与提问），全面适配 Claude 皮肤与深浅色排版"
            };

            _progress = new ProgressBar
            {
                Location = new Point(24, 312),
                Size = new Size(496, 12),
                Style = ProgressBarStyle.Marquee,
                MarqueeAnimationSpeed = 28,
                Visible = false
            };

            _installBtn = new Button
            {
                Text = "立即安装 / 更新",
                Size = new Size(150, 36),
                Location = new Point(24, 340),
                BackColor = Color.FromArgb(217, 119, 87),
                ForeColor = Color.White,
                FlatStyle = FlatStyle.Flat
            };
            _installBtn.FlatAppearance.BorderSize = 0;
            _installBtn.Click += OnInstallClick;

            _rollbackBtn = new Button
            {
                Text = "恢复上次备份",
                Size = new Size(120, 36),
                Location = new Point(186, 340),
                BackColor = cardBg,
                ForeColor = inkColor,
                FlatStyle = FlatStyle.Flat
            };
            _rollbackBtn.Click += OnRollbackClick;

            _closeBtn = new Button
            {
                Text = "关闭",
                Size = new Size(96, 36),
                Location = new Point(424, 340),
                BackColor = cardBg,
                ForeColor = inkColor,
                FlatStyle = FlatStyle.Flat
            };
            _closeBtn.Click += (s, e) => Close();

            Controls.Add(title);
            Controls.Add(sub);
            Controls.Add(_logBox);
            Controls.Add(_progress);
            Controls.Add(_installBtn);
            Controls.Add(_rollbackBtn);
            Controls.Add(_closeBtn);
        }

        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            if (_busy)
            {
                e.Cancel = true;
                return;
            }
            base.OnFormClosing(e);
        }

        private void SetBusy(bool busy)
        {
            _busy = busy;
            _progress.Visible = busy;
            _installBtn.Enabled = !busy;
            _rollbackBtn.Enabled = !busy;
            _closeBtn.Enabled = !busy;
            UseWaitCursor = busy;
        }

        private void OnInstallClick(object sender, EventArgs e)
        {
            if (_busy) return;
            SetBusy(true);
            _logBox.Text = "正在备份并安装，请稍候…";
            Thread worker = new Thread(() =>
            {
                string msg = null;
                Exception error = null;
                try
                {
                    msg = PerformInstall(_overrideHome, _overrideAppData, false);
                }
                catch (Exception ex)
                {
                    error = ex;
                }
                if (IsDisposed) return;
                try
                {
                    BeginInvoke((Action)(() =>
                    {
                        try
                        {
                            if (error == null)
                            {
                                _logBox.Text = "✅ 安装成功！\r\n\r\n" + msg.Replace("\n", "\r\n");
                                ExitCode = 0;
                                MessageBox.Show(this, "DSH Line Bot v" + Version + " 已安装完成！\r\n请完全退出并重新打开 DSH（DeepSeek Harness）后生效。", ProductTitle, MessageBoxButtons.OK, MessageBoxIcon.Information);
                            }
                            else
                            {
                                string detail = DescribeFailure(error);
                                _logBox.Text = "❌ 安装未完成：\r\n" + detail.Replace("\n", "\r\n");
                                ExitCode = 1;
                                MessageBox.Show(this, "安装失败：" + detail, ProductTitle, MessageBoxButtons.OK, MessageBoxIcon.Error);
                            }
                        }
                        finally
                        {
                            SetBusy(false);
                        }
                    }));
                }
                catch { }
            });
            worker.IsBackground = true;
            worker.Start();
        }

        private void OnRollbackClick(object sender, EventArgs e)
        {
            if (_busy) return;
            SetBusy(true);
            _logBox.Text = "正在恢复上一版本备份，请稍候…";
            Thread worker = new Thread(() =>
            {
                string msg = null;
                Exception error = null;
                try
                {
                    msg = PerformRollback(_overrideHome, _overrideAppData);
                }
                catch (Exception ex)
                {
                    error = ex;
                }
                if (IsDisposed) return;
                try
                {
                    BeginInvoke((Action)(() =>
                    {
                        try
                        {
                            if (error == null)
                            {
                                _logBox.Text = "✅ " + msg;
                                ExitCode = 0;
                                MessageBox.Show(this, msg, ProductTitle, MessageBoxButtons.OK, MessageBoxIcon.Information);
                            }
                            else
                            {
                                string detail = DescribeFailure(error);
                                _logBox.Text = "❌ 回滚未完成：\r\n" + detail.Replace("\n", "\r\n");
                                ExitCode = 1;
                                MessageBox.Show(this, detail, ProductTitle, MessageBoxButtons.OK, MessageBoxIcon.Warning);
                            }
                        }
                        finally
                        {
                            SetBusy(false);
                        }
                    }));
                }
                catch { }
            });
            worker.IsBackground = true;
            worker.Start();
        }
    }
}
