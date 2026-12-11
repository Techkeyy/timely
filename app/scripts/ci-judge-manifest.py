"""Judge build: strip the Accessibility Service from the merged app so Play Protect allows a browser install.

Adds a tools:node="remove" entry for ledgeapp.hodl.HodlAccessibilityService to the prebuilt app manifest.
"""
import re
from pathlib import Path

p = Path("android/app/src/main/AndroidManifest.xml")
s = p.read_text(encoding="utf-8")
if 'xmlns:tools=' not in s:
    s = s.replace("<manifest ", '<manifest xmlns:tools="http://schemas.android.com/tools" ', 1)
entry = '<service android:name="ledgeapp.hodl.HodlAccessibilityService" tools:node="remove"/>'
if entry not in s:
    s = re.sub(r"(<application[^>]*>)", r"\1" + entry, s, count=1)
p.write_text(s, encoding="utf-8")
print("judge manifest: accessibility service removed")
