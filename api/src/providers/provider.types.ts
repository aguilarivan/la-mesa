import type { Character } from '../characters/character.schema.js';
import type { LlmId, RagId, SttId, TtsId } from '../config/profiles.js';

export interface ProviderStatus {
  available: boolean;
  /** Por qué no está disponible y cómo arreglarlo. */
  reason?: string;
}

interface ProviderInfo<Id extends string> {
  readonly id: Id;
  readonly label: string;
  /** A quién se envían los datos cuando salen de la computadora. */
  readonly sendsTo?: string;
  status(): Promise<ProviderStatus>;
}

export interface AudioInput {
  audio: Buffer;
  mimeType: string;
  /** Texto de contexto (por ejemplo, la pregunta) para reconocer mejor los términos. */
  prompt?: string;
}

export interface SttProvider extends ProviderInfo<SttId> {
  transcribe(input: AudioInput): Promise<string>;
}

export interface JsonRequest {
  system: string;
  user: string;
  schemaName: string;
  schema: Record<string, unknown>;
  maxTokens: number;
}

export interface LlmProvider extends ProviderInfo<LlmId> {
  /** Devuelve el JSON que generó el modelo, todavía sin validar. */
  generateJson(request: JsonRequest): Promise<unknown>;
}

export interface SpeechAudio {
  audio: Buffer;
  mimeType: string;
}

export interface TtsProvider extends ProviderInfo<TtsId> {
  synthesize(text: string, character: Character): Promise<SpeechAudio>;
}

export interface RagIndex {
  /** Identifica los apuntes indexados: se manda en cada turno del oral. */
  collection: string;
  chunks: number;
  /** Ya estaban indexados: no se volvieron a procesar. */
  cached: boolean;
}

export interface RagMatch {
  text: string;
  /** Posición del fragmento en los apuntes. */
  chunk: number;
  /** Parecido con la búsqueda, de 0 a 1. */
  score: number;
}

/** Busca en los apuntes con embeddings (RAG), en el servicio de Python. */
export interface RagProvider extends ProviderInfo<RagId> {
  index(text: string): Promise<RagIndex>;
  search(collection: string, query: string, k: number): Promise<RagMatch[]>;
}
