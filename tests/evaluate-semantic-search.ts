#!/usr/bin/env node
import { resolve } from 'node:path';
import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { semanticSearch } from '../src/search/search';
import {
	evaluateResults,
	parseDocuments,
	parseEvaluationCases,
	sha256,
	updateBestRun,
	type BestRun,
} from './semantic-search-evaluation';

interface Options {
	documents: string;
	queries: string;
	k: number;
	threshold: number;
	best: string;
}

// change these constants to adjust the eval settings
const THRESHOLD_SCORE = 0.5; 
const TOP_K = 3; 


function parseOptions(): Options {
	const { values } = parseArgs({
		options: {
			documents: { 
				type: 'string',
				short: 'd', 
				default: 'test_documents.json'
			},
			queries: { 
				type: 'string', 
				short: 'q', 
				default: 'test_queries.json' 
			},
			best: { 
				type: 'string', 
				short: 'b', 
				default: 'semantic-search-best.json' // TODO: make sure to start off a smenatic-search-best.json at 0 score
			},
		},
		strict: true,
	});
	const documents = values.documents;
	const queries = values.queries;
	if (!documents || !queries) throw new Error('Both --documents and --queries are required.');
	return { documents, queries, k: TOP_K, threshold: THRESHOLD_SCORE, best: values.best };
}

async function main(): Promise<void> {
	const options = parseOptions();
	const documentPath = resolve("tests", options.documents);
	const queryPath = resolve("tests", options.queries);
	console.log('[debug] Evaluation settings:', { documents: documentPath, queries: queryPath, k: options.k, threshold: options.threshold, best: resolve(options.best) });
	const [documentText, queryText] = await Promise.all([
		readFile(documentPath, 'utf8'),
		readFile(queryPath, 'utf8'),
	]);
	let documents;
	let cases;
	try {
		documents = parseDocuments(JSON.parse(documentText) as unknown);
		cases = parseEvaluationCases(JSON.parse(queryText) as unknown, new Set(documents.map(document => document.id)));
	} catch (error) {
		throw new Error(error instanceof SyntaxError ? `Invalid input JSON: ${error.message}` : (error as Error).message);
	}
	console.log(`[debug] Loaded ${documents.length} documents and ${cases.length} evaluation cases.`);

	const results = [];
	try {
		for (const evaluationCase of cases) results.push(await semanticSearch(evaluationCase.query, documents));
	} catch (error) {
		throw new Error(`Semantic search failed. Confirm Ollama is running at http://localhost:11434 and model qwen3-embedding:0.6b is available. Details: ${(error as Error).message}`);
	}

	const metrics = evaluateResults(cases, results, options.threshold, options.k);

	// might update the queries and docs in the future hashing the document and query contents helps determine best runs with more detail
	const candidate: BestRun = {
		version: 1,
		settings: { documents_sha256: sha256(documentText), queries_sha256: sha256(queryText), threshold: options.threshold, k: options.k, model: 'qwen3-embedding:0.6b' },
		metrics,
		updated_at: new Date().toISOString(),
	};
	const bestPath = resolve(options.best);
	const status = await updateBestRun(bestPath, candidate);
	console.log(`Successes: ${metrics.successes}/${metrics.total_queries} (${(metrics.success_rate * 100).toFixed(1)}%)`);
	console.log(`Best run: ${status}${status === 'incompatible' ? ' (existing file uses different benchmark settings; choose another --best path)' : ''}`);
	for (const outcome of metrics.outcomes) console.log(`${outcome.success ? 'PASS' : 'FAIL'} ${outcome.query}${outcome.matched_ids.length ? ` (matched ${outcome.matched_ids.join(', ')})` : ''}`);
	if (status === 'incompatible') process.exitCode = 2;
}

main().catch(error => {
	console.error(error instanceof Error ? error.message : String(error));
	process.exitCode = 1;
});
