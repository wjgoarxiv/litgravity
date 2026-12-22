// A thread that takes the lock file in workerData and keeps it for three seconds, for test/file-lock.test.mjs.
import { rmSync, writeFileSync } from 'node:fs';
import { parentPort, workerData } from 'node:worker_threads';

writeFileSync(workerData, `${process.pid} ${Date.now()} held`, { flag: 'wx' });
parentPort.postMessage('held');
setTimeout(() => rmSync(workerData), 3000);
