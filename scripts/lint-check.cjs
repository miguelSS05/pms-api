#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ROOT = process.cwd();
const TARGET_DIRS = ['src', 'tests'];
const violations = [];

function collectTsFiles(dir) {
  const results = [];
  if (!fs.existsSync(dir)) {
    return results;
  }
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectTsFiles(fullPath));
    } else if (entry.isFile() && entry.name.endsWith('.ts')) {
      results.push(fullPath);
    }
  }
  return results;
}

for (const relDir of TARGET_DIRS) {
  const files = collectTsFiles(path.join(ROOT, relDir));
  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    const lines = content.split(/\r?\n/);
    const relFile = path.relative(ROOT, file);

    lines.forEach((line, idx) => {
      const trimmed = line.trim();
      if (trimmed.startsWith('//') || trimmed.startsWith('*')) {
        return;
      }
      if (/:\s*any\b|<any>|as\s+any\b/.test(line)) {
        violations.push(`${relFile}:${idx + 1} — Prohibited explicit 'any' type detected`);
      }
      if (/\bdebugger\b/.test(line)) {
        violations.push(`${relFile}:${idx + 1} — Prohibited 'debugger' statement detected`);
      }
      if (/-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(line)) {
        violations.push(`${relFile}:${idx + 1} — Potential hardcoded private key detected`);
      }
    });
  }
}

// Validar sintaxis y directivas obligatorias de PM2 en ecosystem.config.js
const ecosystemPath = path.join(ROOT, 'ecosystem.config.js');
if (fs.existsSync(ecosystemPath)) {
  const eco = require(ecosystemPath);
  const appCfg = eco && Array.isArray(eco.apps) ? eco.apps[0] : null;
  if (!appCfg || appCfg.instances !== 'max' || appCfg.exec_mode !== 'cluster') {
    violations.push("ecosystem.config.js — Must define instances: 'max' and exec_mode: 'cluster'");
  }
}

if (violations.length > 0) {
  console.error('[Lint] Quality check failed with violations:');
  for (const v of violations) {
    console.error(`  - ${v}`);
  }
  process.exit(1);
}

console.log('[Lint] All TypeScript strictness, security hygiene, and PM2 checks passed.');
