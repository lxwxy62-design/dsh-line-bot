"""一键重建并发布 DSH Line Bot 前后端产物、独立插件包与安装器（含长路径实测校验）。

用法：
    python scripts/build.py --release "<output-dir>"
    python scripts/build.py --skip-test               # 仅本地构建产物（输出到 build/）
    python scripts/build.py --release "..." --skip-build     # 不编译，只重打包源码与回写哈希
"""
from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import zipfile
from pathlib import Path

ROOT_HINT = Path(__file__).resolve().parent
if ROOT_HINT.name == "scripts":
    ROOT_HINT = ROOT_HINT.parent
PKG_MANIFEST = ROOT_HINT / "package.json"
VERSION = (
    json.loads(PKG_MANIFEST.read_text(encoding="utf-8")).get("version")
    if PKG_MANIFEST.exists()
    else "3.55.0"
)
SETUP_NAME = f"DSH-Line-Bot-{VERSION}-Setup.exe"
TGZ_NAME = f"shuangjin-dsh-weixin-{VERSION}-standalone.tgz"
SOURCE_ZIP = f"DSH-Line-Bot-{VERSION}-Installer-Source.zip"
OFFLINE = "离线包与源码"
DOC_NAME = "安装说明.md"
FRAMEWORK_DIR = Path(r"C:\Windows\Microsoft.NET\Framework64\v4.0.30319")

SOURCE_TOP_FILES = ["package.json", "package-lock.json", "README.md", ".gitignore"]
SOURCE_DIRS = ["src", "scripts", "installer", "plugin", "tests"]


def sync_installer_version(installer_dir: Path, version: str) -> None:
    """Keep Launcher.cs and AssemblyInfo.cs version constants synchronized with package.json."""
    launcher = installer_dir / "Launcher.cs"
    if launcher.exists():
        orig = launcher.read_text(encoding="utf-8")
        updated = re.sub(r'private const string Version = "[^"]+";', f'private const string Version = "{version}";', orig, count=1)
        if updated != orig:
            launcher.write_text(updated, encoding="utf-8")
    assembly = installer_dir / "AssemblyInfo.cs"
    if assembly.exists():
        orig = assembly.read_text(encoding="utf-8")
        updated = re.sub(r'\(v\d+\.\d+\.\d+\)', f'(v{version})', orig)
        updated = re.sub(r'AssemblyVersion\("[^"]+"\)', f'AssemblyVersion("{version}.0")', updated)
        updated = re.sub(r'AssemblyFileVersion\("[^"]+"\)', f'AssemblyFileVersion("{version}.0")', updated)
        if updated != orig:
            assembly.write_text(updated, encoding="utf-8")
    manifest = installer_dir / "installer.manifest"
    if manifest.exists():
        orig = manifest.read_text(encoding="utf-8")
        updated = re.sub(
            r'(<assemblyIdentity[^>]*\bversion=")[^"]+(")',
            rf'\g<1>{version}.0\g<2>',
            orig,
            count=1,
        )
        if updated != orig:
            manifest.write_text(updated, encoding="utf-8")


def resolve_layout(script_file: Path) -> tuple[Path, Path]:
    script_dir = script_file.resolve().parent
    if script_dir.name == "scripts" and (script_dir.parent / "installer" / "Launcher.cs").exists():
        root = script_dir.parent
        return root, root / "installer"
    if (script_dir / "installer" / "Launcher.cs").exists():
        return script_dir, script_dir / "installer"
    return script_dir, script_dir


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def fail(message: str) -> None:
    print("失败：" + message, file=sys.stderr)
    raise SystemExit(1)


def read_payload_hash(installer_dir: Path) -> str:
    text = (installer_dir / "PayloadHash.cs").read_text(encoding="utf-8")
    match = re.search(r'"([0-9a-f]{64})"', text)
    if not match:
        fail("PayloadHash.cs 中未找到 SHA-256 常量。")
    return match.group(1)


def write_payload_hash(installer_dir: Path, hex_digest: str) -> None:
    content = (
        "internal static class PayloadHash\n"
        "{\n"
        f'    internal const string Value = "{hex_digest}";\n'
        "}\n"
    )
    (installer_dir / "PayloadHash.cs").write_text(content, encoding="utf-8", newline="")


def build_bundles_if_available(root: Path, allow_prebuilt: bool = False) -> None:
    bundle_script = root / "scripts" / "build-bundles.mjs"
    if not bundle_script.exists():
        return
    if not (root / "node_modules" / "esbuild").exists():
        if allow_prebuilt:
            print("提示：未检测到 root node_modules/esbuild，已按 --allow-prebuilt 使用现有 plugin/package/lib 产物。")
            return
        fail("未检测到 root node_modules/esbuild，无法重新编译源码（请先运行 npm install，或显式传 --allow-prebuilt）。")
    print("编译源码产物：scripts/build-bundles.mjs")
    result = subprocess.run(["node", str(bundle_script)], cwd=str(root), capture_output=True, text=True)
    if result.stdout:
        print(result.stdout.rstrip())
    if result.returncode != 0:
        fail("build-bundles.mjs 执行失败：\n" + (result.stderr or ""))


def pack_plugin_tgz(root: Path, output_tgz: Path) -> Path:
    pkg_dir = root / "plugin" / "package"
    if not (pkg_dir / "package.json").exists():
        fail(f"未找到插件包目录：{pkg_dir}")
    pkg_meta = json.loads((pkg_dir / "package.json").read_text(encoding="utf-8"))
    if pkg_meta.get("version") != VERSION:
        fail(f"plugin/package/package.json 版本为 {pkg_meta.get('version')}，与期望 {VERSION} 不一致。")
    missing_deps = []
    for dep_name in (pkg_meta.get("dependencies") or {}).keys():
        dep_pkg = pkg_dir / "node_modules" / Path(*dep_name.split("/")) / "package.json"
        if not dep_pkg.is_file():
            missing_deps.append(dep_name)
    if missing_deps:
        fail(
            "plugin/package/node_modules 缺少运行时依赖："
            + ", ".join(missing_deps)
            + "（请先在 plugin/package 执行 npm ci）。"
        )

    output_tgz.parent.mkdir(parents=True, exist_ok=True)
    tmp_tgz = output_tgz.with_suffix(".tgz.tmp")

    def normalize(info: tarfile.TarInfo) -> tarfile.TarInfo | None:
        if info.name == "package/node_modules/.package-lock.json":
            return None
        info.mtime = 1735689600
        info.uid = 0
        info.gid = 0
        info.uname = "root"
        info.gname = "root"
        if info.isdir():
            info.mode = 0o755
        elif info.name.endswith(".py") or info.name.endswith(".sh"):
            info.mode = 0o755
        else:
            info.mode = 0o644
        return info

    with (tmp_tgz.open("wb") as raw,
          gzip.GzipFile(filename="", mode="wb", fileobj=raw, mtime=0) as compressed,
          tarfile.open(fileobj=compressed, mode="w", format=tarfile.GNU_FORMAT) as archive):
        archive.add(pkg_dir, arcname="package", filter=normalize)
    tmp_tgz.replace(output_tgz)
    print(f"已打包插件载荷：{output_tgz.name}（{output_tgz.stat().st_size:,} 字节 | {count_files(pkg_dir)} 个文件）")
    return output_tgz


def compile_installer(installer_dir: Path, payload_tgz: Path, output_exe: Path) -> Path:
    sync_installer_version(installer_dir, VERSION)
    csc = FRAMEWORK_DIR / "csc.exe"
    if not csc.exists():
        fail(f"未找到 C# 编译器：{csc}（需要 .NET Framework 4.x）")
    output_exe.parent.mkdir(parents=True, exist_ok=True)
    command = [
        str(csc), "/nologo", "/target:winexe", "/platform:anycpu", "/optimize+",
        "/win32manifest:" + str(installer_dir / "installer.manifest"),
        "/reference:" + str(FRAMEWORK_DIR / "System.Windows.Forms.dll"),
        "/reference:" + str(FRAMEWORK_DIR / "System.Drawing.dll"),
        "/reference:" + str(FRAMEWORK_DIR / "System.Web.Extensions.dll"),
        "/out:" + str(output_exe),
        "/resource:" + str(payload_tgz) + ",plugin.tgz",
        str(installer_dir / "Launcher.cs"),
        str(installer_dir / "AssemblyInfo.cs"),
        str(installer_dir / "PayloadHash.cs"),
    ]
    print("编译中：" + output_exe.name)
    result = subprocess.run(command, capture_output=True, text=True)
    if result.returncode != 0:
        fail("编译失败：\n" + (result.stdout or "") + (result.stderr or ""))
    if not output_exe.exists():
        fail("编译进程返回成功但没有生成 exe。")
    print(f"  体积 {output_exe.stat().st_size:,} 字节 | SHA-256 {sha256(output_exe)}")
    return output_exe


def count_files(directory: Path) -> int:
    return sum(1 for item in directory.rglob("*") if item.is_file()
               and item.relative_to(directory).as_posix() != "node_modules/.package-lock.json")


def run_installer(exe: Path, mode: str, home: Path, appdata: Path, result_file: Path) -> dict:
    command = [str(exe), mode, "--home", str(home), "--appdata", str(appdata), "--result", str(result_file)]
    process = subprocess.run(command, capture_output=True, text=True, timeout=300)
    if not result_file.exists():
        fail(f"{mode} 未写出结果文件（退出码 {process.returncode}）："
             + ((process.stderr or "").strip()[:300]))
    report = json.loads(result_file.read_text(encoding="utf-8"))
    result_file.unlink()
    return dict(report, code=process.returncode)


def verify_deep_path(exe: Path) -> None:
    """在超过 MAX_PATH 的路径下完整跑一遍安装 / 升级 / 回滚。"""
    sandbox = Path(tempfile.mkdtemp(prefix="dshlb-verify-"))
    try:
        deep = sandbox
        while len(str(deep / "home")) < 140:
            deep = deep / ("d" * 40)
        home = deep / "home"
        appdata = deep / "appdata"
        home.mkdir(parents=True)
        appdata.mkdir(parents=True)

        plugin = home / ".dsh" / "profiles" / "desktop" / "node_modules" / "@shuangjin" / "dsh-weixin"
        deepest = len(str(plugin)) + len("\\.dsh-weixin-stage-") + 32 + 1 + 89
        print(f"深路径实测：home {len(str(home))} 字符，最深落盘路径约 {deepest} 字符")
        if deepest <= 260:
            fail("自检路径未超过 260 字符，校验无效。")

        first = run_installer(exe, "--quiet", home, appdata, sandbox / "r1.json")
        if not first.get("ok"):
            fail("深路径首次安装失败：" + str(first.get("message", "")))
        seeded = count_files(plugin)
        if seeded < 300:
            fail(f"深路径安装后文件数异常：{seeded}")
        print(f"  首次安装通过，{seeded} 个文件")

        second = run_installer(exe, "--quiet", home, appdata, sandbox / "r2.json")
        if not second.get("ok"):
            fail("深路径覆盖升级失败（整树备份深目录）：" + str(second.get("message", "")))
        print("  再次安装（覆盖升级，含整树备份）通过")

        rollback = run_installer(exe, "--rollback", home, appdata, sandbox / "r3.json")
        if not rollback.get("ok"):
            fail("深路径回滚失败：" + str(rollback.get("message", "")))
        if count_files(plugin) < 300:
            fail("回滚后插件目录不完整。")
        print("  回滚（整树恢复到深目录）通过")
    finally:
        shutil.rmtree(sandbox, ignore_errors=True)


RELEASE_ROLES = (
    ("setup", SETUP_NAME, re.compile(r"^DSH-Line-Bot-.+-Setup\.exe$", re.I)),
    ("tgz", TGZ_NAME, re.compile(r"^shuangjin-dsh-weixin-.+-standalone\.tgz$", re.I)),
    ("source", SOURCE_ZIP, re.compile(r"^DSH-Line-Bot-.+-Installer-Source\.zip$", re.I)),
)
RELEASE_ROLE_LABELS = {"setup": "安装器", "tgz": "独立插件包", "source": "源码包"}


def classify_release_file(raw_name: str) -> str | None:
    """Match release table rows by role.

    The docs still describe the previous version when a release is rebuilt, so
    matching the exact current filename makes the write-back a chicken-and-egg
    failure.  Role-based suffixes keep the table editable across version bumps.
    """
    basename = raw_name.replace("\\", "/").rsplit("/", 1)[-1]
    for role, _, pattern in RELEASE_ROLES:
        if pattern.match(basename):
            return role
    return None


def sync_doc_current_version(lines: list[str]) -> None:
    """Refresh only the current-release references, leaving historical sections intact."""
    if not lines:
        return
    for index, line in enumerate(lines):
        if line.startswith("# "):
            lines[index] = re.sub(
                r"^(#\s+DSH Line Bot\s+)v\d+\.\d+\.\d+(?=\s|$)",
                rf"\g<1>v{VERSION}",
                line,
            )
            break
    for index, line in enumerate(lines):
        updated = re.sub(r"DSH-Line-Bot-\d+\.\d+\.\d+-Setup\.exe", SETUP_NAME, line)
        updated = re.sub(
            r"shuangjin-dsh-weixin-\d+\.\d+\.\d+-standalone\.tgz",
            TGZ_NAME,
            updated,
        )
        updated = re.sub(
            r"DSH-Line-Bot-\d+\.\d+\.\d+-Installer-Source\.zip",
            SOURCE_ZIP,
            updated,
        )
        updated = re.sub(
            r"(本安装器内置完整[^。\n]*?)\bv\d+\.\d+\.\d+\b",
            rf"\g<1>v{VERSION}",
            updated,
        )
        lines[index] = updated


def rewrite_doc(doc: Path, exe: Path, source_zip: Path, tgz: Path, file_count: int, rebuilt: bool) -> None:
    if not doc.exists():
        fail(f"未找到 {doc}")
    entries = {
        "setup": (SETUP_NAME, exe),
        "tgz": (TGZ_NAME, tgz),
        "source": (SOURCE_ZIP, source_zip),
    }
    sizes = {
        role: (name, path.stat().st_size, sha256(path))
        for role, (name, path) in entries.items()
    }
    lines = doc.read_text(encoding="utf-8-sig").splitlines()
    release_start = 0
    release_end = len(lines)
    for index, line in enumerate(lines):
        if line.strip() == "## 发布文件":
            release_start = index
            release_end = next(
                (i for i in range(index + 1, len(lines)) if lines[i].startswith("## ")),
                len(lines),
            )
            break
    updated = 0
    seen_roles: set[str] = set()
    for index in range(release_start, release_end):
        line = lines[index]
        cells = [cell.strip() for cell in line.strip().strip("|").split("|")]
        if len(cells) != 4:
            continue
        name_cell, purpose, size_cell, digest_cell = cells
        if not (name_cell.startswith("`") and name_cell.endswith("`")):
            continue
        raw_name = name_cell[1:-1].strip()
        role = classify_release_file(raw_name)
        if role is None:
            continue
        digest = digest_cell.strip("`").lower()
        if not re.fullmatch(r"[0-9a-f]{64}", digest):
            continue
        if not re.fullmatch(r"[\d,]+", size_cell):
            continue

        target_name, size, actual_digest = sizes[role]
        normalized = raw_name.replace("\\", "/")
        prefix = normalized.rsplit("/", 1)[0] if "/" in normalized else ""
        rewritten_name = f"{prefix}/{target_name}" if prefix else target_name
        if "\\" in raw_name:
            rewritten_name = rewritten_name.replace("/", "\\")
        purpose = re.sub(
            r"\bv\d+\.\d+\.\d+(?:-local\.\d+)?\b",
            f"v{VERSION}",
            purpose,
        )
        purpose = re.sub(r"（\d+\s*个文件）", f"（{file_count} 个文件）", purpose)
        lines[index] = f"| `{rewritten_name}` | {purpose} | {size:,} | `{actual_digest}` |"
        seen_roles.add(role)
        updated += 1

    missing = [
        RELEASE_ROLE_LABELS[role]
        for role, _, _ in RELEASE_ROLES
        if role not in seen_roles
    ]
    if updated == 0:
        fail("安装说明.md 中未找到可回写的发布文件表格。")
    if missing:
        fail("安装说明.md 发布文件表格缺少：" + "、".join(missing) + "。")

    sync_doc_current_version(lines)
    doc.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"  已回写 {updated} 行哈希并同步当前版本到 {DOC_NAME}")


def pack_source(root: Path, payload_tgz: Path, destination: Path) -> Path:
    destination.parent.mkdir(parents=True, exist_ok=True)
    temporary = destination.with_suffix(".zip.tmp")
    with zipfile.ZipFile(temporary, "w", zipfile.ZIP_DEFLATED) as archive:
        def add_file(source: Path, arcname: str) -> None:
            entry = zipfile.ZipInfo(arcname, date_time=(2025, 1, 1, 0, 0, 0))
            entry.compress_type = zipfile.ZIP_DEFLATED
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            with source.open("rb") as src, archive.open(entry, "w") as dst:
                shutil.copyfileobj(src, dst)

        for file_name in SOURCE_TOP_FILES:
            target = root / file_name
            if target.exists():
                add_file(target, file_name)
        for dir_name in SOURCE_DIRS:
            dir_path = root / dir_name
            if not dir_path.is_dir():
                continue
            for item in sorted(dir_path.rglob("*")):
                if not item.is_file():
                    continue
                relative = item.relative_to(root)
                if "__pycache__" in relative.parts or relative.parts[-2:] == ("node_modules", ".package-lock.json"):
                    continue
                add_file(item, relative.as_posix())
        if payload_tgz.exists():
            add_file(payload_tgz, "plugin.tgz")
    temporary.replace(destination)
    return destination


def main() -> None:
    parser = argparse.ArgumentParser(description="重建并发布 DSH Line Bot 安装器")
    parser.add_argument("--release", help="发布目录（含 Setup.exe 与「离线包与源码」）")
    parser.add_argument("--skip-build", action="store_true", help="跳过编译与实测，仅重打包并回写哈希")
    parser.add_argument("--skip-test", action="store_true", help="跳过深路径自测")
    parser.add_argument("--allow-prebuilt", action="store_true", help="缺少 node_modules/esbuild 时允许使用现有预编译产物")
    options = parser.parse_args()

    root, installer_dir = resolve_layout(Path(__file__))
    if not (installer_dir / "Launcher.cs").exists():
        fail("请在工程根目录或源码解包目录运行本脚本。")

    build_dir = root / "build"
    payload_tgz = build_dir / "plugin.tgz"
    if not payload_tgz.exists() and (root / "plugin.tgz").exists():
        payload_tgz = root / "plugin.tgz"

    exe = build_dir / SETUP_NAME

    if options.skip_build:
        if not options.release:
            fail("--skip-build 需要同时指定 --release。")
        exe = Path(options.release).resolve() / SETUP_NAME
        if not exe.exists():
            fail("--skip-build 需要发布目录中已存在 Setup.exe。")
        if not payload_tgz.exists():
            payload_tgz = Path(options.release).resolve() / OFFLINE / TGZ_NAME
        if not payload_tgz.is_file() or sha256(payload_tgz) != read_payload_hash(installer_dir):
            fail("--skip-build 插件载荷哈希不匹配。")
        payload = payload_tgz.read_bytes()
        if not payload or payload not in exe.read_bytes():
            fail("--skip-build 安装器内嵌载荷不匹配。")
        print("跳过编译（--skip-build）")
    else:
        build_bundles_if_available(root, allow_prebuilt=options.allow_prebuilt)
        payload_tgz = build_dir / "plugin.tgz"
        if (root / "plugin" / "package" / "package.json").exists():
            pack_plugin_tgz(root, payload_tgz)
            write_payload_hash(installer_dir, sha256(payload_tgz))
        elif (root / "plugin.tgz").exists():
            payload_tgz = root / "plugin.tgz"
            if sha256(payload_tgz) != read_payload_hash(installer_dir):
                fail("plugin.tgz 与 PayloadHash.cs 记录不一致，请勿单独替换载荷。")
        else:
            fail("既未找到 plugin/package 源码目录，也未找到现成的 plugin.tgz。")

        exe = compile_installer(installer_dir, payload_tgz, exe)
        if not options.skip_test:
            verify_deep_path(exe)

    if not options.release:
        print("\n未指定 --release，仅生成本地构建产物：" + str(exe))
        return

    release = Path(options.release).resolve()
    payload_hash = read_payload_hash(installer_dir)
    if sha256(payload_tgz) != payload_hash:
        fail("发布前校验失败：plugin.tgz 与 PayloadHash.cs 不一致。")
    exe_hash = sha256(exe)
    with tempfile.TemporaryDirectory(prefix=".staging-", dir=release) as staging:
        stage = Path(staging)
        (stage / OFFLINE).mkdir()
        staged_exe = stage / SETUP_NAME
        tgz = stage / OFFLINE / TGZ_NAME
        doc = stage / DOC_NAME
        shutil.copyfile(exe, staged_exe)
        shutil.copyfile(payload_tgz, tgz)
        shutil.copyfile(release / DOC_NAME, doc)
        if sha256(staged_exe) != exe_hash or sha256(tgz) != payload_hash or tgz.read_bytes() not in staged_exe.read_bytes():
            fail("暂存安装器或其内嵌载荷与构建结果不一致。")

        source_zip = pack_source(root, tgz, stage / OFFLINE / SOURCE_ZIP)
        with zipfile.ZipFile(source_zip) as archive:
            if (archive.testzip() or hashlib.sha256(archive.read("plugin.tgz")).hexdigest() != payload_hash
                    or archive.read("installer/PayloadHash.cs") != (installer_dir / "PayloadHash.cs").read_bytes()):
                fail("源码包完整性或内含载荷哈希校验失败。")
        pkg_dir = root / "plugin" / "package"
        file_count = count_files(pkg_dir) if pkg_dir.exists() else 0
        digests = {staged_exe: exe_hash, tgz: payload_hash, source_zip: sha256(source_zip)}
        rewrite_doc(doc, staged_exe, source_zip, tgz, file_count=file_count, rebuilt=not options.skip_build)
        doc_text = doc.read_text(encoding="utf-8")
        if any(digest not in doc_text for digest in digests.values()):
            fail("安装说明与暂存产物的 SHA-256 不一致。")
        digests[doc] = sha256(doc)
        sums = stage / "SHA256SUMS.txt"
        lines = [f"{digest}  {item.relative_to(stage).as_posix()}" for item, digest in digests.items()]
        changelog = release / "CHANGELOG.md"
        if changelog.is_file():
            digests[changelog] = sha256(changelog)
            lines.append(f"{digests[changelog]}  CHANGELOG.md")
        manifest = ("\n".join(lines) + "\n").encode("utf-8")
        sums.write_bytes(manifest)
        if sums.read_bytes() != manifest or any(sha256(item) != digest for item, digest in digests.items()):
            fail("暂存文件在发布前发生变化，已取消发布。")

        # Same-volume replaces are atomic per file. Publish the checksum manifest last.
        (release / OFFLINE).mkdir(exist_ok=True)
        for item in [tgz, source_zip, staged_exe, doc, sums]:
            item.replace(release / item.relative_to(stage))
    print("\n完成：发布目录已与源码同步，哈希已自动回写到安装说明与 SHA256SUMS.txt。")


if __name__ == "__main__":
    main()
