import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
	evaluateResults,
	parseDocuments,
	parseEvaluationCases,
	updateBestRun,
	type BestRun,
} from './semantic-search-evaluation';
import type { SemanticSearchResult } from '../src/search/search';

const sourceDocuments = [
	{ id: 5, path: 'Fruit/Apple notes.md', basename: 'Apple notes', content: 'Fruit details.' },
	{ id: 8, path: 'Fruit/Banana notes.md', basename: 'Banana notes', content: 'Yellow fruit.' },
];

test('parses SearchDocument-compatible documents and preserves numeric IDs', () => {
	const documents = parseDocuments(sourceDocuments);
	assert.deepEqual(documents, sourceDocuments);
});

test('rejects malformed and duplicate document IDs', () => {
	assert.throws(() => parseDocuments([{ id: '5', path: 'Bad.md', basename: 'Bad', content: '' }]), /safe integer id/);
	assert.throws(() => parseDocuments([...sourceDocuments, sourceDocuments[0]]), /Duplicate document id/);
});

test('parses cases and rejects missing or unknown matching IDs', () => {
	const ids = new Set([5, 8]);
	assert.throws(() => parseEvaluationCases([{ query: 'fruit', matching_ids: [] }], ids), /non-empty array/);
	assert.throws(() => parseEvaluationCases([{ query: 'fruit', matching_ids: [99] }], ids), /unknown document id 99/);
	assert.deepEqual(parseEvaluationCases([{ query: 'fruit', matching_ids: [5, 8] }], ids), [{ query: 'fruit', matching_ids: [5, 8] }]);
});

test('uses a strict threshold, applies top K, and succeeds if any matching ID appears', () => {
	const cases = [
		{ query: 'fruit', matching_ids: [5, 8] },
		{ query: 'other', matching_ids: [8] },
	];
	const result = (id: number, score: number): SemanticSearchResult => ({ id, score, path: `${id}.md`, basename: `${id}`, content: '' });
	const metrics = evaluateResults(cases, [
		[result(5, 0.8), result(8, 0.7), result(9, 0.6)],
		[result(5, 0.9), result(8, 0.5)],
	], 0.5, 2);
	assert.equal(metrics.successes, 1);
	assert.equal(metrics.total_queries, 2);
	assert.equal(metrics.success_rate, 0.5);
	assert.deepEqual(metrics.outcomes.map(outcome => outcome.matched_ids), [[5, 8], []]);
});

test('only improves the best run for identical benchmark settings', async () => {
	const directory = await mkdtemp(join(tmpdir(), 'semantic-eval-'));
	const path = join(directory, 'best.json');
	const makeRun = (successRate: number, k = 3): BestRun => ({
		version: 1,
		settings: { documents_sha256: 'docs', queries_sha256: 'queries', threshold: 0.5, k, model: 'qwen3-embedding:0.6b' },
		metrics: { successes: successRate * 2, total_queries: 2, success_rate: successRate, outcomes: [] },
		updated_at: '2027-01-01T00:00:00.000Z',
	});
	try {
		assert.equal(await updateBestRun(path, makeRun(0.5)), 'saved');
		assert.equal(await updateBestRun(path, makeRun(0.5)), 'unchanged');
		assert.equal(await updateBestRun(path, makeRun(1)), 'saved');
		assert.equal(await updateBestRun(path, makeRun(1, 4)), 'incompatible');
		const saved = JSON.parse(await readFile(path, 'utf8')) as BestRun;
		assert.equal(saved.metrics.success_rate, 1);
	} finally {
		await rm(directory, { recursive: true, force: true });
	}
});
