import hashlib
import os
import stat
import sys
import zipfile
from pathlib import Path


def zip_mode(path: Path) -> int:
    if path.is_dir():
        return stat.S_IFDIR | 0o755
    if path.suffix == ".sh" or path.as_posix().endswith("/service/runtime/node"):
        return stat.S_IFREG | 0o755
    return stat.S_IFREG | 0o644


def add_path(archive: zipfile.ZipFile, root: Path, path: Path) -> None:
    relative = path.relative_to(root).as_posix()
    if path.is_dir():
        info = zipfile.ZipInfo(f"{relative}/")
        info.create_system = 3
        info.external_attr = zip_mode(path) << 16
        archive.writestr(info, b"")
        return

    info = zipfile.ZipInfo.from_file(path, relative)
    info.create_system = 3
    info.external_attr = zip_mode(path) << 16
    info.compress_type = zipfile.ZIP_DEFLATED
    info._compresslevel = 9
    with path.open("rb") as source, archive.open(info, "w", force_zip64=True) as target:
        while chunk := source.read(1024 * 1024):
            target.write(chunk)


def digest(path: Path, algorithm: str) -> str:
    result = hashlib.new(algorithm)
    with path.open("rb") as stream:
        while chunk := stream.read(1024 * 1024):
            result.update(chunk)
    return result.hexdigest().upper()


def main() -> None:
    if len(sys.argv) != 3:
        raise SystemExit("Использование: create-linux-package-archive.py <папка> <архив.zip>")

    source = Path(sys.argv[1]).resolve()
    output = Path(sys.argv[2]).resolve()
    if not source.is_dir():
        raise SystemExit(f"Папка пакета не найдена: {source}")

    output.parent.mkdir(parents=True, exist_ok=True)
    if output.exists():
        output.unlink()

    with zipfile.ZipFile(output, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9, allowZip64=True) as archive:
        for path in sorted(source.rglob("*"), key=lambda item: item.as_posix()):
            add_path(archive, source, path)

    print(f"Создан архив: {output}")
    print(f"MD5: {digest(output, 'md5')}")
    print(f"SHA256: {digest(output, 'sha256')}")


if __name__ == "__main__":
    main()
