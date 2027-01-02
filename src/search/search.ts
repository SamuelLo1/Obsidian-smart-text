import { Ollama } from 'ollama/browser';

export interface SearchDocument {
  id: number;
  path: string;
  basename: string;
  content: string;
}

export interface SemanticSearchResult extends SearchDocument {
  score: number;
}

const taskDescription = 'Create emebeddings for the following text to use for cosine similarity against a whole document'

const ollama = new Ollama({ host: 'http://localhost:11434' });
const embeddingModel = 'qwen3-embedding:0.6b';

async function embedTexts(texts: string[]): Promise<number[][]> {
  // append task description to each text before embedding
  texts = texts.map(text => getDetailedInstruct(taskDescription, text));
  const response = await ollama.embed({
    model: embeddingModel,
    input: texts,
  });

  return response.embeddings;
}

// use to prepend task description for the llm
function getDetailedInstruct(taskDescription: string, query: string): string {
  return `Instruct: ${taskDescription}\nQuery: ${query}`;
}

export function cosineSimilarity(vecA: number[], vecB: number[]): number {
  if (vecA.length !== vecB.length || vecA.length === 0) {
    return 0;
  }

  const dotProduct = vecA.reduce((sum, value, index) => sum + value * vecB[index]!, 0);
  const magnitudeA = Math.sqrt(vecA.reduce((sum, value) => sum + value * value, 0));
  const magnitudeB = Math.sqrt(vecB.reduce((sum, value) => sum + value * value, 0));

  if (magnitudeA === 0 || magnitudeB === 0) {
    return 0;
  }

  return dotProduct / (magnitudeA * magnitudeB);
}

export async function semanticSearch(
  query: string,
  documents: SearchDocument[],
): Promise<SemanticSearchResult[]> {
  if (!query.trim() || documents.length === 0) {
    return [];
  }

  const [queryEmbeddings, documentEmbeddings] = await Promise.all([
    embedTexts([query]),
    embedTexts(documents.map(document => `${document.path}\n${document.basename}\n${document.content}`)),
  ]);

  const queryEmbedding = queryEmbeddings[0];
  if (!queryEmbedding) {
    return [];
  }

  return documents
    .map((document, index) => ({
      ...document,
      score: cosineSimilarity(queryEmbedding, documentEmbeddings[index] ?? []),
    }))
    .sort((a, b) => b.score - a.score);
}
