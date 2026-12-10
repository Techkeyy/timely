"""CI only: switch the prebuilt release build from the debug key to the Timely release key.

Reads the keystore from ANDROID_KEYSTORE_B64 and its password from ANDROID_KEYSTORE_PASSWORD
(GitHub secrets set by the owner). The alias is "timely" (PKCS12: key password = store password).
Does nothing when the secrets are absent (forks, PRs), so those builds stay debug-signed.
"""
import base64
import os
import pathlib
import re
import sys

b64 = os.environ.get("ANDROID_KEYSTORE_B64", "").strip()
pw = os.environ.get("ANDROID_KEYSTORE_PASSWORD", "")
if not b64 or not pw:
    print("release signing: secrets not set, release APK stays debug-signed")
    sys.exit(0)

app = pathlib.Path("android/app")
(app / "timely-release.keystore").write_bytes(base64.b64decode(b64))

gradle = app / "build.gradle"
s = gradle.read_text()
release_cfg = """
        release {
            storeFile file('timely-release.keystore')
            storePassword System.getenv('ANDROID_KEYSTORE_PASSWORD')
            keyAlias 'timely'
            keyPassword System.getenv('ANDROID_KEYSTORE_PASSWORD')
        }"""
if "timely-release.keystore" not in s:
    s, n = re.subn(r"(signingConfigs\s*\{)", r"\1" + release_cfg.replace("\\", "\\\\"), s, count=1)
    if n != 1:
        sys.exit("release signing: signingConfigs block not found")
    bt = s.index("buildTypes")
    rel = s.index("release {", bt)
    i = s.index("signingConfig signingConfigs.debug", rel)
    s = s[:i] + "signingConfig signingConfigs.release" + s[i + len("signingConfig signingConfigs.debug"):]
gradle.write_text(s)
print("release signing: release build now uses the Timely release key")
