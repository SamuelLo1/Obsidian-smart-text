import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import type { SearchDocument, SemanticSearchResult } from '../src/search/search';
import { z } from 'zod';

const SafeIntegerSchema = z.unknown().refine(
	(value): value is number => typeof value === 'number' && Number.isSafeInteger(value),
	{ message: 'safe integer id' },
);

export const EvaluationDocumentSchema = z.object({
	id: SafeIntegerSchema,
	path: z.string().refine(value => value.trim().length > 0, {
		message: 'non-empty path',
	}),
	basename: z.string().refine(value => value.trim().length > 0, {
		message: 'non-empty basename',
	}),
	content: z.string(),
});

export const EvaluationDocumentsSchema = z.array(EvaluationDocumentSchema).superRefine((documents, context) => {
	const ids = new Set<number>();
	for (const [index, document] of documents.entries()) {
		if (ids.has(document.id)) {
			context.addIssue({
				code: 'custom',
				message: `Duplicate document id: ${document.id}.`,
				path: [index, 'id'],
			});
		}
		ids.add(document.id);
	}
});

export const EvaluationCaseSchema = z.object({
	query: z.string().refine(value => value.trim().length > 0, {
		message: 'non-empty query',
	}),
	matching_ids: z.array(SafeIntegerSchema).min(1, {
		message: 'non-empty array',
	}),
});

export const EvaluationCasesSchema = z.array(EvaluationCaseSchema).min(1, {
	message: 'Queries JSON must be a non-empty array',
});

export type EvaluationDocument = SearchDocument;
export type EvaluationCase = z.infer<typeof EvaluationCaseSchema>;

export interface QueryOutcome {
	query: string;
	matching_ids: number[];
	matched_ids: number[];
	success: boolean;
}

export interface EvaluationMetrics {
	successes: number;
	total_queries: number;
	success_rate: number;
	outcomes: QueryOutcome[];
}

export const BestRunSchema = z.object({
	version: z.literal(1),
	settings: z.object({
		documents_sha256: z.string(),
		queries_sha256: z.string(),
		threshold: z.number().finite(),
		k: z.number().int().positive(),
		model: z.string(),
	}),
	metrics: z.object({
		successes: z.number().int().nonnegative(),
		total_queries: z.number().int().nonnegative(),
		success_rate: z.number().finite().min(0).max(1),
		outcomes: z.array(z.object({
			query: z.string(),
			matching_ids: z.array(z.number().int()),
			matched_ids: z.array(z.number().int()),
			success: z.boolean(),
		})),
	}),
	updated_at: z.string().min(1),
});

export type BestRun = z.infer<typeof BestRunSchema>;

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseDocuments(value: unknown): EvaluationDocument[] {
	const result = EvaluationDocumentsSchema.safeParse(value);
	if (!result.success) {
		throw new Error(result.error.issues.map(issue => issue.message).join('; '));
	}
	return result.data;
}

export function parseEvaluationCases(value: unknown, documentIds: Set<number>): EvaluationCase[] {
	const result = EvaluationCasesSchema.safeParse(value);
	if (!result.success) {
		throw new Error(result.error.issues.map(issue => issue.message).join('; '));
	}
	for (const [index, evaluationCase] of result.data.entries()) {
		for (const id of evaluationCase.matching_ids) {
			if (!documentIds.has(id)) {
				throw new Error(`Query case at index ${index} references unknown document id ${id}.`);
			}
		}
	}
	return result.data;
}

export function evaluateResults(
	cases: EvaluationCase[],
	resultsByQuery: SemanticSearchResult[][],
	threshold = 0.5,
	k = 3,
): EvaluationMetrics {
	if (!Number.isFinite(threshold)) throw new Error('Threshold must be a finite number.');
	if (!Number.isSafeInteger(k) || k < 1) throw new Error('K must be a positive integer.');
	if (resultsByQuery.length !== cases.length) throw new Error('Results count must match query count.');
	const outcomes = cases.map((evaluationCase, index) => {
		const selected = resultsByQuery[index]!
			.filter(result => result.score > threshold)
			.slice(0, k);
		const matchedIds = selected.filter(result => evaluationCase.matching_ids.includes(result.id)).map(result => result.id);
		return {
			query: evaluationCase.query,
			matching_ids: evaluationCase.matching_ids,
			matched_ids: matchedIds,
			success: matchedIds.length > 0,
		};
	});
	const successes = outcomes.filter(outcome => outcome.success).length;
	return { successes, total_queries: cases.length, success_rate: successes / cases.length, outcomes };
}

export async function readJson(path: string): Promise<unknown> {
	try {
		return JSON.parse(await readFile(path, 'utf8')) as unknown;
	} catch (error) {
		if (error instanceof SyntaxError) throw new Error(`Invalid JSON in ${path}: ${error.message}`);
		throw error;
	}
}

export function sha256(value: string): string {
	return createHash('sha256').update(value).digest('hex');
}

// Keep track of the best evaluation of semantic search
// Creates JSON file to keep track if doesn't already exist
export async function updateBestRun(path: string, candidate: BestRun): Promise<'saved' | 'unchanged' | 'incompatible'> {
	let current: BestRun | undefined;
	try {
		const parsed = BestRunSchema.safeParse(JSON.parse(await readFile(path, 'utf8')) as unknown);
		if (!parsed.success) {
			throw new Error(`Best-run file ${path} is invalid: ${parsed.error.issues.map(issue => issue.message).join('; ')}`);
		}
		current = parsed.data;
	} catch (error) {
		if (isRecord(error) && error.code === 'ENOENT') current = undefined;
		else if (error instanceof SyntaxError) throw new Error(`Best-run file ${path} contains invalid JSON: ${error.message}`);
		else throw error;
	}
	if (current) {
		if (JSON.stringify(current.settings) !== JSON.stringify(candidate.settings)) return 'incompatible';
		if (candidate.metrics.success_rate <= current.metrics.success_rate) return 'unchanged';
	}
	await writeFile(path, `${JSON.stringify(candidate, null, 2)}\n`, 'utf8');
	return 'saved';
}
