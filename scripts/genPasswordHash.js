#!/usr/bin/env node
import { generateScryptHash } from '../server/passwordHash.js';

const passed = process.argv.slice(2).join(' ');
let password = passed;
if (!password && !process.stdin.isTTY) {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  password = Buffer.concat(chunks).toString('utf8').replace(/\r?\n$/, '');
}
if (!password) {
  console.error('用法: npm run hash:password -- 你的密码   （或 echo 你的密码 | npm run hash:password）');
  process.exit(1);
}
console.log(generateScryptHash(password));

