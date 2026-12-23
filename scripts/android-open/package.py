"""Package local wrapper classes while preserving required Android ZIP alignment."""

import argparse
import json
import struct
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path


def manifest(source: str, output: str, application_id: str) -> None:
    ET.register_namespace("android", "http://schemas.android.com/apk/res/android")
    tree = ET.parse(source)
    tree.getroot().set("package", application_id)
    tree.getroot().find("application").set("{http://schemas.android.com/apk/res/android}debuggable", "false")
    tree.write(output, encoding="utf-8", xml_declaration=True)


def package(resources: str, dex: str, output: str) -> None:
    with zipfile.ZipFile(resources) as original, zipfile.ZipFile(output, "w") as target:
        for entry in original.infolist():
            contents = original.read(entry)
            entry.extra = b""
            if entry.compress_type == zipfile.ZIP_STORED:
                position = target.fp.tell() + 30 + len(entry.filename.encode("utf-8"))
                if position % 4:
                    padding = (-position - 4) % 4
                    entry.extra = struct.pack("<HH", 0xCAFE, padding) + b"\0" * padding
            target.writestr(entry, contents)
        target.writestr("classes.dex", Path(dex).read_bytes(), compress_type=zipfile.ZIP_DEFLATED)


def verify(apk: str) -> None:
    with zipfile.ZipFile(apk) as archive:
        names = archive.namelist()
        if not all(name in names for name in ["AndroidManifest.xml", "classes.dex", "resources.arsc"]):
            raise ValueError("APK missing manifest, DEX or resources")
        if any(name.startswith(("assets/", "lib/")) or name.endswith((".env", ".js", ".ts", ".py")) for name in names):
            raise ValueError("Unexpected bundled frontend, native library or private configuration")
        entry = archive.getinfo("resources.arsc")
        with open(apk, "rb") as stream:
            stream.seek(entry.header_offset + 26)
            name_length, extra_length = struct.unpack("<HH", stream.read(4))
        position = entry.header_offset + 30 + name_length + extra_length
        if entry.compress_type != zipfile.ZIP_STORED or position % 4:
            raise ValueError("resources.arsc must be uncompressed and aligned to 4 bytes")
        dex = archive.read("classes.dex")
        if dex[:8] != b"dex\n037\0":
            raise ValueError("Expected DEX 037 for the Android 7/API 24 minimum")
        string_count, strings = struct.unpack_from("<II", dex, 56)
        type_count, types = struct.unpack_from("<II", dex, 64)
        class_count, classes = struct.unpack_from("<II", dex, 96)
        for index in range(class_count):
            type_index = struct.unpack_from("<I", dex, classes + index * 32)[0]
            if type_index >= type_count:
                raise ValueError("Invalid DEX type index")
            string_index = struct.unpack_from("<I", dex, types + type_index * 4)[0]
            if string_index >= string_count:
                raise ValueError("Invalid DEX string index")
            offset = struct.unpack_from("<I", dex, strings + string_index * 4)[0]
            while dex[offset] & 0x80:
                offset += 1
            offset += 1
            descriptor = dex[offset:dex.index(b"\0", offset)].decode("utf-8")
            if not descriptor.startswith("Lbr/com/hpmovies/"):
                raise ValueError("Unexpected bundled class outside the local wrapper: " + descriptor)
        print(json.dumps({"entries": len(names), "resourcesAligned": True, "dexBytes": len(dex), "localWrapperClasses": class_count}))


parser = argparse.ArgumentParser()
parser.add_argument("mode", choices=["manifest", "package", "verify"])
parser.add_argument("arguments", nargs="+")
args = parser.parse_args()
{"manifest": manifest, "package": package, "verify": verify}[args.mode](*args.arguments)
