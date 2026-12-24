import type * as ts from 'typescript';

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD' | 'OPTIONS' | 'TRACE' | 'QUERY';

export type ResolutionStatus =
  | 'resolved'
  | 'parameterized'
  | 'environment-suffix'
  | 'unresolved';

export type InjectionStyle = 'constructor' | 'inject' | 'unknown';

export interface ApiCall {
  httpMethod: HttpMethod | 'UNKNOWN';
  rawUrlExpression: string | null;
  normalizedPath: string | null;
  queryString: string | null;
  environmentBaseVar: string | null;
  sourceFile: string;
  line: number;
  column: number;
  injectionStyle: InjectionStyle;
  resolutionStatus: ResolutionStatus;
  notes: string[];
}

export interface SourceAnalysisResult {
  typescriptVersion: string;
  typescriptPath: string;
  analyzedFiles: string[];
  syntaxErrors: Array<{ file: string; message: string; line: number; column: number }>;
  apiCalls: ApiCall[];
}

export interface OpenApiOperation {
  method: HttpMethod;
  path: string;
  normalizedTemplate: string;
  operationId?: string;
  deprecated?: boolean;
  pathParams: string[];
  queryParams: string[];
  querystringParams: string[];
}

export interface OpenApiAnalysisResult {
  valid: boolean;
  specVersion: string | null;
  servers: string[];
  operations: OpenApiOperation[];
  duplicateOperations: Array<{ operationId?: string; method: HttpMethod; path: string; reason: string }>;
  errors: string[];
}

export type MatchClassification =
  | 'matched-exact'
  | 'matched-parameterized'
  | 'method-mismatch'
  | 'undocumented'
  | 'unresolved';

export interface MatchResult {
  apiCall: ApiCall;
  classification: MatchClassification;
  matchedOperation: OpenApiOperation | null;
  availableMethods: HttpMethod[];
  explanation: string;
}

export interface AnalysisSummary {
  totalCalls: number;
  resolvableCalls: number;
  matchedExact: number;
  matchedParameterized: number;
  methodMismatches: number;
  undocumented: number;
  unresolved: number;
  /** Percentage of statically resolvable calls matched to OpenAPI paths & methods. Does not validate request/response payloads. */
  mappingCoveragePercent: number;
}

export interface ContractAnalysisReport {
  summary: AnalysisSummary;
  results: MatchResult[];
  openapi: OpenApiAnalysisResult;
  source: SourceAnalysisResult;
  disclaimer: string;
}

export interface TypeScriptResolutionResult {
  ts: typeof ts;
  version: string;
  resolvedPath: string;
}
