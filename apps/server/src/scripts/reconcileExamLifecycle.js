import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { PrismaClient } from '@prisma/client';
import {
	applyExamLifecycleReconciliation,
	scanExamLifecycleReconciliation
} from '../lib/examReconciliation.js';

const apply = process.argv.includes('--apply');
const skipBackup = process.argv.includes('--no-backup');
const limitArg = process.argv.find(argument => argument.startsWith('--limit='));
const limit = limitArg ? Number(limitArg.split('=')[1]) : 5000;
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const backupDir = path.resolve(process.cwd(), 'backups');

function ensureBackupDir() {
	fs.mkdirSync(backupDir, { recursive: true });
	return backupDir;
}

function writeReport(name, value) {
	ensureBackupDir();
	const file = path.join(backupDir, `exam-lifecycle-${name}-${stamp}.json`);
	fs.writeFileSync(file, JSON.stringify(value, null, 2), 'utf8');
	return file;
}

function databaseBackup() {
	ensureBackupDir();
	const databaseUrl = process.env.DATABASE_URL;
	if (!databaseUrl) throw new Error('DATABASE_URL is required for a reconciliation apply backup.');
	const url = new URL(databaseUrl);
	const executable = process.env.PG_DUMP_PATH || 'pg_dump';
	const output = path.join(backupDir, `milven-before-exam-lifecycle-${stamp}.dump`);
	const result = spawnSync(executable, [
		'--host', url.hostname,
		'--port', url.port || '5432',
		'--username', decodeURIComponent(url.username),
		'--dbname', url.pathname.replace(/^\//, ''),
		'--format', 'custom',
		'--no-owner',
		'--no-privileges',
		'--file', output
	], {
		env: { ...process.env, PGPASSWORD: decodeURIComponent(url.password) },
		encoding: 'utf8'
	});
	if (result.error) throw new Error(`pg_dump could not start: ${result.error.message}. Set PG_DUMP_PATH if it is not on PATH, or take a verified production backup first and re-run with --no-backup.`);
	if (result.status !== 0) throw new Error(`pg_dump failed: ${result.stderr || result.stdout || `exit ${result.status}`}`);
	return output;
}

const prisma = new PrismaClient();
try {
	if (!apply) {
		const report = await scanExamLifecycleReconciliation(prisma);
		const reportFile = writeReport('dry-run', report);
		console.log(JSON.stringify({
			mode: 'dry-run',
			reportFile,
			...report
		}, null, 2));
	} else {
		const backupFile = skipBackup ? null : databaseBackup();
		const result = await applyExamLifecycleReconciliation(prisma, { limit });
		const reportFile = writeReport('apply', { backupFile, ...result });
		const summary = {
			before: result.before.summary,
			applied: result.applied,
			after: result.after.summary,
			idempotentCheck: result.idempotentCheck,
			reportFile,
			backupFile
		};
		console.log(JSON.stringify({ mode: 'apply', ...summary }, null, 2));
		if (!result.idempotentCheck.ok) process.exitCode = 1;
	}
} finally {
	await prisma.$disconnect();
}
