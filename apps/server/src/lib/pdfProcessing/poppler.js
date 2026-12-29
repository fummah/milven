import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

function existsFile(file) {
  try { return fs.statSync(file).isFile(); } catch { return false; }
}

function findOnPath(names) {
  const dirs = String(process.env.PATH || '').split(path.delimiter).filter(Boolean);
  for (const dir of dirs) {
    for (const name of names) {
      const candidate = path.join(dir, name);
      if (existsFile(candidate)) return candidate;
    }
  }
  return null;
}

export function resolvePopplerBinary(name) {
  const envKeys = {
    pdftoppm: ['PDFTOPPM_PATH'],
    pdftotext: ['PDFTOTEXT_PATH'],
    pdfinfo: ['PDFINFO_PATH'],
    tesseract: ['TESSERACT_PATH']
  };
  for (const envKey of envKeys[name] || []) {
    if (process.env[envKey] && existsFile(process.env[envKey])) return process.env[envKey];
  }

  const onPath = findOnPath(process.platform === 'win32' ? [`${name}.exe`, name] : [name]);
  if (onPath) return onPath;

  if (process.platform === 'win32') {
    const wingetRoot = path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Packages');
    try {
      for (const pkg of fs.readdirSync(wingetRoot)) {
        if (!/poppler|tesseract/i.test(pkg)) continue;
        const pkgDir = path.join(wingetRoot, pkg);
        const walk = (dir, depth = 0) => {
          if (depth > 6) return null;
          let entries = [];
          try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return null; }
          for (const entry of entries) {
            const candidate = path.join(dir, entry.name);
            if (entry.isDirectory()) {
              const nested = walk(candidate, depth + 1);
              if (nested) return nested;
            } else if (entry.name.toLowerCase() === `${name}.exe`.toLowerCase()) {
              return candidate;
            }
          }
          return null;
        };
        const found = walk(pkgDir);
        if (found) return found;
      }
    } catch { /* optional system tool */ }
  }
  return null;
}

export function runPoppler(command, args, { timeoutMs = 5 * 60 * 1000, maxOutputBytes = 80 * 1024 * 1024, cwd } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    const stdout = [];
    const stderr = [];
    let stdoutBytes = 0;
    let stderrBytes = 0;
    let settled = false;
    const finish = (err, result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err) reject(err);
      else resolve(result);
    };
    const timer = setTimeout(() => {
      try { child.kill('SIGKILL'); } catch {}
      finish(new Error(`${path.basename(command)} timed out after ${Math.round(timeoutMs / 1000)}s.`));
    }, timeoutMs);
    child.stdout.on('data', (chunk) => {
      stdoutBytes += chunk.length;
      if (stdoutBytes > maxOutputBytes) {
        try { child.kill('SIGKILL'); } catch {}
        finish(new Error(`${path.basename(command)} output exceeded the allowed memory limit.`));
        return;
      }
      stdout.push(chunk);
    });
    child.stderr.on('data', (chunk) => {
      if (stderrBytes < 4000) {
        stderrBytes += chunk.length;
        stderr.push(chunk);
      }
    });
    child.on('error', (err) => finish(err));
    child.on('close', (code) => {
      const out = Buffer.concat(stdout).toString('utf8');
      const err = Buffer.concat(stderr).toString('utf8');
      if (code === 0) finish(null, { stdout: out, stderr: err });
      else finish(new Error(err.trim() || `${path.basename(command)} exited with code ${code}`));
    });
  });
}

export function parsePdfInfoOutput(output) {
  const text = String(output || '');
  const pagesMatch = text.match(/^Pages:\s+(\d+)/im);
  const encryptedMatch = text.match(/^Encrypted:\s+(\w+)/im);
  const titleMatch = text.match(/^Title:\s*(.*)$/im);
  const authorMatch = text.match(/^Author:\s*(.*)$/im);
  return {
    pageCount: pagesMatch ? Number(pagesMatch[1]) : 0,
    encrypted: Boolean(encryptedMatch && !/^no$/i.test(encryptedMatch[1].trim())),
    title: titleMatch?.[1]?.trim() || null,
    author: authorMatch?.[1]?.trim() || null
  };
}

export async function readPdfInfo(filePath, { timeoutMs = 60_000 } = {}) {
  const binary = resolvePopplerBinary('pdfinfo');
  if (!binary) return null;
  const { stdout } = await runPoppler(binary, [filePath], { timeoutMs, maxOutputBytes: 1024 * 1024 });
  return parsePdfInfoOutput(stdout);
}
