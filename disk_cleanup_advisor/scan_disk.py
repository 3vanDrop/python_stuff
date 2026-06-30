#!/usr/bin/env python3
"""
Minimal Disk Advisor - scan_disk.py
"""
import json, os, shutil
from pathlib import Path

HOME=Path.home()
TARGETS={
"Downloads":HOME/"Downloads",
"Desktop":HOME/"Desktop",
"Documents":HOME/"Documents",
"Pictures":HOME/"Pictures",
"Movies":HOME/"Movies",
"Chrome":HOME/"Library/Application Support/Google",
"Steam":HOME/"Library/Application Support/Steam",
"Jellyfin":HOME/"Library/Application Support/jellyfin",
"Docker":HOME/".docker",
"Colima":HOME/".colima",
"UTM":HOME/"Library/Containers/com.utmapp.UTM",
}

def size(p):
    if not p.exists(): return 0
    if p.is_file(): return p.stat().st_size
    t=0
    for r,_,fs in os.walk(p):
        for f in fs:
            fp=Path(r)/f
            try:
                if not fp.is_symlink():
                    t+=fp.stat().st_size
            except: pass
    return t

def human(n):
    for u in ["B","KB","MB","GB","TB"]:
        if n<1024: return f"{n:.1f} {u}"
        n/=1024
    return f"{n:.1f} PB"

report={"targets":[],"large_files":[]}
print("\n== Storage Summary ==\n")
for name,p in TARGETS.items():
    s=size(p)
    report["targets"].append({"name":name,"path":str(p),"size":s})
report["targets"].sort(key=lambda x:x["size"],reverse=True)
for t in report["targets"]:
    print(f'{t["name"]:12} {human(t["size"]):>10}  {t["path"]}')
print("\n== Large files (>500MB) ==\n")
for r,_,fs in os.walk(HOME):
    for f in fs:
        fp=Path(r)/f
        try:
            sz=fp.stat().st_size
            if sz>=500*1024*1024:
                report["large_files"].append({"path":str(fp),"size":sz})
        except: pass
report["large_files"].sort(key=lambda x:x["size"],reverse=True)
for f in report["large_files"][:50]:
    print(f'{human(f["size"]):>10}  {f["path"]}')
(Path("report.json")).write_text(json.dumps(report,indent=2))
print("\nReport saved to report.json")
