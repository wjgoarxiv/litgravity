// node group-run.mjs <ms> <command> [args...]: runs the command with no shell and ends it at <ms> with everything it
// started; this then exits 124. On POSIX the command has its own process group, and what it leaves running there is
// killed too when it ends in time. Windows has no process groups: what a program started is ended only while it runs
// (windows-tree.mjs). The exit status is the command's own, 127 when it could not start.
import { spawn } from 'node:child_process';
import { endTree, markedEnv } from './windows-tree.mjs';

const [ms, cmd, ...args] = process.argv.slice(2);
const windows = process.platform === 'win32';
const env = windows ? markedEnv() : process.env;
const child = spawn(cmd, args, { env, stdio: 'ignore', detached: !windows, shell: false, windowsHide: true });
const killGroup = () => { try { process.kill(-child.pid, 'SIGKILL'); } catch { /* group already gone */ } };
const killTree = () => {
  endTree(child.pid, env);
  child.kill('SIGKILL'); // still there only when taskkill could not run
};
const timer = setTimeout(() => { (windows ? killTree : killGroup)(); process.exit(124); }, Number(ms) || 1);
child.on('error', () => { clearTimeout(timer); process.exit(127); });
child.on('exit', (code, signal) => {
  clearTimeout(timer);
  if (!windows) killGroup();
  process.exit(code ?? (signal ? 128 : 1));
});
