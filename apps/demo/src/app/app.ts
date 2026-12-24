import { Component, computed, OnInit, signal } from '@angular/core';

export interface DemoReportFinding {
  classification: string;
  httpMethod: string;
  normalizedPath: string | null;
  sourceFile: string;
  line: number;
  column: number;
  injectionStyle: string;
  resolutionStatus: string;
  matchedOperationId?: string;
  matchedOpenApiPath?: string;
  availableMethods: string[];
  explanation: string;
}

export interface DemoContractReport {
  schemaVersion: string;
  summary: {
    totalCalls: number;
    resolvableCalls: number;
    matchedExact: number;
    matchedParameterized: number;
    methodMismatches: number;
    undocumented: number;
    unresolved: number;
    mappingCoveragePercent: number;
  };
  openapi: {
    valid: boolean;
    specVersion: string | null;
    operationCount: number;
  };
  source: {
    typescriptVersion: string;
    analyzedFileCount: number;
  };
  results: DemoReportFinding[];
  disclaimer: string;
}

@Component({
  selector: 'app-root',
  standalone: true,
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App implements OnInit {
  protected readonly report = signal<DemoContractReport | null>(null);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly activeFilter = signal<string>('all');

  protected readonly filteredResults = computed(() => {
    const current = this.report();
    if (!current) return [];
    const filter = this.activeFilter();
    if (filter === 'all') return current.results;
    return current.results.filter((r) => r.classification === filter);
  });

  ngOnInit(): void {
    void this.loadReport();
  }

  protected setFilter(filter: string): void {
    this.activeFilter.set(filter);
  }

  private async loadReport(): Promise<void> {
    try {
      const response = await fetch('/reports/contract-report.json');
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: Run "npm run analyze:contract" to generate /reports/contract-report.json.`);
      }
      const data = (await response.json()) as DemoContractReport;
      this.report.set(data);
    } catch (err) {
      this.errorMessage.set(err instanceof Error ? err.message : String(err));
    }
  }
}
