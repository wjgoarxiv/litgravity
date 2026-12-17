---
title: shell scripts on Windows (Git Bash)
globs: "**/*.sh, **/*.bash, **/Makefile, **/package.json"
platform: win32
---
This machine runs Windows, where agy's shell may be Git Bash. Write paths with forward slashes and quote any path with
a space. A drive path is `/c/Users/...` in Git Bash and `C:\Users\...` in cmd and PowerShell, so do not mix the two in
one command. Keep line endings LF in `.sh` files (a CRLF script fails with `$'\r': command not found`). `chmod +x` does
not stick on NTFS: run a script as `bash script.sh`. Use `node` or `npx` for portable steps rather than `sed -i` or `xargs`.
