#!/usr/bin/env python3
"""
Minimal cleanup.py
"""
import json, shutil, os
from pathlib import Path

r=Path("report.json")
if not r.exists():
    print("Run scan_disk.py first.")
    raise SystemExit(1)
data=json.loads(r.read_text())
items=[]
i=1
print("Large files:")
for f in data["large_files"]:
    print(f"[{i}] {Path(f['path']).name} ({round(f['size']/1024/1024,1)} MB)")
    items.append(f["path"]); i+=1
sel=input("\nNumbers to delete (e.g. 1 3) or Enter: ").strip()
if not sel:
    raise SystemExit()
for n in sel.split():
    try:
        p=Path(items[int(n)-1])
        c=input(f"Delete {p}? y/N: ")
        if c.lower()=="y":
            if p.is_dir():
                shutil.rmtree(p)
            elif p.exists():
                p.unlink()
            print("Deleted",p)
    except Exception as e:
        print(e)
