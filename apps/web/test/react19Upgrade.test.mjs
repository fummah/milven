import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = join(root, '..', '..');
const read = path => readFileSync(join(root, path), 'utf8');
const readRepo = path => readFileSync(join(repoRoot, path), 'utf8');

test('frontend dependencies are upgraded without duplicate React renderers', () => {
	const pkg = JSON.parse(read('package.json'));
	assert.match(pkg.dependencies.react, /^\^19\./);
	assert.match(pkg.dependencies['react-dom'], /^\^19\./);
	assert.match(pkg.dependencies['react-router-dom'], /^\^7\./);
	assert.match(pkg.dependencies.antd, /^\^5\./);
	assert.match(pkg.dependencies['@ant-design/v5-patch-for-react-19'], /^\^1\./);
	assert.match(pkg.devDependencies.vite, /^\^6\./);
	assert.match(pkg.devDependencies['@vitejs/plugin-react-swc'], /^\^4\./);
	assert.equal(pkg.dependencies['react-quill'], undefined);
	assert.equal(pkg.dependencies.quill, undefined);
	assert.equal(pkg.engines.node, '>=22');
});

test('React 19 Ant Design compatibility patch loads before the app', () => {
	const main = read('src/main.jsx');
	assert.match(main, /@ant-design\/v5-patch-for-react-19/);
	assert.ok(main.indexOf('@ant-design/v5-patch-for-react-19') < main.indexOf('ReactDOM.createRoot'));
});

test('rich text editing no longer depends on ReactDOM.findDOMNode', () => {
	const courseView = read('src/pages/admin/AdminCourseView.jsx');
	const editor = read('src/components/RichTextEditor.jsx');
	assert.match(courseView, /RichTextEditor/);
	assert.doesNotMatch(courseView, /react-quill|ReactQuill/);
	assert.doesNotMatch(editor, /findDOMNode|react-quill/);
	assert.match(editor, /contentEditable/);
	assert.match(editor, /onChange\?\.\(html\)/);
	assert.match(courseView, /contentHtml/);
});

test('frontend Docker build uses Node 22 and the root npm lockfile', () => {
	const dockerfile = read('Dockerfile');
	const compose = readRepo('docker-compose.prod.yml');
	assert.match(dockerfile, /FROM node:22-alpine/);
	assert.match(dockerfile, /npm ci/);
	assert.doesNotMatch(dockerfile, /npm install/);
	assert.match(dockerfile, /package-lock\.json/);
	assert.match(compose, /context: \./);
	assert.match(compose, /dockerfile: apps\/web\/Dockerfile/);
});

test('automatic deployment only rebuilds and recreates the frontend', () => {
	const workflow = readRepo('.github/workflows/deploy.yml');
	assert.match(workflow, /push:[\s\S]*main/);
	assert.match(workflow, /docker compose -f docker-compose\.prod\.yml build frontend/);
	assert.match(workflow, /up -d --no-deps frontend/);
	assert.match(workflow, /milven-frontend:rollback-/);
	assert.doesNotMatch(workflow, /build api/);
	assert.doesNotMatch(workflow, /prisma migrate deploy/);
	assert.doesNotMatch(workflow, /up -d api frontend/);
});

test('backend deployment remains available only as a manual workflow', () => {
	const workflow = readRepo('.github/workflows/deploy-api.yml');
	assert.match(workflow, /workflow_dispatch/);
	assert.doesNotMatch(workflow, /push:/);
	assert.match(workflow, /build api/);
	assert.match(workflow, /up -d --no-deps api/);
});
